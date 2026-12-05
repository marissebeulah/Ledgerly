import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";

const app = new Hono();

const SESSION_COOKIE = "ledgerly_session";
const SESSION_TTL_SECONDS = 24 * 60 * 60;
const DEMO_EMAIL = "cashier@ledgerly.local";
// Cloudflare's WebCrypto rejects PBKDF2 iteration counts above 100,000.
const PBKDF2_ITERATIONS = 100000;
const QR_IMAGE_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_QR_IMAGE_LENGTH = 700000;
const MAX_WALLET_BALANCE_CENTS = 100000000000;
// The most a wallet charges for one send that Ledgerly accepts: ₱1,000.00.
const MAX_WALLET_FEE_CENTS = 100000;

/* ---------- small utilities ---------- */

function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value) {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}

function randomHex(byteLength) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function randomInt(min, max) {
  const range = max - min;
  const values = crypto.getRandomValues(new Uint32Array(1));
  return min + (values[0] % range);
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function derivePassword(password, salt, iterations) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    256
  );
  return new Uint8Array(bits);
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePassword(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(derived)}`;
}

async function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 100000) return false;
  let salt;
  let expected;
  try {
    salt = fromBase64(parts[2]);
    expected = fromBase64(parts[3]);
  } catch {
    return false;
  }
  const actual = await derivePassword(password, salt, iterations);
  if (actual.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ expected[i];
  return difference === 0;
}

function cents(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : NaN;
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function normalizePhone(value) {
  const compact = String(value || "").trim().replace(/[\s()-]/g, "");
  if (/^09\d{9}$/.test(compact)) return `+63${compact.slice(1)}`;
  if (/^639\d{9}$/.test(compact)) return `+${compact}`;
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : "";
}

function passwordError(password) {
  if (password.length < 12) return "Use a password with at least 12 characters.";
  if (new TextEncoder().encode(password).length > 72) return "Password must be 72 bytes or fewer.";
  return "";
}

function publicUser(user) {
  const phone = user.phone || "";
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phoneMasked: phone ? `${phone.slice(0, 4)}••••${phone.slice(-4)}` : "",
    phoneVerified: Boolean(user.phone_verified),
    twoFactorEnabled: Boolean(user.totp_enabled),
    role: user.role,
    isOwner: user.role === "owner",
    storeId: user.store_id || null,
    createdAt: user.created_at
  };
}

async function readBody(c) {
  try {
    const body = await c.req.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

/* ---------- rate limiting (per isolate) ---------- */

const rateLimits = new Map();

function allowRequest(key, limit, windowMs) {
  const now = Date.now();
  let entry = rateLimits.get(key);
  if (!entry || entry.expiresAt <= now) {
    entry = { count: 0, expiresAt: now + windowMs };
    rateLimits.set(key, entry);
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  if (rateLimits.size > 10000) {
    for (const [bucket, value] of rateLimits) {
      if (value.expiresAt <= now) rateLimits.delete(bucket);
    }
    while (rateLimits.size > 10000) rateLimits.delete(rateLimits.keys().next().value);
  }
  return true;
}

/* ---------- sessions ---------- */

function isSecureRequest(c) {
  return new URL(c.req.url).protocol === "https:";
}

function setSessionCookie(c, token) {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    path: "/",
    sameSite: "Strict",
    secure: isSecureRequest(c),
    maxAge: token ? SESSION_TTL_SECONDS : 0
  });
}

async function createSession(c, userId) {
  const token = randomHex(32);
  await c.env.DB
    .prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+24 hours'))")
    .bind(await sha256Hex(token), userId)
    .run();
  setSessionCookie(c, token);
}

async function getSession(c) {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const user = await c.env.DB
    .prepare(`
      SELECT u.id, u.name, u.email, u.phone, u.phone_verified, u.totp_enabled, u.role, u.created_at, u.store_id
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > datetime('now')
    `)
    .bind(await sha256Hex(token))
    .first();
  if (!user) return null;
  if (c.env.PRODUCTION === "1" && user.email === DEMO_EMAIL) return null;
  if (user.role === "removed") return null;
  return user;
}

const requireAuth = async (c, next) => {
  const user = await getSession(c);
  if (!user) return c.json({ error: "Please sign in." }, 401);
  if (!user.store_id) return c.json({ error: "Finish setting up your account first." }, 403);
  c.set("user", user);
  await next();
};

const requireOwner = async (c, next) => {
  if (c.get("user").role !== "owner") {
    return c.json({ error: "Only the store owner can change this." }, 403);
  }
  await next();
};

/* ---------- one-time codes (TOTP, free: no SMS provider) ---------- */

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const TOTP_DRIFT_STEPS = 1;

function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(input) {
  const clean = String(input || "").toUpperCase().replace(/=+$/, "").replace(/\s/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error("Invalid authenticator secret.");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Uint8Array.from(bytes);
}

function generateTotpSecret() {
  return base32Encode(crypto.getRandomValues(new Uint8Array(20)));
}

function currentTotpStep() {
  return Math.floor(Date.now() / 1000 / TOTP_STEP_SECONDS);
}

async function totpCodeForStep(secret, step) {
  const key = await crypto.subtle.importKey(
    "raw",
    base32Decode(secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const counter = new Uint8Array(8);
  new DataView(counter.buffer).setBigUint64(0, BigInt(step));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter));
  const offset = signature[signature.length - 1] & 15;
  const binary =
    ((signature[offset] & 127) << 24) |
    ((signature[offset + 1] & 255) << 16) |
    ((signature[offset + 2] & 255) << 8) |
    (signature[offset + 3] & 255);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

// Returns the matched counter step, or null. Steps at or below lastStep are
// rejected so a used code can never be replayed.
async function verifyTotpCode(secret, code, lastStep) {
  const submitted = String(code || "").trim();
  if (!new RegExp(`^\\d{${TOTP_DIGITS}}$`).test(submitted) || !secret) return null;
  const step = currentTotpStep();
  for (let offset = -TOTP_DRIFT_STEPS; offset <= TOTP_DRIFT_STEPS; offset++) {
    const candidate = step + offset;
    if (candidate <= (Number(lastStep) || 0)) continue;
    if ((await totpCodeForStep(secret, candidate)) === submitted) return candidate;
  }
  return null;
}

const RECOVERY_CODE_COUNT = 8;

function generateRecoveryCodes() {
  const codes = [];
  for (let index = 0; index < RECOVERY_CODE_COUNT; index++) {
    const raw = base32Encode(crypto.getRandomValues(new Uint8Array(7)));
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`);
  }
  return codes;
}

