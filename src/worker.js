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
      SELECT u.id, u.name, u.email, u.phone, u.phone_verified, u.totp_enabled, u.role, u.created_at
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > datetime('now')
    `)
    .bind(await sha256Hex(token))
    .first();
  if (!user) return null;
  if (c.env.PRODUCTION === "1" && user.email === DEMO_EMAIL) return null;
  return user;
}

const requireAuth = async (c, next) => {
  const user = await getSession(c);
  if (!user) return c.json({ error: "Please sign in." }, 401);
  c.set("user", user);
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

/* ---------- authentication routes ---------- */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USER_SELECT = "id, name, email, phone, phone_verified, role, created_at, totp_enabled";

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

  const existing = await c.env.DB
    .prepare("SELECT id, totp_enabled FROM users WHERE email = ?")
    .bind(email)
    .first();
  if (existing && existing.totp_enabled) {
    return c.json({ error: "An account with this email already exists." }, 409);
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
  try {
    if (existing) {
      // Restart an enrollment that was never confirmed.
      await c.env.DB.prepare(`
        UPDATE users
        SET name = ?, phone = ?, password_hash = ?, totp_secret = ?, totp_last_step = 0
        WHERE id = ?
      `).bind(name, phone, passwordHash, secret, existing.id).run();
    } else {
      await c.env.DB.batch([
        c.env.DB.prepare(`
          INSERT INTO users (name, email, phone, password_hash, role, totp_secret)
          VALUES (?, ?, ?, ?, 'cashier', ?)
        `).bind(name, email, phone, passwordHash, secret),
        c.env.DB.prepare("INSERT INTO gcash_wallets (user_id) SELECT id FROM users WHERE email = ?")
          .bind(email)
      ]);
    }
  } catch (error) {
    if (/UNIQUE constraint failed/i.test(error.message || "")) {
      return c.json({ error: "An account with this email or phone already exists." }, 409);
    }
    throw error;
  }

  const enrollment = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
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
  await c.env.DB
    .prepare("UPDATE users SET totp_enabled = 1, totp_last_step = ? WHERE id = ?")
    .bind(matchedStep, user.id)
    .run();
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
  const secret = generateTotpSecret();
  await c.env.DB
    .prepare("UPDATE users SET totp_secret = ?, totp_last_step = 0, totp_enabled = 0 WHERE id = ?")
    .bind(secret, user.id)
    .run();
  const recoveryCodes = await replaceRecoveryCodes(c.env, user.id);
  return c.json({ secret, otpauthUri: otpauthUri(user.email, secret), recoveryCodes });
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

/* ---------- GCash wallet ---------- */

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

function publicWallet(row) {
  if (!row) return null;
  return {
    displayName: row.display_name,
    mobile: row.mobile,
    balanceCents: row.balance_cents,
    balanceSyncedAt: row.balance_synced_at,
    hasQr: Boolean(row.qr_data),
    feeRules: feeRulesFromRow(row)
  };
}

function loadWallet(db, userId) {
  return db.prepare("SELECT * FROM gcash_wallets WHERE user_id = ?").bind(userId).first();
}

app.get("/api/wallet", requireAuth, async c => {
  const wallet = await loadWallet(c.env.DB, c.get("user").id);
  return c.json({ wallet: publicWallet(wallet) });
});

app.get("/api/wallet/qr", requireAuth, async c => {
  const wallet = await loadWallet(c.env.DB, c.get("user").id);
  if (!wallet || !wallet.qr_data) return c.json({ error: "No GCash QR saved yet." }, 404);
  return c.json({ qr: wallet.qr_data });
});

app.post("/api/wallet", requireAuth, async c => {
  const body = await readBody(c);
  const displayName = String(body.displayName || "").trim();
  const mobile = String(body.mobile || "").trim();
  const qr = body.qr === undefined || body.qr === null ? null : String(body.qr);
  if (!displayName || displayName.length > 60) {
    return c.json({ error: "Enter the name on your GCash account." }, 400);
  }
  if (mobile.length > 30) {
    return c.json({ error: "Enter a valid GCash number." }, 400);
  }
  if (qr && (!QR_IMAGE_PATTERN.test(qr) || qr.length > MAX_QR_IMAGE_LENGTH)) {
    return c.json({ error: "Upload a PNG, JPEG or WebP image of your GCash QR." }, 400);
  }
  const userId = c.get("user").id;
  const current = await loadWallet(c.env.DB, userId);
  await c.env.DB.prepare(`
    INSERT INTO gcash_wallets (user_id, display_name, mobile, qr_data, balance_cents, created_at, updated_at)
    VALUES (?, ?, ?, ?, 0, datetime('now'), datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      display_name = excluded.display_name,
      mobile = excluded.mobile,
      qr_data = excluded.qr_data,
      updated_at = datetime('now')
  `).bind(userId, displayName, mobile, qr || current?.qr_data || "").run();
  const wallet = await loadWallet(c.env.DB, userId);
  return c.json({ wallet: publicWallet(wallet) });
});

app.post("/api/fees", requireAuth, async c => {
  const body = await readBody(c);
  const parsed = normalizeFeeRules(body);
  if (parsed.error) return c.json({ error: parsed.error }, 400);
  const userId = c.get("user").id;
  await c.env.DB.prepare(`
    INSERT INTO gcash_wallets (user_id, fee_rules, created_at, updated_at)
    VALUES (?, ?, datetime('now'), datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      fee_rules = excluded.fee_rules,
      updated_at = datetime('now')
  `).bind(userId, JSON.stringify(parsed.rules)).run();
  return c.json({ feeRules: parsed.rules });
});

app.post("/api/wallet/balance", requireAuth, async c => {
  const body = await readBody(c);
  const balanceCents = cents(body.balance);
  if (!Number.isSafeInteger(balanceCents) || balanceCents < 0 || balanceCents > MAX_WALLET_BALANCE_CENTS) {
    return c.json({ error: "Enter the balance shown in your GCash app." }, 400);
  }
  const userId = c.get("user").id;
  await c.env.DB.prepare(`
    INSERT INTO gcash_wallets (user_id, balance_cents, balance_synced_at, created_at, updated_at)
    VALUES (?, ?, datetime('now'), datetime('now'), datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET
      balance_cents = excluded.balance_cents,
      balance_synced_at = excluded.balance_synced_at,
      updated_at = datetime('now')
  `).bind(userId, balanceCents).run();
  const wallet = await loadWallet(c.env.DB, userId);
  return c.json({ wallet: publicWallet(wallet) });
});

/* ---------- dashboard and ledger ---------- */

app.get("/api/dashboard", requireAuth, async c => {
  const userId = c.get("user").id;
  const wallet = await loadWallet(c.env.DB, userId);
  const totals = await c.env.DB.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN type = 'in' THEN amount_cents ELSE 0 END), 0) AS cash_in_cents,
      COALESCE(SUM(CASE WHEN type = 'out' THEN amount_cents ELSE 0 END), 0) AS cash_out_cents,
      COALESCE(SUM(fee_cents), 0) AS fees_cents,
      COUNT(*) AS transaction_count
    FROM transactions WHERE user_id = ?
  `).bind(userId).first();
  const { results: recentTransactions } = await c.env.DB.prepare(`
    SELECT reference, type, rail, customer_name, amount_cents, fee_cents, created_at
    FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 3
  `).bind(userId).all();
  return c.json({
    wallet: publicWallet(wallet),
    totals,
    recentTransactions: recentTransactions || []
  });
});

