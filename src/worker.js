import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";

const app = new Hono();

const SESSION_COOKIE = "ledgerly_session";
const SESSION_TTL_SECONDS = 24 * 60 * 60;
const DEMO_EMAIL = "cashier@ledgerly.local";
// Cloudflare's WebCrypto rejects PBKDF2 iteration counts above 100,000.
const PBKDF2_ITERATIONS = 100000;
const RAILS = [
  ["GCash", 10000000],
  ["Maya", 10000000],
  ["GrabPay", 5000000],
  ["ShopeePay", 1500000],
  ["GoTyme", 5000000],
  ["MariBank", 5000000]
];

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
  "script-src 'self'",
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
        ...RAILS.map(([rail, limit]) => c.env.DB.prepare(`
          INSERT INTO user_rail_balances (user_id, name, balance_cents, limit_cents)
          SELECT id, ?, 0, ? FROM users WHERE email = ?
        `).bind(rail, limit, email))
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

/* ---------- bank accounts ---------- */

app.get("/api/bank-accounts", requireAuth, async c => {
  const { results } = await c.env.DB.prepare(`
    SELECT id, bank_name, account_name, account_number, account_type, status, is_default, created_at
    FROM bank_accounts
    WHERE user_id = ?
    ORDER BY is_default DESC, id DESC
  `).bind(c.get("user").id).all();
  return c.json((results || []).map(row => ({
    ...row,
    account_number_masked: row.account_number.length > 4
      ? `*${row.account_number.slice(-4)}`
      : `*${row.account_number}`
  })));
});

app.post("/api/bank-accounts", requireAuth, async c => {
  const body = await readBody(c);
  const bankName = String(body.bankName || "").trim();
  const accountName = String(body.accountName || "").trim();
  const accountNumber = String(body.accountNumber || "").replace(/\D/g, "");
  const accountType = String(body.accountType || "Checking").trim();
  if (!bankName || !accountName || accountNumber.length < 6) {
    return c.json({ error: "Enter a valid bank, account name, and account number." }, 400);
  }
  const userId = c.get("user").id;
  const duplicate = await c.env.DB.prepare(
    "SELECT id FROM bank_accounts WHERE user_id = ? AND bank_name = ? AND account_number = ?"
  ).bind(userId, bankName, accountNumber).first();
  if (duplicate) return c.json({ error: "This bank account is already bound." }, 409);

  const count = await c.env.DB.prepare("SELECT COUNT(*) AS count FROM bank_accounts WHERE user_id = ?")
    .bind(userId).first();
  const result = await c.env.DB.prepare(`
    INSERT INTO bank_accounts (user_id, bank_name, account_name, account_number, account_type, status, is_default)
    VALUES (?, ?, ?, ?, ?, 'pending', ?)
  `).bind(userId, bankName, accountName, accountNumber, accountType, count.count === 0 ? 1 : 0).run();
  return c.json({
    id: result.meta.last_row_id,
    bankName,
    accountName,
    accountNumberMasked: `*${accountNumber.slice(-4)}`,
    accountType,
    status: "pending"
  }, 201);
});

app.post("/api/bank-accounts/:id/default", requireAuth, async c => {
  const id = Number(c.req.param("id"));
  const userId = c.get("user").id;
  const account = await c.env.DB.prepare("SELECT id FROM bank_accounts WHERE id = ? AND user_id = ?")
    .bind(id, userId).first();
  if (!account) return c.json({ error: "Bank account not found." }, 404);
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE bank_accounts SET is_default = 0 WHERE user_id = ?").bind(userId),
    c.env.DB.prepare("UPDATE bank_accounts SET is_default = 1 WHERE id = ?").bind(id)
  ]);
  return c.json({ ok: true });
});

app.post("/api/bank-accounts/:id/remove", requireAuth, async c => {
  const id = Number(c.req.param("id"));
  const userId = c.get("user").id;
  const account = await c.env.DB.prepare("SELECT id FROM bank_accounts WHERE id = ? AND user_id = ?")
    .bind(id, userId).first();
  if (!account) return c.json({ error: "Bank account not found." }, 404);
  await c.env.DB.prepare("DELETE FROM bank_accounts WHERE id = ? AND user_id = ?").bind(id, userId).run();
  const remaining = await c.env.DB.prepare("SELECT id FROM bank_accounts WHERE user_id = ? ORDER BY id DESC")
    .bind(userId).first();
  if (remaining) {
    await c.env.DB.prepare("UPDATE bank_accounts SET is_default = 1 WHERE id = ?").bind(remaining.id).run();
  }
  return c.json({ ok: true });
});

/* ---------- dashboard and ledger ---------- */

app.get("/api/dashboard", requireAuth, async c => {
  const userId = c.get("user").id;
  const { results: rails } = await c.env.DB.prepare(`
    SELECT name, balance_cents, limit_cents FROM user_rail_balances
    WHERE user_id = ?
    ORDER BY CASE name WHEN 'GCash' THEN 1 WHEN 'Maya' THEN 2 WHEN 'GrabPay' THEN 3 ELSE 4 END
  `).bind(userId).all();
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
  return c.json({ rails: rails || [], totals, recentTransactions: recentTransactions || [] });
});