function normalizeRecoveryCode(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function hashRecoveryCode(code) {
  return sha256Hex(`recovery:${normalizeRecoveryCode(code)}`);
}

async function replaceRecoveryCodes(env, userId) {
  const codes = generateRecoveryCodes();
  const hashes = await Promise.all(codes.map(hashRecoveryCode));
  await env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?").bind(userId).run();
  await env.DB.batch(hashes.map(hash =>
    env.DB.prepare("INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)").bind(userId, hash)
  ));
  return codes;
}

function otpauthUri(email, secret) {
  const label = encodeURIComponent(`Ledgerly:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=Ledgerly&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_STEP_SECONDS}`;
}

/* ---------- response headers ---------- */

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self'",
  "manifest-src 'self'"
].join("; ");

app.use("*", async (c, next) => {
  await next();
  const headers = c.res.headers;
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(self), geolocation=(), microphone=()");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  if (c.req.path.startsWith("/api/")) headers.set("Cache-Control", "no-store");
  if (isSecureRequest(c)) headers.set("Strict-Transport-Security", "max-age=31536000");
});

// Sign-in routes also pass Cloudflare's rate limiter (AUTH_LIMITER in
// wrangler.jsonc), which counts across Cloudflare's servers; allowRequest's
// limits below only count within one server's memory.
app.use("/api/auth/*", async (c, next) => {
  if (c.env.AUTH_LIMITER && c.req.method === "POST") {
    const ip = c.req.header("cf-connecting-ip") || "unknown";
    const { success } = await c.env.AUTH_LIMITER.limit({ key: `${ip}:${c.req.path}` });
    if (!success) return c.json({ error: "Too many attempts. Wait a minute and try again." }, 429);
  }
  await next();
});

/* ---------- authentication routes ---------- */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const USER_SELECT = "id, name, email, phone, phone_verified, role, created_at, totp_enabled, store_id";

// True once an account holds anything worth protecting: a transaction it
// recorded, or (for an owner) a store wallet with details, QR, fees or balance.
async function accountHasData(db, userId) {
  const row = await db.prepare(`
    SELECT
      EXISTS(SELECT 1 FROM transactions WHERE user_id = ?1) AS has_transactions,
      EXISTS(
        SELECT 1 FROM stores s JOIN wallets w ON w.store_id = s.id
        WHERE s.owner_user_id = ?1 AND (
          w.display_name != '' OR w.mobile != '' OR w.qr_data != '' OR w.fee_rules != '' OR w.balance_cents != 0
        )
      ) AS has_wallet
  `).bind(userId).first();
  return Boolean(row && (row.has_transactions || row.has_wallet));
}

// Sign-in is refused for a removed cashier, and for an account whose
// authenticator setup was started but never confirmed (it would otherwise
// sign in with the password alone). Returns an error message or "".
function signInBlock(user) {
  if (user.role === "removed") return "This account was removed from its store. Ask the store owner for a new invite.";
  if (!user.totp_enabled && user.totp_secret) {
    return "Finish setting up your authenticator app first: choose Create a new account and use the same email and password to get a new QR code.";
  }
  return "";
}

const INVITE_TTL_DAYS = 7;

function generateInviteCode() {
  const raw = base32Encode(crypto.getRandomValues(new Uint8Array(7)));
  return `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
}

async function hashInviteCode(code) {
  return sha256Hex(`invite:${normalizeRecoveryCode(code)}`);
}

async function findInvite(db, code) {
  if (!normalizeRecoveryCode(code)) return null;
  return db.prepare(`
    SELECT id, store_id FROM store_invites
    WHERE code_hash = ? AND used_at IS NULL AND expires_at > datetime('now')
  `).bind(await hashInviteCode(code)).first();
}

app.post("/api/auth/login", async c => {
  const body = await readBody(c);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const ip = c.req.header("cf-connecting-ip") || "unknown";
  const ipRateKey = `login-ip:${ip}`;
  const rateKey = `login:${ip}:${email}`;
  if (!allowRequest(ipRateKey, 30, 15 * 60 * 1000) || !allowRequest(rateKey, 8, 15 * 60 * 1000)) {
    return c.json({ error: "Too many sign-in attempts. Try again in 15 minutes." }, 429);
  }
  const user = await c.env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
  const validPassword = user ? await verifyPassword(password, user.password_hash) : false;
  if (!user || (c.env.PRODUCTION === "1" && user.email === DEMO_EMAIL) || !validPassword) {
    return c.json({ error: "Invalid email or password." }, 401);
  }
  rateLimits.delete(rateKey);
  const blocked = signInBlock(user);
  if (blocked) return c.json({ error: blocked }, 403);
  if (user.totp_enabled && user.totp_secret) {
    return c.json({ verificationRequired: true, method: "totp", email: user.email });
  }
  await createSession(c, user.id);
  return c.json(publicUser(user));
});

app.post("/api/auth/login/verify", async c => {
  const ip = c.req.header("cf-connecting-ip") || "unknown";
  if (!allowRequest(`login-verify:${ip}`, 10, 15 * 60 * 1000)) {
    return c.json({ error: "Too many verification attempts. Try again later." }, 429);
  }
  const body = await readBody(c);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const code = String(body.code || "").trim();
  if (!EMAIL_PATTERN.test(email) || !code) {
    return c.json({ error: "Enter the six-digit code from your authenticator app." }, 400);
  }
  const user = await c.env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
  const validPassword = user ? await verifyPassword(password, user.password_hash) : false;
  if (!user || !user.totp_enabled || !validPassword || (c.env.PRODUCTION === "1" && user.email === DEMO_EMAIL)) {
    return c.json({ error: "The sign-in verification could not be completed." }, 401);
  }
  if (signInBlock(user)) return c.json({ error: signInBlock(user) }, 403);
  const matchedStep = await verifyTotpCode(user.totp_secret, code, user.totp_last_step);
  if (!matchedStep) {
    return c.json({ error: "That code is not valid. Codes change every 30 seconds, so try the current one." }, 401);
  }
  await c.env.DB.prepare("UPDATE users SET totp_last_step = ? WHERE id = ?").bind(matchedStep, user.id).run();
  await createSession(c, user.id);
  return c.json(publicUser(user));
});

app.post("/api/auth/logout", requireAuth, async c => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(await sha256Hex(token)).run();
  }
  setSessionCookie(c, "");
  return c.json({ ok: true });
});

app.post("/api/auth/register", async c => {
  const ip = c.req.header("cf-connecting-ip") || "unknown";
  if (!allowRequest(`register:${ip}`, 5, 15 * 60 * 1000)) {
    return c.json({ error: "Too many account requests. Try again later." }, 429);
  }
  const body = await readBody(c);
  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const phoneInput = String(body.phone || "").trim();
  const phone = phoneInput ? normalizePhone(phoneInput) : "";
  const password = String(body.password || "");
  if (name.length < 2 || name.length > 80 || !EMAIL_PATTERN.test(email) || email.length > 254) {
    return c.json({ error: "Enter a valid name and email address." }, 400);
  }
  if (phoneInput && !phone) {
    return c.json({ error: "Enter a valid mobile number, or leave the field empty." }, 400);
  }
  const weakPassword = passwordError(password);
  if (weakPassword) return c.json({ error: weakPassword }, 400);

  const inviteCode = String(body.inviteCode || "").trim();

  const existing = await c.env.DB
    .prepare("SELECT id, totp_enabled, password_hash, store_id, role FROM users WHERE email = ?")
    .bind(email)
    .first();
  if (existing && (existing.totp_enabled || existing.role === "removed")) {
    return c.json({ error: "An account with this email already exists." }, 409);
  }
  // An account without a second factor may only be re-enrolled by someone who
  // knows its password, unless it is an empty, never-used signup. Otherwise
  // anyone who knew the email could replace the password and secret and take
  // over the account's ledger.
  const passwordMatches = existing ? await verifyPassword(password, existing.password_hash) : false;
  if (existing && !passwordMatches && (await accountHasData(c.env.DB, existing.id))) {
    return c.json({ error: "An account with this email already exists." }, 409);
  }
  let invite = null;
  if (inviteCode) {
    invite = await findInvite(c.env.DB, inviteCode);
    if (!invite) return c.json({ error: "That invite code is not valid, was already used, or has expired." }, 400);
  }
  // Store membership: an invite joins the inviter's store as a cashier. A
  // restart keeps its membership only when the password matches, so nobody can
  // take over a pending cashier's seat by re-registering their email. Anyone
  // else gets a new store of their own when they confirm the authenticator.
  let storeId = null;
  let role = "cashier";
  if (invite) {
    storeId = invite.store_id;
  } else if (existing && passwordMatches && existing.store_id) {
    storeId = existing.store_id;
    role = existing.role;
  }
  if (phone) {
    const phoneTaken = await c.env.DB
      .prepare("SELECT id FROM users WHERE phone = ? AND email != ?")
      .bind(phone, email)
      .first();
    if (phoneTaken) return c.json({ error: "An account with this phone number already exists." }, 409);
  }

  const passwordHash = await hashPassword(password);
  const secret = generateTotpSecret();
  if (invite) {
    const claimed = await c.env.DB
      .prepare("UPDATE store_invites SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL")
      .bind(invite.id)
      .run();
    if (!claimed.meta?.changes) {
      return c.json({ error: "That invite code is not valid, was already used, or has expired." }, 400);
    }
  }
  const releaseInvite = () => invite
    ? c.env.DB.prepare("UPDATE store_invites SET used_at = NULL WHERE id = ?").bind(invite.id).run()
    : null;
  try {
    if (existing) {
      // Restart an enrollment that was never confirmed.
      await c.env.DB.prepare(`
        UPDATE users
        SET name = ?, phone = ?, password_hash = ?, totp_secret = ?, totp_last_step = 0,
            totp_pending_secret = '', store_id = ?, role = ?
        WHERE id = ? AND totp_enabled = 0
      `).bind(name, phone, passwordHash, secret, storeId, role, existing.id).run();
    } else {
      await c.env.DB.prepare(`
        INSERT INTO users (name, email, phone, password_hash, role, totp_secret, store_id)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(name, email, phone, passwordHash, role, secret, storeId).run();
    }
  } catch (error) {
    await releaseInvite();
    if (/UNIQUE constraint failed/i.test(error.message || "")) {
      return c.json({ error: "An account with this email or phone already exists." }, 409);
    }
    throw error;
  }

  const enrollment = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (invite && enrollment) {
    await c.env.DB.prepare("UPDATE store_invites SET used_by = ? WHERE id = ?").bind(enrollment.id, invite.id).run();
  }
  const recoveryCodes = enrollment ? await replaceRecoveryCodes(c.env, enrollment.id) : [];

  return c.json({
    enrollmentRequired: true,
    email,
    secret,
    otpauthUri: otpauthUri(email, secret),
    recoveryCodes
  }, 201);
});

app.post("/api/auth/login/recovery", async c => {
  const ip = c.req.header("cf-connecting-ip") || "unknown";
  if (!allowRequest(`login-recovery:${ip}`, 10, 15 * 60 * 1000)) {
    return c.json({ error: "Too many recovery attempts. Try again later." }, 429);
  }
  const body = await readBody(c);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const code = normalizeRecoveryCode(body.code);
  if (!EMAIL_PATTERN.test(email) || !code) {
    return c.json({ error: "Enter your email, password, and a recovery code." }, 400);
  }
  const user = await c.env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
  const validPassword = user ? await verifyPassword(password, user.password_hash) : false;
  if (!user || !validPassword || (c.env.PRODUCTION === "1" && user.email === DEMO_EMAIL)) {
    return c.json({ error: "The sign-in could not be completed." }, 401);
  }
  if (!user.totp_enabled) {
    return c.json({ error: "This account does not use two-factor sign-in." }, 400);
  }
  if (signInBlock(user)) return c.json({ error: signInBlock(user) }, 403);
  const match = await c.env.DB
    .prepare("SELECT id FROM recovery_codes WHERE user_id = ? AND code_hash = ? AND used_at IS NULL")
    .bind(user.id, await hashRecoveryCode(code))
    .first();
  if (!match) {
    return c.json({ error: "That recovery code is not valid or has already been used." }, 401);
  }
  await c.env.DB.prepare("UPDATE recovery_codes SET used_at = datetime('now') WHERE id = ?").bind(match.id).run();
  const remaining = await c.env.DB
    .prepare("SELECT COUNT(*) AS total FROM recovery_codes WHERE user_id = ? AND used_at IS NULL")
    .bind(user.id)
    .first();
  await createSession(c, user.id);
  return c.json({ ...publicUser(user), recoveryCodesRemaining: remaining ? Number(remaining.total) : 0 });
});