app.get("/api/transactions", requireAuth, async c => {
  const type = c.req.query("type");
  const query = String(c.req.query("q") || "").toLowerCase();
  const from = String(c.req.query("from") || c.req.query("date") || "");
  const to = String(c.req.query("to") || c.req.query("date") || "");
  const params = [c.get("user").id];
  const conditions = ["user_id = ?"];
  if (type === "in" || type === "out") {
    conditions.push("type = ?");
    params.push(type);
  }
  if (query) {
    conditions.push("(LOWER(reference) LIKE ? OR LOWER(customer_name) LIKE ? OR LOWER(mobile) LIKE ?)");
    params.push(`%${query}%`, `%${query}%`, `%${query}%`);
  }
  if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
    return c.json({ error: "Dates must use YYYY-MM-DD format." }, 400);
  }
  if (from && to && from > to) {
    return c.json({ error: "From date must be on or before To date." }, 400);
  }
  if (from) { conditions.push("date(created_at) >= ?"); params.push(from); }
  if (to) { conditions.push("date(created_at) <= ?"); params.push(to); }
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM transactions WHERE ${conditions.join(" AND ")} ORDER BY id DESC LIMIT 250`
  ).bind(...params).all();
  return c.json(results || []);
});

app.post("/api/transactions", requireAuth, async c => {
  const body = await readBody(c);
  const { type, customerName, mobile, amount, fee } = body;
  if (typeof type !== "string" || typeof customerName !== "string" || typeof mobile !== "string" ||
      customerName.trim().length === 0 || customerName.length > 80 ||
      mobile.trim().length === 0 || mobile.length > 30) {
    return c.json({ error: "Invalid transaction details." }, 400);
  }
  const amountCents = cents(amount);
  const feeCents = cents(fee);
  if (!["in", "out"].includes(type) ||
      !Number.isSafeInteger(amountCents) || amountCents <= 0 ||
      !Number.isSafeInteger(feeCents) || feeCents < 0) {
    return c.json({ error: "Invalid transaction details." }, 400);
  }

  const userId = c.get("user").id;
  const wallet = await loadWallet(c.env.DB, userId);
  if (!wallet) return c.json({ error: "Save your GCash wallet details first." }, 400);
  if (!wallet.display_name || !wallet.mobile) {
    return c.json({ error: "Complete your GCash wallet setup first." }, 400);
  }
  if (type === "in" && amountCents > wallet.balance_cents) {
    return c.json({ error: "That is more than your recorded GCash balance. Sync your balance first." }, 400);
  }

  const reference = `${type === "in" ? "INP" : "OUT"}-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomInt(100000000, 999999999)}`;
  const nextBalance = type === "in" ? wallet.balance_cents - amountCents : wallet.balance_cents + amountCents;
  if (!Number.isSafeInteger(nextBalance) || nextBalance > MAX_WALLET_BALANCE_CENTS) {
    return c.json({ error: "That amount exceeds the supported GCash wallet balance." }, 400);
  }
  const results = await c.env.DB.batch([
    c.env.DB.prepare(`
      UPDATE gcash_wallets
      SET balance_cents = ?, updated_at = datetime('now')
      WHERE user_id = ? AND balance_cents = ?
        AND (? = 'out' OR balance_cents >= ?)
        AND (? = 'in' OR balance_cents <= ?)
    `).bind(
      nextBalance,
      userId,
      wallet.balance_cents,
      type,
      amountCents,
      type,
      MAX_WALLET_BALANCE_CENTS - amountCents
    ),
    c.env.DB.prepare(`
      INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
      SELECT ?, ?, 'GCash', ?, ?, ?, ?, 'recorded', ?
      WHERE changes() = 1
    `).bind(reference, type, customerName, mobile, amountCents, feeCents, userId)
  ]);
  if (!results[0]?.meta?.changes) {
    return c.json({ error: "The GCash balance changed or is insufficient. Sync your balance and try again." }, 409);
  }

  return c.json({ reference, type, amountCents, feeCents, balanceCents: nextBalance }, 201);
});

/* ---------- CSV export ---------- */

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

app.get("/api/export", requireAuth, async c => {
  const conditions = ["user_id = ?"];
  const params = [c.get("user").id];
  const from = String(c.req.query("from") || c.req.query("date") || "");
  const to = String(c.req.query("to") || c.req.query("date") || "");
  if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
    return c.json({ error: "Dates must use YYYY-MM-DD format." }, 400);
  }
  if (from && to && from > to) return c.json({ error: "From date must be on or before To date." }, 400);
  if (from) { conditions.push("date(created_at) >= ?"); params.push(from); }
  if (to) { conditions.push("date(created_at) <= ?"); params.push(to); }
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM transactions WHERE ${conditions.join(" AND ")} ORDER BY id DESC`
  ).bind(...params).all();
  const wallet = await loadWallet(c.env.DB, c.get("user").id);
  const feeRules = feeRulesFromRow(wallet);
  const csv = [
    "Reference,Type,Rail,Customer,Mobile,Amount PHP,Fee PHP,Tier,Tier Fee PHP,Fee Matches Tier,Status,Created",
    ...(results || []).map(row => {
      const amount = row.amount_cents / 100;
      const chargedFee = row.fee_cents / 100;
      const tierFee = computeFeeForRules(feeRules, amount);
      return [
        row.reference, row.type, row.rail, row.customer_name, row.mobile,
        amount.toFixed(2), chargedFee.toFixed(2),
        feeTierRangeLabel(matchingFeeTier(feeRules, amount)),
        tierFee.toFixed(2), Math.abs(tierFee - chargedFee) < 0.005 ? "Yes" : "No",
        row.status, row.created_at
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

app.onError((error, c) => {
  console.error("Unhandled request error:", error);
  return c.json({ error: "Something went wrong. Try again." }, 500);
});

export default app;