app.get("/api/transactions", requireAuth, async c => {
  const type = c.req.query("type");
  const query = String(c.req.query("q") || "").toLowerCase();
  const rail = String(c.req.query("rail") || "");
  const from = String(c.req.query("from") || c.req.query("date") || "");
  const to = String(c.req.query("to") || c.req.query("date") || "");
  const params = [c.get("user").id];
  const conditions = ["user_id = ?"];
  if (type === "in" || type === "out") {
    conditions.push("type = ?");
    params.push(type);
  }
  if (query) {
    conditions.push("(LOWER(reference) LIKE ? OR LOWER(customer_name) LIKE ? OR LOWER(mobile) LIKE ? OR LOWER(rail) LIKE ?)");
    params.push(`%${query}%`, `%${query}%`, `%${query}%`, `%${query}%`);
  }
  if (rail && rail !== "all") {
    conditions.push("rail = ?");
    params.push(rail);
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
  const { type, rail, customerName, mobile, amount, fee } = body;
  if (typeof type !== "string" || typeof rail !== "string" || typeof customerName !== "string" || typeof mobile !== "string" ||
      rail.trim().length === 0 || rail.length > 40 ||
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
  const railRow = await c.env.DB
    .prepare("SELECT balance_cents FROM user_rail_balances WHERE user_id = ? AND name = ?")
    .bind(userId, rail).first();
  if (!railRow) return c.json({ error: "Select a supported payment rail." }, 400);
  if (type === "out" && amountCents > railRow.balance_cents) {
    return c.json({ error: "Insufficient e-wallet float." }, 400);
  }

  const reference = `${type === "in" ? "INP" : "OUT"}-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomInt(100000000, 999999999)}`;
  const nextBalance = type === "in" ? railRow.balance_cents + amountCents : railRow.balance_cents - amountCents;
  await c.env.DB.batch([
    c.env.DB.prepare(`
      INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'success', ?)
    `).bind(reference, type, rail, customerName, mobile, amountCents, feeCents, userId),
    c.env.DB.prepare("UPDATE user_rail_balances SET balance_cents = ? WHERE user_id = ? AND name = ?")
      .bind(nextBalance, userId, rail)
  ]);

  return c.json({ reference, type, rail, amountCents, feeCents }, 201);
});

app.post("/api/topup", requireAuth, async c => {
  const body = await readBody(c);
  const rail = String(body.rail || "");
  const amountCents = cents(body.amount);
  if (!rail || !Number.isSafeInteger(amountCents) || amountCents <= 0) {
    return c.json({ error: "Invalid top-up details." }, 400);
  }
  const userId = c.get("user").id;
  const row = await c.env.DB
    .prepare("SELECT balance_cents, limit_cents FROM user_rail_balances WHERE user_id = ? AND name = ?")
    .bind(userId, rail).first();
  if (!row) return c.json({ error: "Rail not found." }, 404);
  if (row.balance_cents + amountCents > row.limit_cents) {
    return c.json({ error: "Top-up exceeds rail limit." }, 400);
  }
  await c.env.DB.prepare("UPDATE user_rail_balances SET balance_cents = ? WHERE user_id = ? AND name = ?")
    .bind(row.balance_cents + amountCents, userId, rail).run();
  return c.json({ rail, balanceCents: row.balance_cents + amountCents });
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
  const rail = String(c.req.query("rail") || "");
  if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
    return c.json({ error: "Dates must use YYYY-MM-DD format." }, 400);
  }
  if (from && to && from > to) return c.json({ error: "From date must be on or before To date." }, 400);
  if (from) { conditions.push("date(created_at) >= ?"); params.push(from); }
  if (to) { conditions.push("date(created_at) <= ?"); params.push(to); }
  if (rail && rail !== "all") {
    conditions.push("rail = ?");
    params.push(rail);
  }
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM transactions WHERE ${conditions.join(" AND ")} ORDER BY id DESC`
  ).bind(...params).all();
  const csv = [
    "Reference,Type,Rail,Customer,Mobile,Amount PHP,Fee PHP,Status,Created",
    ...(results || []).map(row => [
      row.reference, row.type, row.rail, row.customer_name, row.mobile,
      (row.amount_cents / 100).toFixed(2), (row.fee_cents / 100).toFixed(2), row.status, row.created_at
    ].map(csvCell).join(","))
  ].join("\n");
  return c.body(csv, 200, {
    "Content-Type": "text/csv",
    "Content-Disposition": 'attachment; filename="ledgerly-transactions.csv"'
  });
});

app.all("/api/*", c => c.json({ error: "API endpoint not found." }, 404));

/* ---------- static app shell ---------- */

app.all("*", async c => {
  const assetResponse = await c.env.ASSETS.fetch(c.req.raw);
  const response = new Response(assetResponse.body, assetResponse);
  const pathname = new URL(c.req.url).pathname;
  if (pathname.endsWith(".webmanifest")) response.headers.set("Content-Type", "application/manifest+json");
  if (pathname.endsWith(".html")) response.headers.set("Cache-Control", "no-store");
  if (pathname.endsWith("/service-worker.js")) response.headers.set("Cache-Control", "no-cache");
  return response;
});

app.onError((error, c) => {
  console.error("Unhandled request error:", error);
  return c.json({ error: "Something went wrong. Try again." }, 500);
});

export default app;