app.post("/api/auth/register/confirm", async c => {
  const ip = c.req.header("cf-connecting-ip") || "unknown";
  if (!allowRequest(`register-confirm:${ip}`, 10, 15 * 60 * 1000)) {
    return c.json({ error: "Too many verification attempts. Try again later." }, 429);
  }
  const body = await readBody(c);
  const email = String(body.email || "").trim().toLowerCase();
  const code = String(body.code || "").trim();
  if (!EMAIL_PATTERN.test(email) || !code) {
    return c.json({ error: "Enter the six-digit code from your authenticator app." }, 400);
  }
  const user = await c.env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
  if (!user) {
    return c.json({ error: "This setup is no longer available. Start registration again." }, 401);
  }
  if (user.totp_enabled) {
    return c.json({ error: "This account is already set up. Sign in instead." }, 409);
  }
  const matchedStep = await verifyTotpCode(user.totp_secret, code, user.totp_last_step);
  if (!matchedStep) {
    return c.json({ error: "That code is not valid yet. Wait for the next code in your app and try again." }, 400);
  }
  const statements = [
    c.env.DB
      .prepare("UPDATE users SET totp_enabled = 1, totp_last_step = ? WHERE id = ?")
      .bind(matchedStep, user.id)
  ];
  if (!user.store_id) {
    // A new owner: the store and its shared wallets are created once the
    // authenticator is confirmed, so abandoned signups leave nothing behind.
    statements.push(
      c.env.DB.prepare("INSERT INTO stores (name, owner_user_id) VALUES (?, ?)").bind(user.name, user.id),
      c.env.DB.prepare(`
        UPDATE users SET role = 'owner',
          store_id = (SELECT id FROM stores WHERE owner_user_id = ?1 ORDER BY id DESC LIMIT 1)
        WHERE id = ?1
      `).bind(user.id),
      ...WALLET_PROVIDERS.map(provider => c.env.DB.prepare(`
        INSERT INTO wallets (store_id, provider, enabled) SELECT store_id, ?, ? FROM users WHERE id = ?
      `).bind(provider.id, provider.id === DEFAULT_WALLET ? 1 : 0, user.id))
    );
  }
  await c.env.DB.batch(statements);
  const created = await c.env.DB
    .prepare(`SELECT ${USER_SELECT} FROM users WHERE id = ?`)
    .bind(user.id)
    .first();
  await createSession(c, user.id);
  return c.json(publicUser(created), 201);
});

/* ---------- account routes ---------- */

app.get("/api/me", requireAuth, c => c.json(publicUser(c.get("user"))));

app.post("/api/me/profile", requireAuth, async c => {
  const body = await readBody(c);
  const name = String(body.name || "").trim();
  if (name.length < 2 || name.length > 80) {
    return c.json({ error: "Name must be between 2 and 80 characters." }, 400);
  }
  await c.env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, c.get("user").id).run();
  const user = await c.env.DB
    .prepare(`SELECT ${USER_SELECT} FROM users WHERE id = ?`)
    .bind(c.get("user").id)
    .first();
  return c.json(publicUser(user));
});

app.get("/api/me/recovery-codes", requireAuth, async c => {
  const row = await c.env.DB
    .prepare("SELECT COUNT(*) AS remaining FROM recovery_codes WHERE user_id = ? AND used_at IS NULL")
    .bind(c.get("user").id)
    .first();
  return c.json({ recoveryCodesRemaining: row ? Number(row.remaining) : 0 });
});

app.post("/api/me/two-factor/reset", requireAuth, async c => {
  if (!allowRequest(`two-factor-reset:${c.get("user").id}`, 5, 60 * 60 * 1000)) {
    return c.json({ error: "Too many reset requests. Try again later." }, 429);
  }
  const body = await readBody(c);
  const password = String(body.password || "");
  const user = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(c.get("user").id).first();
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return c.json({ error: "That password is not correct." }, 401);
  }
  // The new secret waits as pending; the current one (and two-factor sign-in)
  // stays active until /api/me/two-factor/confirm accepts a code from it.
  const secret = generateTotpSecret();
  await c.env.DB
    .prepare("UPDATE users SET totp_pending_secret = ? WHERE id = ?")
    .bind(secret, user.id)
    .run();
  const recoveryCodes = await replaceRecoveryCodes(c.env, user.id);
  return c.json({ secret, otpauthUri: otpauthUri(user.email, secret), recoveryCodes });
});

app.post("/api/me/two-factor/confirm", requireAuth, async c => {
  const userId = c.get("user").id;
  if (!allowRequest(`two-factor-confirm:${userId}`, 10, 15 * 60 * 1000)) {
    return c.json({ error: "Too many verification attempts. Try again later." }, 429);
  }
  const body = await readBody(c);
  const user = await c.env.DB
    .prepare("SELECT totp_pending_secret FROM users WHERE id = ?")
    .bind(userId)
    .first();
  if (!user || !user.totp_pending_secret) {
    return c.json({ error: "Start a new authenticator setup first." }, 400);
  }
  const matchedStep = await verifyTotpCode(user.totp_pending_secret, body.code, 0);
  if (!matchedStep) {
    return c.json({ error: "That code is not valid yet. Wait for the next code in your app and try again." }, 400);
  }
  const currentToken = await sha256Hex(getCookie(c, SESSION_COOKIE) || "");
  const [activated] = await c.env.DB.batch([
    c.env.DB.prepare(`
      UPDATE users
      SET totp_secret = totp_pending_secret, totp_pending_secret = '', totp_enabled = 1, totp_last_step = ?
      WHERE id = ? AND totp_pending_secret = ?
    `).bind(matchedStep, userId, user.totp_pending_secret),
    // A new authenticator usually means a new or lost phone: sign out everywhere else.
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token != ? AND changes() = 1")
      .bind(userId, currentToken)
  ]);
  if (!activated?.meta?.changes) {
    return c.json({ error: "This setup was replaced. Start a new authenticator setup." }, 409);
  }
  const updated = await c.env.DB.prepare(`SELECT ${USER_SELECT} FROM users WHERE id = ?`).bind(userId).first();
  return c.json(publicUser(updated));
});

app.post("/api/me/recovery-codes", requireAuth, async c => {
  if (!allowRequest(`recovery-codes:${c.get("user").id}`, 5, 60 * 60 * 1000)) {
    return c.json({ error: "Too many recovery code requests. Try again later." }, 429);
  }
  const user = await c.env.DB
    .prepare("SELECT totp_enabled FROM users WHERE id = ?")
    .bind(c.get("user").id)
    .first();
  if (!user || !user.totp_enabled) {
    return c.json({ error: "Set up your authenticator app before creating recovery codes." }, 400);
  }
  const recoveryCodes = await replaceRecoveryCodes(c.env, c.get("user").id);
  return c.json({ recoveryCodes, recoveryCodesRemaining: recoveryCodes.length });
});

app.post("/api/me/password", requireAuth, async c => {
  const body = await readBody(c);
  const currentPassword = String(body.currentPassword || "");
  const newPassword = String(body.newPassword || "");
  const weakPassword = passwordError(newPassword);
  if (weakPassword) return c.json({ error: weakPassword }, 400);
  if (currentPassword === newPassword) return c.json({ error: "Choose a password different from your current one." }, 400);
  const userId = c.get("user").id;
  const account = await c.env.DB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(userId).first();
  if (!account || !(await verifyPassword(currentPassword, account.password_hash))) {
    return c.json({ error: "Current password is incorrect." }, 401);
  }

  const hash = await hashPassword(newPassword);
  const token = randomHex(32);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(hash, userId),
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId),
    c.env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+24 hours'))")
      .bind(await sha256Hex(token), userId)
  ]);
  setSessionCookie(c, token);
  return c.json({ ok: true });
});

app.post("/api/auth/logout-all", requireAuth, async c => {
  await c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(c.get("user").id).run();
  setSessionCookie(c, "");
  return c.json({ ok: true });
});

/* ---------- store time ---------- */

// Timestamps are stored in UTC. Reports, "today", receipts and CSV times use
// the store's local time: Philippine time (UTC+8, no daylight saving) unless
// UTC_OFFSET_MINUTES is set as a Worker variable.
function utcOffsetMinutes(env) {
  const value = Number(env.UTC_OFFSET_MINUTES);
  return env.UTC_OFFSET_MINUTES !== undefined && Number.isInteger(value) && value >= -720 && value <= 840 ? value : 480;
}

function localModifier(env) {
  const minutes = utcOffsetMinutes(env);
  return `${minutes >= 0 ? "+" : ""}${minutes} minutes`;
}

function localDate(env, date = new Date()) {
  return new Date(date.getTime() + utcOffsetMinutes(env) * 60000).toISOString().slice(0, 10);
}

function sqlTimestamp(date) {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

/* ---------- wallets ---------- */

// Mirror of public/fee-rules.js so the server can validate what the client
// saves. Fees are only defaults: the cashier can override the exact amount on
// each transaction.
const DEFAULT_FEE_RULES = {
  tiers: [
    { upTo: 500, mode: "fixed", value: 5 },
    { upTo: null, mode: "fixed", value: 10 }
  ],
  roundPercent: true
};

const MAX_FEE_TIERS = 12;

function feeNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeFeeRules(input) {
  const source = input && typeof input === "object" ? input : {};
  const rawTiers = Array.isArray(source.tiers) ? source.tiers : DEFAULT_FEE_RULES.tiers;
  if (!rawTiers.length) return { error: "Add at least one fee tier." };
  if (rawTiers.length > MAX_FEE_TIERS) return { error: `Use ${MAX_FEE_TIERS} fee tiers or fewer.` };

  const tiers = [];
  for (let index = 0; index < rawTiers.length; index++) {
    const raw = rawTiers[index] && typeof rawTiers[index] === "object" ? rawTiers[index] : {};
    const last = index === rawTiers.length - 1;
    const mode = raw.mode === "percent" ? "percent" : "fixed";
    const value = feeNumber(raw.value);
    if (value === null || value < 0) return { error: "Enter a fee of zero or more." };
    if (mode === "percent" && value > 100) return { error: "A percentage fee must be 100% or less." };
    let upTo = null;
    if (!last) {
      upTo = feeNumber(raw.upTo);
      if (upTo === null || upTo <= 0) return { error: "Each tier needs an amount greater than zero." };
      if (tiers.length && upTo <= tiers[tiers.length - 1].upTo) {
        return { error: "Tier amounts must increase from top to bottom." };
      }
    }
    tiers.push({
      upTo: last ? null : Number(upTo.toFixed(2)),
      mode,
      value: Number(value.toFixed(2))
    });
  }
  return {
    rules: {
      tiers,
      roundPercent: source.roundPercent !== false
    }
  };
}

function feeRulesFromRow(row) {
  if (!row || !row.fee_rules) return DEFAULT_FEE_RULES;
  try {
    const parsed = normalizeFeeRules(JSON.parse(row.fee_rules));
    return parsed.error ? DEFAULT_FEE_RULES : parsed.rules;
  } catch {
    return DEFAULT_FEE_RULES;
  }
}

// Mirrors computeFee in public/fee-rules.js so the export can compare the fee
// that was charged with the fee the current tiers would charge.
function matchingFeeTier(rules, amount) {
  const active = rules && Array.isArray(rules.tiers) && rules.tiers.length ? rules : DEFAULT_FEE_RULES;
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) return null;
  let previous = 0;
  for (let index = 0; index < active.tiers.length; index++) {
    const tier = active.tiers[index];
    const last = index === active.tiers.length - 1;
    if (last || value <= tier.upTo) return { tier, index, previous, last };
    previous = tier.upTo;
  }
  return null;
}

function computeFeeForRules(rules, amount) {
  const match = matchingFeeTier(rules, amount);
  if (!match) return 0;
  const value = Number(amount);
  const { tier } = match;
  let fee = tier.mode === "percent" ? value * (tier.value / 100) : tier.value;
  const active = rules && Array.isArray(rules.tiers) && rules.tiers.length ? rules : DEFAULT_FEE_RULES;
  if (tier.mode === "percent" && active.roundPercent !== false) fee = Math.round(fee);
  return Math.max(0, Number(fee.toFixed(2)));
}

function feeTierRangeLabel(match) {
  if (!match) return "";
  const { tier, index, previous, last } = match;
  if (last) return previous > 0 ? `Above ₱${previous}` : "Any amount";
  return index === 0 ? `Up to ₱${tier.upTo}` : `₱${previous} – ₱${tier.upTo}`;
}

// The four wallets a store can run. `rail` is the name stored on each
// transaction; `id` is the wallet's key in the wallets table and the API.
const WALLET_PROVIDERS = [
  { id: "gcash", name: "GCash" },
  { id: "maya", name: "Maya" },
  { id: "gotyme", name: "GoTyme" },
  { id: "maribank", name: "MariBank" }
];
const DEFAULT_WALLET = "gcash";

function walletProvider(id) {
  return WALLET_PROVIDERS.find(provider => provider.id === id) || null;
}

function providerForRail(rail) {
  return WALLET_PROVIDERS.find(provider => provider.name.toLowerCase() === String(rail || "").toLowerCase()) || null;
}

// Requests without a wallet are GCash, so older app versions and records queued
// offline before the update keep working.
function requestedWallet(value) {
  if (value === undefined || value === null || value === "") return walletProvider(DEFAULT_WALLET);
  return walletProvider(String(value).toLowerCase());
}

// The QR image can be ~700 KB, so it is only read by /api/wallet/qr.
const WALLET_COLUMNS =
  "store_id, provider, enabled, display_name, mobile, balance_cents, balance_synced_at, fee_rules, qr_data != '' AS has_qr";

function publicWallet(row) {
  if (!row) return null;
  const provider = walletProvider(row.provider);
  return {
    id: row.provider,
    name: provider ? provider.name : row.provider,
    enabled: Boolean(row.enabled),
    displayName: row.display_name,
    mobile: row.mobile,
    balanceCents: row.balance_cents,
    balanceSyncedAt: row.balance_synced_at,
    hasQr: Boolean(row.has_qr),
    feeRules: feeRulesFromRow(row)
  };
}

function loadWallet(db, storeId, providerId = DEFAULT_WALLET) {
  return db.prepare(`SELECT ${WALLET_COLUMNS} FROM wallets WHERE store_id = ? AND provider = ?`)
    .bind(storeId, providerId)
    .first();
}

// Every wallet of the store, in the fixed GCash, Maya, GoTyme, MariBank order.
async function loadWallets(db, storeId) {
  const { results } = await db.prepare(`SELECT ${WALLET_COLUMNS} FROM wallets WHERE store_id = ?`).bind(storeId).all();
  const byId = new Map((results || []).map(row => [row.provider, row]));
  return WALLET_PROVIDERS.map(provider => publicWallet(byId.get(provider.id) || {
    provider: provider.id, enabled: 0, display_name: "", mobile: "", balance_cents: 0,
    balance_synced_at: null, fee_rules: "", has_qr: 0
  }));
}

function unknownWallet(c) {
  return c.json({ error: "Choose GCash, Maya, GoTyme or MariBank." }, 400);
}

app.get("/api/wallets", requireAuth, async c => {
  return c.json({ wallets: await loadWallets(c.env.DB, c.get("user").store_id) });
});

app.get("/api/wallet", requireAuth, async c => {
  const provider = requestedWallet(c.req.query("wallet"));
  if (!provider) return unknownWallet(c);
  const wallet = await loadWallet(c.env.DB, c.get("user").store_id, provider.id);
  return c.json({ wallet: publicWallet(wallet) });
});

app.get("/api/wallet/qr", requireAuth, async c => {
  const provider = requestedWallet(c.req.query("wallet"));
  if (!provider) return unknownWallet(c);
  const wallet = await c.env.DB
    .prepare("SELECT qr_data FROM wallets WHERE store_id = ? AND provider = ?")
    .bind(c.get("user").store_id, provider.id)
    .first();
  if (!wallet || !wallet.qr_data) return c.json({ error: `No ${provider.name} QR saved yet.` }, 404);
  return c.json({ qr: wallet.qr_data });
});

// Saving a wallet's details also turns it on.
app.post("/api/wallet", requireAuth, requireOwner, async c => {
  const body = await readBody(c);
  const provider = requestedWallet(body.wallet);
  if (!provider) return unknownWallet(c);
  const displayName = String(body.displayName || "").trim();
  const mobile = String(body.mobile || "").trim();
  const qr = body.qr === undefined || body.qr === null ? "" : String(body.qr);
  if (!displayName || displayName.length > 60) {
    return c.json({ error: `Enter the name on your ${provider.name} account.` }, 400);
  }
  if (mobile.length > 30) {
    return c.json({ error: `Enter a valid ${provider.name} number.` }, 400);
  }
  if (qr && (!QR_IMAGE_PATTERN.test(qr) || qr.length > MAX_QR_IMAGE_LENGTH)) {
    return c.json({ error: `Upload a PNG, JPEG or WebP image of your ${provider.name} QR.` }, 400);
  }
  const storeId = c.get("user").store_id;
  await c.env.DB.prepare(`
    INSERT INTO wallets (store_id, provider, enabled, display_name, mobile, qr_data, created_at, updated_at)
    VALUES (?, ?, 1, ?, ?, ?, datetime('now'), datetime('now'))
    ON CONFLICT(store_id, provider) DO UPDATE SET
      enabled = 1,
      display_name = excluded.display_name,
      mobile = excluded.mobile,
      qr_data = CASE WHEN excluded.qr_data = '' THEN wallets.qr_data ELSE excluded.qr_data END,
      updated_at = datetime('now')
  `).bind(storeId, provider.id, displayName, mobile, qr).run();
  const wallet = await loadWallet(c.env.DB, storeId, provider.id);
  return c.json({ wallet: publicWallet(wallet) });
});

// Turning a wallet off hides it from cashiers; its details, balance and
// records are kept, so turning it back on picks up where it left off.
app.post("/api/wallet/enabled", requireAuth, requireOwner, async c => {
  const body = await readBody(c);
  const provider = requestedWallet(body.wallet);
  if (!provider || !body.wallet) return unknownWallet(c);
  const enabled = body.enabled === true;
  const storeId = c.get("user").store_id;
  if (!enabled) {
    const others = await c.env.DB
      .prepare("SELECT COUNT(*) AS count FROM wallets WHERE store_id = ? AND enabled = 1 AND provider != ?")
      .bind(storeId, provider.id)
      .first();
    if (!others || !others.count) return c.json({ error: "Keep at least one wallet turned on." }, 400);
  }
  await c.env.DB.prepare(`
    INSERT INTO wallets (store_id, provider, enabled) VALUES (?, ?, ?)
    ON CONFLICT(store_id, provider) DO UPDATE SET enabled = excluded.enabled, updated_at = datetime('now')
  `).bind(storeId, provider.id, enabled ? 1 : 0).run();
  return c.json({ wallets: await loadWallets(c.env.DB, storeId) });
});

app.post("/api/fees", requireAuth, requireOwner, async c => {
  const body = await readBody(c);
  const provider = requestedWallet(body.wallet);
  if (!provider) return unknownWallet(c);
  const parsed = normalizeFeeRules(body);
  if (parsed.error) return c.json({ error: parsed.error }, 400);
  await c.env.DB.prepare(`
    INSERT INTO wallets (store_id, provider, fee_rules, created_at, updated_at)
    VALUES (?, ?, ?, datetime('now'), datetime('now'))
    ON CONFLICT(store_id, provider) DO UPDATE SET
      fee_rules = excluded.fee_rules,
      updated_at = datetime('now')
  `).bind(c.get("user").store_id, provider.id, JSON.stringify(parsed.rules)).run();
  return c.json({ wallet: provider.id, feeRules: parsed.rules });
});

app.post("/api/wallet/balance", requireAuth, async c => {
  const body = await readBody(c);
  const provider = requestedWallet(body.wallet);
  if (!provider) return unknownWallet(c);
  const balanceCents = cents(body.balance);
  if (!Number.isSafeInteger(balanceCents) || balanceCents < 0 || balanceCents > MAX_WALLET_BALANCE_CENTS) {
    return c.json({ error: `Enter the balance shown in your ${provider.name} app.` }, 400);
  }
  const storeId = c.get("user").store_id;
  await c.env.DB.prepare(`
    INSERT INTO wallets (store_id, provider, balance_cents, balance_synced_at, created_at, updated_at)
    VALUES (?, ?, ?, datetime('now'), datetime('now'), datetime('now'))
    ON CONFLICT(store_id, provider) DO UPDATE SET
      balance_cents = excluded.balance_cents,
      balance_synced_at = excluded.balance_synced_at,
      updated_at = datetime('now')
  `).bind(storeId, provider.id, balanceCents).run();
  const wallet = await loadWallet(c.env.DB, storeId, provider.id);
  return c.json({ wallet: publicWallet(wallet) });
});

/* ---------- ledger queries ---------- */

const TRANSACTION_COLUMNS = `
  t.reference, t.type, t.rail, t.customer_name, t.mobile, t.amount_cents, t.fee_cents, t.cash_cents, t.wallet_fee_cents,
  t.status, t.created_at, t.receipt_reference, t.voided_at, t.void_reason, t.user_id, t.category, t.product,
  COALESCE(u.name, '') AS recorded_by, COALESCE(v.name, '') AS voided_by_name`;

const TRANSACTION_FROM = `
  FROM transactions t
  LEFT JOIN users u ON u.id = t.user_id
  LEFT JOIN users v ON v.id = t.voided_by`;

// Totals for a set of conditions on the "t" alias. Voided records are
// counted separately and left out of every money total. A load is stored as
// type 'in' (it sends wallet money like a cash-in) but totalled on its own.
async function ledgerTotals(db, conditions, params) {
  const row = await db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN t.voided_at IS NULL AND t.type = 'in' AND t.category != 'load' THEN t.amount_cents END), 0) AS cash_in_cents,
      COALESCE(SUM(CASE WHEN t.voided_at IS NULL AND t.type = 'out' THEN t.amount_cents END), 0) AS cash_out_cents,
      COALESCE(SUM(CASE WHEN t.voided_at IS NULL AND t.category = 'load' THEN t.amount_cents END), 0) AS load_cents,
      COALESCE(SUM(CASE WHEN t.voided_at IS NULL THEN t.fee_cents END), 0) AS fees_cents,
      COALESCE(SUM(CASE WHEN t.voided_at IS NULL THEN t.wallet_fee_cents END), 0) AS wallet_fees_cents,
      COALESCE(SUM(CASE WHEN t.voided_at IS NULL THEN t.cash_cents END), 0) AS cash_net_cents,
      COALESCE(SUM(CASE WHEN t.voided_at IS NULL AND t.type = 'in' AND t.category != 'load' THEN 1 ELSE 0 END), 0) AS in_count,
      COALESCE(SUM(CASE WHEN t.voided_at IS NULL AND t.type = 'out' THEN 1 ELSE 0 END), 0) AS out_count,
      COALESCE(SUM(CASE WHEN t.voided_at IS NULL AND t.category = 'load' THEN 1 ELSE 0 END), 0) AS load_count,
      COALESCE(SUM(CASE WHEN t.voided_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS voided_count,
      COUNT(*) AS transaction_count
    FROM transactions t WHERE ${conditions.join(" AND ")}
  `).bind(...params).first();
  return row || {};
}

// Date-range conditions in the store's local time.
function dateConditions(c, conditions, params) {
  const from = String(c.req.query("from") || c.req.query("date") || "");
  const to = String(c.req.query("to") || c.req.query("date") || "");
  if ((from && !isValidDate(from)) || (to && !isValidDate(to))) return "Dates must use YYYY-MM-DD format.";
  if (from && to && from > to) return "From date must be on or before To date.";
  const modifier = localModifier(c.env);
  if (from) { conditions.push("date(t.created_at, ?) >= ?"); params.push(modifier, from); }
  if (to) { conditions.push("date(t.created_at, ?) <= ?"); params.push(modifier, to); }
  return "";
}

/* ---------- shifts ---------- */

async function describeShift(db, shift) {
  if (!shift) return null;
  const totals = await db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN cash_cents > 0 THEN cash_cents END), 0) AS cash_received_cents,
      COALESCE(SUM(CASE WHEN cash_cents < 0 THEN -cash_cents END), 0) AS cash_paid_cents,
      COUNT(*) AS transaction_count
    FROM transactions WHERE shift_id = ? AND voided_at IS NULL
  `).bind(shift.id).first();
  const liveExpected = shift.opening_cash_cents + totals.cash_received_cents - totals.cash_paid_cents;
  const expected = shift.closed_at && shift.expected_cash_cents !== null ? shift.expected_cash_cents : liveExpected;
  return {
    id: shift.id,
    userId: shift.user_id,
    userName: shift.user_name || "",
    openedAt: shift.opened_at,
    closedAt: shift.closed_at,
    openingCashCents: shift.opening_cash_cents,
    cashReceivedCents: totals.cash_received_cents,
    cashPaidCents: totals.cash_paid_cents,
    transactionCount: totals.transaction_count,
    expectedCashCents: expected,
    countedCashCents: shift.counted_cash_cents,
    differenceCents: shift.counted_cash_cents === null || shift.counted_cash_cents === undefined
      ? null
      : shift.counted_cash_cents - expected,
    note: shift.note || ""
  };
}

function openShiftRow(db, userId) {
  return db.prepare(`
    SELECT s.*, u.name AS user_name FROM shifts s JOIN users u ON u.id = s.user_id
    WHERE s.user_id = ? AND s.closed_at IS NULL
  `).bind(userId).first();
}

// Snapshot of the expected drawer cash for a shift, used when it closes.
const EXPECTED_CASH_SQL = `
  opening_cash_cents + COALESCE((
    SELECT SUM(cash_cents) FROM transactions WHERE shift_id = shifts.id AND voided_at IS NULL
  ), 0)`;

app.get("/api/shifts/current", requireAuth, async c => {
  const shift = await openShiftRow(c.env.DB, c.get("user").id);
  return c.json({ shift: await describeShift(c.env.DB, shift) });
});

app.post("/api/shifts/open", requireAuth, async c => {
  const body = await readBody(c);
  const openingCents = cents(body.openingCash);
  if (!Number.isSafeInteger(openingCents) || openingCents < 0 || openingCents > MAX_WALLET_BALANCE_CENTS) {
    return c.json({ error: "Enter the cash in the drawer at the start of the shift." }, 400);
  }
  const user = c.get("user");
  try {
    await c.env.DB
      .prepare("INSERT INTO shifts (store_id, user_id, opening_cash_cents) VALUES (?, ?, ?)")
      .bind(user.store_id, user.id, openingCents)
      .run();
  } catch (error) {
    if (/UNIQUE constraint failed/i.test(error.message || "")) {
      return c.json({ error: "You already have a shift open. Close it before opening another." }, 409);
    }
    throw error;
  }
  return c.json({ shift: await describeShift(c.env.DB, await openShiftRow(c.env.DB, user.id)) }, 201);
});

app.post("/api/shifts/close", requireAuth, async c => {
  const body = await readBody(c);
  const countedCents = cents(body.countedCash);
  const note = String(body.note || "").trim().slice(0, 200);
  if (!Number.isSafeInteger(countedCents) || countedCents < 0 || countedCents > MAX_WALLET_BALANCE_CENTS) {
    return c.json({ error: "Enter the cash you counted in the drawer." }, 400);
  }
  const user = c.get("user");
  const shift = await openShiftRow(c.env.DB, user.id);
  if (!shift) return c.json({ error: "There is no open shift to close." }, 409);
  await c.env.DB.prepare(`
    UPDATE shifts
    SET closed_at = datetime('now'), counted_cash_cents = ?, note = ?, expected_cash_cents = ${EXPECTED_CASH_SQL}
    WHERE id = ? AND closed_at IS NULL
  `).bind(countedCents, note, shift.id).run();
  const closed = await c.env.DB.prepare(`
    SELECT s.*, u.name AS user_name FROM shifts s JOIN users u ON u.id = s.user_id WHERE s.id = ?
  `).bind(shift.id).first();
  return c.json({ shift: await describeShift(c.env.DB, closed) });
});

app.get("/api/shifts", requireAuth, async c => {
  const user = c.get("user");
  const ownerView = user.role === "owner";
  const { results } = await c.env.DB.prepare(`
    SELECT s.*, u.name AS user_name FROM shifts s JOIN users u ON u.id = s.user_id
    WHERE s.store_id = ? ${ownerView ? "" : "AND s.user_id = ?"}
    ORDER BY s.id DESC LIMIT 30
  `).bind(...(ownerView ? [user.store_id] : [user.store_id, user.id])).all();
  const shifts = [];
  for (const row of results || []) shifts.push(await describeShift(c.env.DB, row));
  return c.json({ shifts });
});

/* ---------- dashboard and ledger ---------- */

app.get("/api/dashboard", requireAuth, async c => {
  const user = c.get("user");
  const today = localDate(c.env);
  const [wallets, todayTotals, recent, shiftRow, team] = await Promise.all([
    loadWallets(c.env.DB, user.store_id),
    ledgerTotals(c.env.DB, ["t.store_id = ?", "date(t.created_at, ?) = ?"], [user.store_id, localModifier(c.env), today]),
    c.env.DB.prepare(`
      SELECT ${TRANSACTION_COLUMNS} ${TRANSACTION_FROM}
      WHERE t.store_id = ? ORDER BY t.id DESC LIMIT 5
    `).bind(user.store_id).all(),
    openShiftRow(c.env.DB, user.id),
    c.env.DB.prepare("SELECT COUNT(*) AS members FROM users WHERE store_id = ? AND role != 'removed' AND totp_enabled = 1")
      .bind(user.store_id).first()
  ]);
  return c.json({
    wallets,
    // Kept for app versions from before multiple wallets.
    wallet: wallets.find(wallet => wallet.id === DEFAULT_WALLET) || null,
    today,
    todayTotals,
    recentTransactions: recent.results || [],
    shift: await describeShift(c.env.DB, shiftRow),
    teamSize: team ? Number(team.members) : 1
  });
});

const LEDGER_LIMIT = 500;

app.get("/api/transactions", requireAuth, async c => {
  const storeId = c.get("user").store_id;
  const conditions = ["t.store_id = ?"];
  const params = [storeId];
  const dateError = dateConditions(c, conditions, params);
  if (dateError) return c.json({ error: dateError }, 400);
  // A wallet filter narrows the totals as well as the rows.
  const walletFilter = c.req.query("wallet");
  if (walletFilter && walletFilter !== "all") {
    const provider = walletProvider(String(walletFilter).toLowerCase());
    if (!provider) return unknownWallet(c);
    conditions.push("t.rail = ?");
    params.push(provider.name);
  }
  // Totals cover the whole date range, however many rows are listed.
  const totals = await ledgerTotals(c.env.DB, conditions, params);

  const type = c.req.query("type");
  const query = String(c.req.query("q") || "").toLowerCase();
  const rowConditions = [...conditions];
  const rowParams = [...params];
  if (type === "in") {
    rowConditions.push("t.type = 'in' AND t.category != 'load'");
  } else if (type === "out") {
    rowConditions.push("t.type = 'out'");
  } else if (type === "load") {
    rowConditions.push("t.category = 'load'");
  }
  if (query) {
    rowConditions.push("(LOWER(t.reference) LIKE ? OR LOWER(t.customer_name) LIKE ? OR LOWER(t.mobile) LIKE ? OR LOWER(t.receipt_reference) LIKE ?)");
    rowParams.push(`%${query}%`, `%${query}%`, `%${query}%`, `%${query}%`);
  }
  const { results } = await c.env.DB.prepare(`
    SELECT ${TRANSACTION_COLUMNS} ${TRANSACTION_FROM}
    WHERE ${rowConditions.join(" AND ")} ORDER BY t.id DESC LIMIT ?
  `).bind(...rowParams, LEDGER_LIMIT + 1).all();
  const rows = results || [];
  return c.json({
    transactions: rows.slice(0, LEDGER_LIMIT),
    totals,
    limit: LEDGER_LIMIT,
    truncated: rows.length > LEDGER_LIMIT
  });
});

function normalizeReceiptReference(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
}

const CLIENT_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const OFFLINE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

async function transactionByReference(db, storeId, reference) {
  return db.prepare(`SELECT ${TRANSACTION_COLUMNS} ${TRANSACTION_FROM} WHERE t.store_id = ? AND t.reference = ?`)
    .bind(storeId, reference)
    .first();
}

async function duplicateReceiptResponse(c, storeId, provider, receiptReference) {
  const duplicate = await c.env.DB.prepare(`
    SELECT reference FROM transactions
    WHERE store_id = ? AND rail = ? AND receipt_reference = ? AND voided_at IS NULL
  `).bind(storeId, provider.name, receiptReference).first();
  if (!duplicate) return null;
  return c.json({
    error: `This ${provider.name} receipt is already recorded as ${duplicate.reference}. Void that record first if it was wrong.`,
    duplicateOf: duplicate.reference
  }, 409);
}

async function walletBalanceCents(db, storeId, providerId) {
  const wallet = await loadWallet(db, storeId, providerId);
  return wallet?.balance_cents ?? 0;
}

app.post("/api/transactions", requireAuth, async c => {
  const body = await readBody(c);
  const { type: requestedType, mobile, amount, fee } = body;
  // A load sends wallet money for the customer exactly like a cash-in, so it
  // is stored as type 'in' with category 'load' and follows every cash-in rule.
  const isLoad = requestedType === "load";
  const type = isLoad ? "in" : requestedType;
  // A load receipt often shows only the number loaded, so its name is optional.
  const customerName = isLoad && typeof body.customerName === "string" && !body.customerName.trim()
    ? "Load customer"
    : body.customerName;
  const product = isLoad ? String(body.product ?? "").replace(/\s+/g, " ").trim().slice(0, 80) : "";
  if (typeof type !== "string" || typeof customerName !== "string" || typeof mobile !== "string" ||
      customerName.trim().length === 0 || customerName.length > 80 ||
      mobile.trim().length === 0 || mobile.length > 30) {
    return c.json({ error: "Invalid transaction details." }, 400);
  }
  const provider = requestedWallet(body.wallet);
  if (!provider) return unknownWallet(c);
  const amountCents = cents(amount);
  const feeCents = cents(fee);
  if (!["in", "out"].includes(type) ||
      !Number.isSafeInteger(amountCents) || amountCents <= 0 ||
      !Number.isSafeInteger(feeCents) || feeCents < 0) {
    return c.json({ error: "Invalid transaction details." }, 400);
  }
  if (type === "out" && feeCents > amountCents) {
    return c.json({ error: "The fee cannot be more than the amount received." }, 400);
  }
  // What the wallet itself charged the store for a cash-in or load send (a
  // bank transfer fee or a load's convenience fee, say). It leaves the wallet
  // with the amount; the customer's cash does not change. A cash-out's receipt
  // fee is the customer's, so it is never recorded. Apps before 2.14 send no
  // wallet fee: 0.
  const walletFeeCents = type === "in" ? cents(body.walletFee ?? 0) : 0;
  if (!Number.isSafeInteger(walletFeeCents) || walletFeeCents < 0 || walletFeeCents > MAX_WALLET_FEE_CENTS) {
    return c.json({ error: "Enter the wallet fee as an amount from ₱0.00 to ₱1,000.00." }, 400);
  }
  const debitCents = amountCents + walletFeeCents;
  // `gcashReference` is the field name used by app versions before 2.13.
  const receiptReference = normalizeReceiptReference(body.receiptReference ?? body.gcashReference);
  const clientId = typeof body.clientId === "string" && CLIENT_ID_PATTERN.test(body.clientId) ? body.clientId : "";

  const user = c.get("user");
  const storeId = user.store_id;

  // An offline-queued record that already reached the server is returned as is,
  // so retries never record the same transaction twice.
  if (clientId) {
    const replay = await c.env.DB
      .prepare("SELECT reference FROM transactions WHERE store_id = ? AND client_id = ?")
      .bind(storeId, clientId)
      .first();
    if (replay) {
      const existing = await transactionByReference(c.env.DB, storeId, replay.reference);
      const replayProvider = providerForRail(existing?.rail) || provider;
      return c.json({
        ...existing,
        balanceCents: await walletBalanceCents(c.env.DB, storeId, replayProvider.id),
        replayed: true
      }, 200);
    }
  }
  if (receiptReference) {
    const duplicate = await duplicateReceiptResponse(c, storeId, provider, receiptReference);
    if (duplicate) return duplicate;
  }

  // Records queued offline keep the time they were made on the device.
  let createdAt = new Date();
  if (clientId && body.recordedAt) {
    const recorded = new Date(String(body.recordedAt));
    const age = Date.now() - recorded.getTime();
    if (Number.isFinite(age) && age >= -5 * 60 * 1000 && age <= OFFLINE_MAX_AGE_MS) {
      createdAt = recorded.getTime() > Date.now() ? new Date() : recorded;
    }
  }
  const createdAtSql = sqlTimestamp(createdAt);

  const wallet = await loadWallet(c.env.DB, storeId, provider.id);
  if (!wallet || !wallet.enabled) {
    return c.json({ error: `The ${provider.name} wallet is turned off for this store.` }, 400);
  }
  if (!wallet.display_name || !wallet.mobile) {
    return c.json({ error: `Complete your ${provider.name} wallet setup first.` }, 400);
  }
  if (type === "in" && debitCents > wallet.balance_cents) {
    return c.json({ error: `That is more than your recorded ${provider.name} balance. Sync your balance first.` }, 400);
  }
  if (type === "out" && wallet.balance_cents + amountCents > MAX_WALLET_BALANCE_CENTS) {
    return c.json({ error: `That amount exceeds the supported ${provider.name} wallet balance.` }, 400);
  }

  const reference = `${isLoad ? "LOD" : type === "in" ? "INP" : "OUT"}-${localDate(c.env, createdAt).replace(/-/g, "")}-${randomInt(100000000, 999999999)}`;
  const cashCents = type === "in" ? amountCents + feeCents : -(amountCents - feeCents);
  // The balance moves relative to its current value, so two cashiers recording
  // at the same moment both succeed instead of one getting a conflict.
  const walletUpdate = type === "in"
    ? c.env.DB.prepare(`
        UPDATE wallets SET balance_cents = balance_cents - ?1, updated_at = datetime('now')
        WHERE store_id = ?2 AND provider = ?3 AND balance_cents >= ?1
      `).bind(debitCents, storeId, provider.id)
    : c.env.DB.prepare(`
        UPDATE wallets SET balance_cents = balance_cents + ?1, updated_at = datetime('now')
        WHERE store_id = ?2 AND provider = ?3 AND balance_cents <= ?4
      `).bind(amountCents, storeId, provider.id, MAX_WALLET_BALANCE_CENTS - amountCents);
  let results;
  try {
    results = await c.env.DB.batch([
      walletUpdate,
      c.env.DB.prepare(`
        INSERT INTO transactions
          (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, cash_cents, status,
           user_id, store_id, receipt_reference, client_id, created_at, shift_id, wallet_fee_cents,
           category, product)
        SELECT ?1, ?2, ?13, ?3, ?4, ?5, ?6, ?7, 'recorded', ?8, ?9, ?10, ?11, ?12,
          (SELECT id FROM shifts
           WHERE user_id = ?8 AND opened_at <= ?12 AND (closed_at IS NULL OR closed_at >= ?12)
           ORDER BY id DESC LIMIT 1), ?14, ?15, ?16
        WHERE changes() = 1
      `).bind(
        reference, type, customerName.trim(), mobile.trim(), amountCents, feeCents, cashCents,
        user.id, storeId, receiptReference, clientId, createdAtSql, provider.name, walletFeeCents,
        isLoad ? "load" : "cash", product
      )
    ]);
  } catch (error) {
    if (/UNIQUE constraint failed/i.test(error.message || "")) {
      if (receiptReference) {
        const duplicate = await duplicateReceiptResponse(c, storeId, provider, receiptReference);
        if (duplicate) return duplicate;
      }
      return c.json({ error: "This transaction was already recorded. Refresh the ledger." }, 409);
    }
    throw error;
  }
  if (!results[0]?.meta?.changes) {
    return c.json({ error: `The ${provider.name} balance is lower than this ${isLoad ? "load" : "cash-in"}. Sync your balance and try again.` }, 409);
  }
  const saved = await transactionByReference(c.env.DB, storeId, reference);
  return c.json({ ...saved, balanceCents: await walletBalanceCents(c.env.DB, storeId, provider.id) }, 201);
});

app.post("/api/transactions/:reference/void", requireAuth, async c => {
  const user = c.get("user");
  const reference = String(c.req.param("reference") || "");
  const body = await readBody(c);
  const reason = String(body.reason || "").trim();
  if (reason.length < 3 || reason.length > 120) {
    return c.json({ error: "Say why this record is being voided (3 to 120 characters)." }, 400);
  }
  const row = await c.env.DB.prepare(`
    SELECT id, type, rail, amount_cents, wallet_fee_cents, user_id, voided_at FROM transactions WHERE store_id = ? AND reference = ?
  `).bind(user.store_id, reference).first();
  if (!row) return c.json({ error: "Transaction not found." }, 404);
  if (row.voided_at) return c.json({ error: "This transaction is already voided." }, 409);
  if (user.role !== "owner" && row.user_id !== user.id) {
    return c.json({ error: "Only the store owner or the cashier who recorded it can void this." }, 403);
  }
  // Voiding undoes the record's effect on the recorded balance of the wallet it
  // used. The record itself stays in the ledger, marked voided, for the audit trail.
  const provider = providerForRail(row.rail) || walletProvider(DEFAULT_WALLET);
  const balanceUpdate = row.type === "in"
    ? c.env.DB.prepare(`
        UPDATE wallets SET balance_cents = MIN(balance_cents + ?1, ?4), updated_at = datetime('now')
        WHERE store_id = ?2 AND provider = ?3 AND changes() = 1
      `).bind(row.amount_cents + (row.wallet_fee_cents || 0), user.store_id, provider.id, MAX_WALLET_BALANCE_CENTS)
    : c.env.DB.prepare(`
        UPDATE wallets SET balance_cents = MAX(balance_cents - ?1, 0), updated_at = datetime('now')
        WHERE store_id = ?2 AND provider = ?3 AND changes() = 1
      `).bind(row.amount_cents, user.store_id, provider.id);
  await c.env.DB.batch([
    c.env.DB.prepare(`
      UPDATE transactions SET voided_at = datetime('now'), voided_by = ?, void_reason = ?
      WHERE id = ? AND voided_at IS NULL
    `).bind(user.id, reason, row.id),
    balanceUpdate
  ]);
  const saved = await transactionByReference(c.env.DB, user.store_id, reference);
  return c.json({ ...saved, balanceCents: await walletBalanceCents(c.env.DB, user.store_id, provider.id) });
});

/* ---------- team ---------- */

app.get("/api/team", requireAuth, requireOwner, async c => {
  const storeId = c.get("user").store_id;
  const [members, invites] = await Promise.all([
    c.env.DB.prepare(`
      SELECT id, name, email, role, created_at, totp_enabled FROM users
      WHERE store_id = ? AND role != 'removed' ORDER BY role = 'owner' DESC, name
    `).bind(storeId).all(),
    c.env.DB.prepare(`
      SELECT id, created_at, expires_at FROM store_invites
      WHERE store_id = ? AND used_at IS NULL AND expires_at > datetime('now') ORDER BY id DESC
    `).bind(storeId).all()
  ]);
  return c.json({
    members: (members.results || []).map(member => ({
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role,
      joinedAt: member.created_at,
      setupComplete: Boolean(member.totp_enabled),
      isYou: member.id === c.get("user").id
    })),
    invites: invites.results || []
  });
});

app.post("/api/team/invites", requireAuth, requireOwner, async c => {
  const user = c.get("user");
  if (!allowRequest(`team-invite:${user.id}`, 10, 60 * 60 * 1000)) {
    return c.json({ error: "Too many invites. Try again later." }, 429);
  }
  const code = generateInviteCode();
  await c.env.DB.prepare(`
    INSERT INTO store_invites (store_id, code_hash, created_by, expires_at)
    VALUES (?, ?, ?, datetime('now', ?))
  `).bind(user.store_id, await hashInviteCode(code), user.id, `+${INVITE_TTL_DAYS} days`).run();
  return c.json({ code, expiresInDays: INVITE_TTL_DAYS }, 201);
});

app.post("/api/team/invites/:id/revoke", requireAuth, requireOwner, async c => {
  await c.env.DB.prepare("DELETE FROM store_invites WHERE id = ? AND store_id = ? AND used_at IS NULL")
    .bind(Number(c.req.param("id")) || 0, c.get("user").store_id)
    .run();
  return c.json({ ok: true });
});

app.post("/api/team/members/:id/remove", requireAuth, requireOwner, async c => {
  const owner = c.get("user");
  const memberId = Number(c.req.param("id")) || 0;
  if (memberId === owner.id) return c.json({ error: "The store owner cannot be removed." }, 400);
  const member = await c.env.DB
    .prepare("SELECT id FROM users WHERE id = ? AND store_id = ? AND role = 'cashier'")
    .bind(memberId, owner.store_id)
    .first();
  if (!member) return c.json({ error: "That cashier is not part of this store." }, 404);
  // The account stays (its name remains on the records it made) but it can no
  // longer sign in, its sessions end, and an open shift is closed uncounted.
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET role = 'removed' WHERE id = ?").bind(memberId),
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(memberId),
    c.env.DB.prepare(`
      UPDATE shifts SET closed_at = datetime('now'), expected_cash_cents = ${EXPECTED_CASH_SQL},
        note = 'Closed automatically: cashier removed from the store'
      WHERE user_id = ? AND closed_at IS NULL
    `).bind(memberId)
  ]);
  return c.json({ ok: true });
});

/* ---------- CSV export ---------- */

function csvCell(value) {
  let text = String(value ?? "");
  // A plain number such as -990.00 is not a formula; quoting it would make a
  // spreadsheet read it as text and leave it out of its sums.
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

app.get("/api/export", requireAuth, async c => {
  const storeId = c.get("user").store_id;
  const conditions = ["t.store_id = ?"];
  const params = [storeId];
  const dateError = dateConditions(c, conditions, params);
  if (dateError) return c.json({ error: dateError }, 400);
  const walletFilter = c.req.query("wallet");
  if (walletFilter && walletFilter !== "all") {
    const provider = walletProvider(String(walletFilter).toLowerCase());
    if (!provider) return unknownWallet(c);
    conditions.push("t.rail = ?");
    params.push(provider.name);
  }
  const { results } = await c.env.DB.prepare(`
    SELECT ${TRANSACTION_COLUMNS}, datetime(t.created_at, ?) AS local_time, datetime(t.voided_at, ?) AS local_voided
    ${TRANSACTION_FROM}
    WHERE ${conditions.join(" AND ")} ORDER BY t.id DESC
  `).bind(localModifier(c.env), localModifier(c.env), ...params).all();
  // Each record is compared with the fee tiers of the wallet it used.
  const feeRulesByRail = new Map(
    (await loadWallets(c.env.DB, storeId)).map(wallet => [wallet.name.toLowerCase(), wallet.feeRules])
  );
  const csv = [
    "Reference,Type,Wallet,Customer,Mobile,Amount PHP,Fee PHP,Cash PHP,Receipt Reference,Tier,Tier Fee PHP,Fee Matches Tier,Status,Recorded By,Created (local),Voided (local),Voided By,Void Reason,Wallet Fee PHP,Wallet Change PHP,Product",
    ...(results || []).map(row => {
      const amount = row.amount_cents / 100;
      const chargedFee = row.fee_cents / 100;
      const feeRules = feeRulesByRail.get(String(row.rail).toLowerCase()) || DEFAULT_FEE_RULES;
      const tierFee = computeFeeForRules(feeRules, amount);
      // Signed like Cash PHP but for the wallet: a cash-in sends the amount and
      // its wallet fee out of the wallet, a cash-out brings the amount in.
      const walletChangeCents = row.type === "in"
        ? -(row.amount_cents + (row.wallet_fee_cents || 0))
        : row.amount_cents;
      return [
        row.reference, row.category === "load" ? "load" : row.type, row.rail, row.customer_name, row.mobile,
        amount.toFixed(2), chargedFee.toFixed(2), (row.cash_cents / 100).toFixed(2), row.receipt_reference,
        feeTierRangeLabel(matchingFeeTier(feeRules, amount)),
        tierFee.toFixed(2), Math.abs(tierFee - chargedFee) < 0.005 ? "Yes" : "No",
        row.voided_at ? "voided" : row.status, row.recorded_by, row.local_time,
        row.local_voided || "", row.voided_by_name, row.void_reason,
        ((row.wallet_fee_cents || 0) / 100).toFixed(2),
        (walletChangeCents / 100).toFixed(2), row.product || ""
      ].map(csvCell).join(",");
    })
  ].join("\n");
  return c.body(csv, 200, {
    "Content-Type": "text/csv",
    "Content-Disposition": 'attachment; filename="ledgerly-transactions.csv"'
  });
});

app.all("/api/*", c => c.json({ error: "API endpoint not found." }, 404));

// The installed PWA's service worker intercepts shares and stores the image on
// the device. This page only appears if the share arrives before that worker is
// active, so it explains the one-time step instead of dropping the screenshot.
app.post("/share-target", c => c.html(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Open Ledgerly first</title></head>
<body style="font-family:system-ui,sans-serif;padding:24px;line-height:1.55;color:#0f172a">
<h1 style="font-size:20px">Open Ledgerly first</h1>
<p>Ledgerly needs one normal visit (or an installed app) before it can receive a shared screenshot.</p>
<p>Open Ledgerly, then share the screenshot again from your gallery.</p>
<p><a href="/" style="color:#0f766e;font-weight:700">Open Ledgerly</a></p>
</body></html>`, 200, { "Cache-Control": "no-store" }));

/* ---------- static app shell ---------- */

app.all("*", async c => {
  const assetResponse = await c.env.ASSETS.fetch(c.req.raw);
  const response = new Response(assetResponse.body, assetResponse);
  const pathname = new URL(c.req.url).pathname;
  if (pathname.endsWith(".webmanifest")) response.headers.set("Content-Type", "application/manifest+json");
  if (pathname.endsWith(".html")) response.headers.set("Cache-Control", "no-store");
  if (pathname.endsWith("/service-worker.js")) response.headers.set("Cache-Control", "no-cache");
  if (pathname.startsWith("/vendor/")) response.headers.set("Cache-Control", "public, max-age=604800");
  if (pathname.endsWith(".traineddata.gz")) response.headers.set("Content-Type", "application/gzip");
  return response;
});

/* ---------- nightly: backup and clean-up ---------- */

// Every night (the cron in wrangler.jsonc) the store's data is copied into the
// separate BACKUP_DB database as SQL that replays into a database with the
// same migrations, and expired sign-in sessions are deleted. Sessions are
// not backed up: they expire within a day. Backups do hold password hashes
// and authenticator secrets, so BACKUP_DB must stay as private as DB.
// scripts/backup.mjs lists the backups and downloads one as a .sql file.
const BACKUP_SKIP_TABLES = new Set(["sessions", "d1_migrations", "sqlite_sequence"]);
// D1 caps a value at 2 MB; parts stay well under it.
const BACKUP_PART_CHARS = 600000;
const BACKUP_DAILY_DAYS = 14;
const BACKUP_WEEKLY_DAYS = 182;

function sqlLiteral(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (typeof value === "boolean") return value ? "1" : "0";
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    const bytes = new Uint8Array(value.buffer ? value.buffer : value);
    return `X'${Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")}'`;
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

async function backupDatabase(env, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const { results: tableRows } = await env.DB.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'
    ORDER BY name
  `).all();
  const tables = tableRows.map(row => row.name).filter(name => !BACKUP_SKIP_TABLES.has(name));
  const parts = [];
  let current = [
    `-- Ledgerly backup of ${now.toISOString()}: ${tables.join(", ")}.`,
    "-- Replay into a database that has the same migrations applied.",
    "PRAGMA defer_foreign_keys = true;"
  ];
  let size = 0;
  let rows = 0;
  const push = line => {
    if (size + line.length > BACKUP_PART_CHARS && current.length) {
      parts.push(current.join("\n"));
      current = [];
      size = 0;
    }
    current.push(line);
    size += line.length + 1;
  };
  // Empty every table before refilling any: deleting users or stores cascades
  // to their rows, so a later DELETE must not undo an earlier INSERT. Foreign
  // keys are checked once the replay ends, so the insert order does not matter.
  for (const table of tables) push(`DELETE FROM "${table}";`);
  for (const table of tables) {
    let lastRowid = 0;
    for (;;) {
      const { results } = await env.DB
        .prepare(`SELECT rowid AS backup_rowid, * FROM "${table}" WHERE rowid > ? ORDER BY rowid LIMIT 500`)
        .bind(lastRowid)
        .all();
      if (!results.length) break;
      for (const row of results) {
        lastRowid = row.backup_rowid;
        const columns = Object.keys(row).filter(column => column !== "backup_rowid");
        push(`INSERT INTO "${table}" (${columns.map(column => `"${column}"`).join(", ")}) VALUES (${columns.map(column => sqlLiteral(row[column])).join(", ")});`);
        rows++;
      }
      if (results.length < 500) break;
    }
  }
  if (current.length) parts.push(current.join("\n"));

  const backups = env.BACKUP_DB;
  await backups.prepare(`
    CREATE TABLE IF NOT EXISTS backup_parts (
      day TEXT NOT NULL,
      part INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      rows INTEGER NOT NULL DEFAULT 0,
      sql TEXT NOT NULL,
      PRIMARY KEY (day, part)
    )
  `).run();
  await backups.batch([
    backups.prepare("DELETE FROM backup_parts WHERE day = ?").bind(day),
    ...parts.map((sql, index) => backups
      .prepare("INSERT INTO backup_parts (day, part, rows, sql) VALUES (?, ?, ?, ?)")
      .bind(day, index, index === 0 ? rows : 0, sql)),
    // Keep every backup for two weeks, then Sundays' for six months.
    backups.prepare(`
      DELETE FROM backup_parts
      WHERE (day < date(?1, '-${BACKUP_DAILY_DAYS} days') AND strftime('%w', day) != '0')
         OR day < date(?1, '-${BACKUP_WEEKLY_DAYS} days')
    `).bind(day)
  ]);
  return { day, tables: tables.length, rows, parts: parts.length };
}

async function runNightly(env) {
  const expired = await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
  console.log(`Nightly: removed ${expired.meta?.changes ?? 0} expired session(s).`);
  if (!env.BACKUP_DB) {
    console.log("Nightly: no BACKUP_DB binding, backup skipped.");
    return;
  }
  const backup = await backupDatabase(env);
  console.log(`Nightly: backed up ${backup.rows} row(s) from ${backup.tables} table(s) as ${backup.day} (${backup.parts} part(s)).`);
}

app.onError((error, c) => {
  console.error("Unhandled request error:", error);
  return c.json({ error: "Something went wrong. Try again." }, 500);
});

export default {
  fetch: app.fetch,
  scheduled(controller, env, ctx) {
    ctx.waitUntil(runNightly(env));
  }
};
