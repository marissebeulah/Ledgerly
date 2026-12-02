const path = require("path");
const crypto = require("crypto");
const express = require("express");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");

const app = express();
const port = Number(process.env.PORT || 4173);
const db = new Database(process.env.LEDGERLY_DB_PATH || path.join(__dirname, "ledgerly.db"));

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL DEFAULT '',
    phone_verified INTEGER NOT NULL DEFAULT 0,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'cashier',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS rail_balances (
    name TEXT PRIMARY KEY,
    balance_cents INTEGER NOT NULL DEFAULT 0,
    limit_cents INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL CHECK(type IN ('in', 'out')),
    rail TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    mobile TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    fee_cents INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'success',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    user_id INTEGER,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS bank_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    bank_name TEXT NOT NULL,
    account_name TEXT NOT NULL,
    account_number TEXT NOT NULL,
    account_type TEXT NOT NULL DEFAULT 'Checking',
    status TEXT NOT NULL DEFAULT 'pending',
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS pending_registrations (
    email TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_rail_balances (
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    balance_cents INTEGER NOT NULL DEFAULT 0,
    limit_cents INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, name),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

const userColumns = new Set(db.prepare("PRAGMA table_info(users)").all().map(column => column.name));
if (!userColumns.has("phone")) db.exec("ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT ''");
if (!userColumns.has("phone_verified")) db.exec("ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique ON users(phone) WHERE phone != ''");

function cents(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : NaN;
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const demoEmail = "cashier@ledgerly.local";
const existingDemo = db.prepare("SELECT id FROM users WHERE email = ?").get(demoEmail);
if (!existingDemo && process.env.NODE_ENV !== "production") {
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)")
    .run("Maria Santos", demoEmail, bcrypt.hashSync("Ledgerly123!", 10), "cashier");
}

const demoUserForBanks = db.prepare("SELECT id FROM users WHERE email = ?").get(demoEmail);
if (demoUserForBanks) {
  db.prepare("UPDATE transactions SET user_id = ? WHERE user_id IS NULL").run(demoUserForBanks.id);
}
const bpiSeedCount = demoUserForBanks ? db.prepare(
  "SELECT COUNT(*) AS count FROM bank_accounts WHERE user_id = ? AND bank_name = 'BPI'"
).get(demoUserForBanks.id).count : 0;
if (demoUserForBanks && bpiSeedCount === 0) {
  db.prepare(`
    INSERT INTO bank_accounts
      (user_id, bank_name, account_name, account_number, account_type, status, is_default)
    VALUES (?, 'BPI', 'Ledgerly Merchant', '9941', 'Merchant Checking', 'verified', 1)
  `).run(demoUserForBanks.id);
}

const railSeed = [
  ["GCash", 6420000, 10000000],
  ["Maya", 4815000, 10000000],
  ["GrabPay", 1950000, 5000000],
  ["ShopeePay", 1100000, 1500000],
  ["GoTyme", 3250000, 5000000],
  ["MariBank", 2780000, 5000000]
];
for (const [name, balance, limit] of railSeed) {
  db.prepare("INSERT OR IGNORE INTO rail_balances (name, balance_cents, limit_cents) VALUES (?, ?, ?)").run(name, balance, limit);
}
if (demoUserForBanks) {
  db.prepare(`
    INSERT OR IGNORE INTO user_rail_balances (user_id, name, balance_cents, limit_cents)
    SELECT ?, name, balance_cents, limit_cents FROM rail_balances
  `).run(demoUserForBanks.id);
}

function createUserRails(userId) {
  const insertRail = db.prepare(`
    INSERT INTO user_rail_balances (user_id, name, balance_cents, limit_cents)
    VALUES (?, ?, 0, ?)
  `);
  for (const [name, , limit] of railSeed) insertRail.run(userId, name, limit);
}

const txnCount = db.prepare("SELECT COUNT(*) AS count FROM transactions").get().count;
if (txnCount === 0 && demoUserForBanks && process.env.NODE_ENV !== "production") {
  const seedTransactions = [
    ["in", "GCash", "Juan D.", "0917-***-4829", 500000, 1000],
    ["out", "Maya", "Angelica R.", "0928-***-1102", 250000, 1000],
    ["in", "GrabPay", "Maria S.", "0905-***-1920", 120000, 500],
    ["out", "GCash", "Roberto C.", "0919-***-7772", 120000, 1000],
    ["in", "ShopeePay", "Carla M.", "0966-***-4182", 30000, 500]
  ];
  const insert = db.prepare(`
    INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'success', NULL)
  `);
  for (let i = 0; i < seedTransactions.length; i++) {
    const [type, rail, name, mobile, amount, fee] = seedTransactions[i];
    const prefix = type === "in" ? "INP" : "OUT";
    insert.run(`${prefix}-20251202-${8823190 + i}`, type, rail, name, mobile, amount, fee);
  }
  db.prepare("UPDATE transactions SET user_id = ?").run(demoUserForBanks.id);
}

app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));
app.use((req, res, next) => {
  if (process.env.NODE_ENV === "production" && !req.secure) {
    return res.status(400).send("HTTPS is required for Ledgerly.");
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), geolocation=(), microphone=()");
  if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
  if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=31536000");
  next();
});
app.use(express.static(__dirname, {
  extensions: ["html"],
  setHeaders(res, filePath) {
    if (filePath.endsWith(".html")) res.setHeader("Cache-Control", "no-store");
    if (filePath.endsWith("service-worker.js")) res.setHeader("Cache-Control", "no-cache");
    if (filePath.endsWith(".webmanifest")) res.setHeader("Content-Type", "application/manifest+json");
  }
}));

const rateLimits = new Map();
const sessionLifetimeSeconds = 24 * 60 * 60;

function cookieValue(req, name) {
  const prefix = `${name}=`;
  const part = req.headers.cookie?.split(";").map(value => value.trim()).find(value => value.startsWith(prefix));
  return part ? part.slice(prefix.length) : "";
}

function tokenHash(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function setSessionCookie(req, res, token) {
  const secure = req.secure ? "; Secure" : "";
  res.setHeader("Set-Cookie", `ledgerly_session=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${token ? sessionLifetimeSeconds : 0}${secure}`);
}

function createSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+24 hours'))")
    .run(tokenHash(token), userId);
  setSessionCookie(req, res, token);
}

function getSession(req) {
  const token = cookieValue(req, "ledgerly_session");
  if (!token) return null;
  db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
  const hashed = tokenHash(token);
  let user = db.prepare(`
    SELECT u.id, u.name, u.email, u.phone, u.phone_verified, u.role, u.created_at
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > datetime('now')
  `).get(hashed);
  if (user) return process.env.NODE_ENV === "production" && user.email === demoEmail ? null : user;

  const legacySession = db.prepare("SELECT user_id FROM sessions WHERE token = ? AND expires_at > datetime('now')").get(token);
  if (!legacySession) return null;
  db.prepare("UPDATE sessions SET token = ? WHERE token = ?").run(hashed, token);
  user = db.prepare(`
    SELECT u.id, u.name, u.email, u.phone, u.phone_verified, u.role, u.created_at
    FROM users u WHERE u.id = ?
  `).get(legacySession.user_id);
  return process.env.NODE_ENV === "production" && user?.email === demoEmail ? null : user;
}

function publicUser(user) {
  const phone = user.phone || "";
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phoneMasked: phone ? `${phone.slice(0, 4)}••••${phone.slice(-4)}` : "",
    phoneVerified: Boolean(user.phone_verified),
    role: user.role,
    createdAt: user.created_at
  };
}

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

function normalizePhone(value) {
  const compact = String(value || "").trim().replace(/[\s()-]/g, "");
  if (/^09\d{9}$/.test(compact)) return `+63${compact.slice(1)}`;
  if (/^639\d{9}$/.test(compact)) return `+${compact}`;
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : "";
}

function passwordError(password) {
  if (password.length < 12) return "Use a password with at least 12 characters.";
  if (Buffer.byteLength(password, "utf8") > 72) return "Password must be 72 bytes or fewer.";
  return "";
}

function twilioConfiguration() {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_VERIFY_SERVICE_SID) return null;
  return { accountSid: TWILIO_ACCOUNT_SID, authToken: TWILIO_AUTH_TOKEN, serviceSid: TWILIO_VERIFY_SERVICE_SID };
}

async function requestSmsVerification(phone, code) {
  const config = twilioConfiguration();
  if (!config) throw new Error("SMS verification is not configured.");
  const response = await fetch(
    `https://verify.twilio.com/v2/Services/${encodeURIComponent(config.serviceSid)}/VerificationCheck`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({ To: phone, Code: code }),
      signal: AbortSignal.timeout(10000)
    }
  );
  if (!response.ok) throw new Error("SMS verification provider rejected the request.");
  return response.json();
}

async function sendSmsVerification(phone) {
  const config = twilioConfiguration();
  if (!config) throw new Error("SMS verification is not configured.");
  const response = await fetch(
    `https://verify.twilio.com/v2/Services/${encodeURIComponent(config.serviceSid)}/Verifications`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({ To: phone, Channel: "sms" }),
      signal: AbortSignal.timeout(10000)
    }
  );
  if (!response.ok) throw new Error("SMS verification provider rejected the request.");
}

function requireAuth(req, res, next) {
  const user = getSession(req);
  if (!user) return res.status(401).json({ error: "Please sign in." });
  req.user = user;
  next();
}

app.post("/api/auth/login", async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const ipRateKey = `login-ip:${req.ip}`;
  const rateKey = `login:${req.ip}:${email}`;
  if (!allowRequest(ipRateKey, 30, 15 * 60 * 1000) || !allowRequest(rateKey, 8, 15 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many sign-in attempts. Try again in 15 minutes." });
  }
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || (process.env.NODE_ENV === "production" && user.email === demoEmail) || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password." });
  }
  rateLimits.delete(rateKey);
  if (user.phone_verified && user.phone) {
    if (!twilioConfiguration()) return res.status(503).json({ error: "SMS sign-in verification is not configured on this server yet." });
    try {
      await sendSmsVerification(user.phone);
    } catch (error) {
      console.error("SMS sign-in code send failed:", error.message);
      return res.status(502).json({ error: "Could not send a sign-in verification SMS. Try again." });
    }
    return res.json({
      verificationRequired: true,
      email: user.email,
      phoneMasked: `${user.phone.slice(0, 4)}••••${user.phone.slice(-4)}`
    });
  }
  createSession(req, res, user.id);
  res.json(publicUser(user));
});

app.post("/api/auth/login/verify", async (req, res) => {
  if (!allowRequest(`login-verify:${req.ip}`, 10, 15 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many verification attempts. Try again later." });
  }
  const email = String(req.body.email || "").trim().toLowerCase();
  const code = String(req.body.code || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: "Enter the email and six-digit SMS code." });
  }
  const user = db.prepare("SELECT id, name, email, phone, phone_verified, role, created_at FROM users WHERE email = ?")
    .get(email);
  if (!user || !user.phone_verified || !user.phone) {
    return res.status(401).json({ error: "The sign-in verification could not be completed." });
  }
  let verification;
  try {
    verification = await requestSmsVerification(user.phone, code);
  } catch (error) {
    console.error("SMS sign-in verification failed:", error.message);
    return res.status(502).json({ error: "Could not verify this sign-in. Try again." });
  }
  if (verification.status !== "approved") return res.status(401).json({ error: "That verification code is incorrect or expired." });
  createSession(req, res, user.id);
  res.json(publicUser(user));
});

app.post("/api/auth/logout", requireAuth, (req, res) => {
  const token = cookieValue(req, "ledgerly_session");
  if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(tokenHash(token));
  setSessionCookie(req, res, "");
  res.json({ ok: true });
});

app.post("/api/auth/register", async (req, res) => {
  const ipKey = `register:${req.ip}`;
  if (!allowRequest(ipKey, 5, 15 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many account requests. Try again later." });
  }
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const phone = normalizePhone(req.body.phone);
  const password = String(req.body.password || "");
  if (name.length < 2 || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !phone) {
    return res.status(400).json({ error: "Enter a valid name, email, and phone number." });
  }
  const weakPassword = passwordError(password);
  if (weakPassword) return res.status(400).json({ error: weakPassword });
  if (!twilioConfiguration()) return res.status(503).json({ error: "SMS verification is not configured on this server yet." });
  if (db.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
    return res.status(409).json({ error: "An account with this email already exists." });
  }
  if (db.prepare("SELECT id FROM users WHERE phone = ?").get(phone)) {
    return res.status(409).json({ error: "An account with this phone number already exists." });
  }

  try {
    await sendSmsVerification(phone);
  } catch (error) {
    console.error("SMS registration code send failed:", error.message);
    const status = error.message === "SMS verification is not configured." ? 503 : 502;
    return res.status(status).json({ error: status === 503 ? error.message : "Could not send a verification SMS. Check the phone number and try again." });
  }
  const passwordHash = await bcrypt.hash(password, 12);
  db.prepare(`
    INSERT INTO pending_registrations (email, name, phone, password_hash, expires_at)
    VALUES (?, ?, ?, ?, datetime('now', '+15 minutes'))
    ON CONFLICT(email) DO UPDATE SET
      name = excluded.name, phone = excluded.phone,
      password_hash = excluded.password_hash, expires_at = excluded.expires_at
  `).run(email, name, phone, passwordHash);
  res.json({ verificationRequired: true, phoneMasked: `${phone.slice(0, 4)}••••${phone.slice(-4)}` });
});

app.post("/api/auth/verify-phone", async (req, res) => {
  if (!allowRequest(`verify:${req.ip}`, 10, 15 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many verification attempts. Try again later." });
  }
  const email = String(req.body.email || "").trim().toLowerCase();
  const code = String(req.body.code || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: "Enter the email and six-digit SMS code." });
  }
  const pending = db.prepare(`
    SELECT email, name, phone, password_hash FROM pending_registrations
    WHERE email = ? AND expires_at > datetime('now')
  `).get(email);
  if (!pending) return res.status(400).json({ error: "Registration expired. Start again to request a new code." });

  let verification;
  try {
    verification = await requestSmsVerification(pending.phone, code);
  } catch (error) {
    console.error("SMS phone verification failed:", error.message);
    return res.status(502).json({ error: "Could not verify this phone number. Try again." });
  }
  if (verification.status !== "approved") return res.status(400).json({ error: "That verification code is incorrect or expired." });

  let userId;
  try {
    userId = db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO users (name, email, phone, phone_verified, password_hash, role)
        VALUES (?, ?, ?, 1, ?, 'cashier')
      `).run(pending.name, pending.email, pending.phone, pending.password_hash);
      createUserRails(result.lastInsertRowid);
      db.prepare("DELETE FROM pending_registrations WHERE email = ?").run(email);
      return result.lastInsertRowid;
    })();
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return res.status(409).json({ error: "An account with this email or phone already exists." });
    }
    throw error;
  }
  const user = db.prepare("SELECT id, name, email, phone, phone_verified, role, created_at FROM users WHERE id = ?").get(userId);
  createSession(req, res, userId);
  res.status(201).json(publicUser(user));
});

app.get("/api/me", requireAuth, (req, res) => {
  res.json(publicUser(req.user));
});

app.post("/api/me/profile", requireAuth, (req, res) => {
  const name = String(req.body.name || "").trim();
  if (name.length < 2 || name.length > 80) {
    return res.status(400).json({ error: "Name must be between 2 and 80 characters." });
  }
  db.prepare("UPDATE users SET name = ? WHERE id = ?").run(name, req.user.id);
  const user = db.prepare("SELECT id, name, email, phone, phone_verified, role, created_at FROM users WHERE id = ?").get(req.user.id);
  res.json(publicUser(user));
});

app.post("/api/me/password", requireAuth, async (req, res) => {
  const currentPassword = String(req.body.currentPassword || "");
  const newPassword = String(req.body.newPassword || "");
  const weakPassword = passwordError(newPassword);
  if (weakPassword) return res.status(400).json({ error: weakPassword });
  if (currentPassword === newPassword) return res.status(400).json({ error: "Choose a password different from your current one." });
  const account = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(req.user.id);
  if (!bcrypt.compareSync(currentPassword, account.password_hash)) {
    return res.status(401).json({ error: "Current password is incorrect." });
  }

  const hash = await bcrypt.hash(newPassword, 12);
  const token = crypto.randomBytes(32).toString("hex");
  db.transaction(() => {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, req.user.id);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(req.user.id);
    db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+24 hours'))")
      .run(tokenHash(token), req.user.id);
  })();
  setSessionCookie(req, res, token);
  res.json({ ok: true });
});

app.post("/api/auth/logout-all", requireAuth, (req, res) => {
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(req.user.id);
  setSessionCookie(req, res, "");
  res.json({ ok: true });
});

app.get("/api/bank-accounts", requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT id, bank_name, account_name, account_number, account_type, status, is_default, created_at
    FROM bank_accounts
    WHERE user_id = ?
    ORDER BY is_default DESC, id DESC
  `).all(req.user.id);
  res.json(rows.map(row => ({
    ...row,
    account_number_masked: row.account_number.length > 4
      ? `*${row.account_number.slice(-4)}`
      : `*${row.account_number}`
  })));
});

app.post("/api/bank-accounts", requireAuth, (req, res) => {
  const bankName = String(req.body.bankName || "").trim();
  const accountName = String(req.body.accountName || "").trim();
  const accountNumber = String(req.body.accountNumber || "").replace(/\D/g, "");
  const accountType = String(req.body.accountType || "Checking").trim();
  if (!bankName || !accountName || accountNumber.length < 6) {
    return res.status(400).json({ error: "Enter a valid bank, account name, and account number." });
  }

  const duplicate = db.prepare(
    "SELECT id FROM bank_accounts WHERE user_id = ? AND bank_name = ? AND account_number = ?"
  ).get(req.user.id, bankName, accountNumber);
  if (duplicate) return res.status(409).json({ error: "This bank account is already bound." });

  const count = db.prepare("SELECT COUNT(*) AS count FROM bank_accounts WHERE user_id = ?").get(req.user.id).count;
  const insert = db.prepare(`
    INSERT INTO bank_accounts (user_id, bank_name, account_name, account_number, account_type, status, is_default)
    VALUES (?, ?, ?, ?, ?, 'pending', ?)
  `);
  const result = insert.run(req.user.id, bankName, accountName, accountNumber, accountType, count === 0 ? 1 : 0);
  res.status(201).json({
    id: result.lastInsertRowid,
    bankName,
    accountName,
    accountNumberMasked: `*${accountNumber.slice(-4)}`,
    accountType,
    status: "pending"
  });
});

app.post("/api/bank-accounts/:id/default", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const account = db.prepare("SELECT id FROM bank_accounts WHERE id = ? AND user_id = ?").get(id, req.user.id);
  if (!account) return res.status(404).json({ error: "Bank account not found." });
  db.transaction(() => {
    db.prepare("UPDATE bank_accounts SET is_default = 0 WHERE user_id = ?").run(req.user.id);
    db.prepare("UPDATE bank_accounts SET is_default = 1 WHERE id = ?").run(id);
  })();
  res.json({ ok: true });
});

app.post("/api/bank-accounts/:id/remove", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const account = db.prepare("SELECT id FROM bank_accounts WHERE id = ? AND user_id = ?").get(id, req.user.id);
  if (!account) return res.status(404).json({ error: "Bank account not found." });
  db.prepare("DELETE FROM bank_accounts WHERE id = ? AND user_id = ?").run(id, req.user.id);
  const remaining = db.prepare("SELECT id FROM bank_accounts WHERE user_id = ? ORDER BY id DESC").get(req.user.id);
  if (remaining) db.prepare("UPDATE bank_accounts SET is_default = 1 WHERE id = ?").run(remaining.id);
  res.json({ ok: true });
});

app.get("/api/dashboard", requireAuth, (req, res) => {
  const rails = db.prepare(`
    SELECT name, balance_cents, limit_cents FROM user_rail_balances
    WHERE user_id = ?
    ORDER BY CASE name WHEN 'GCash' THEN 1 WHEN 'Maya' THEN 2 WHEN 'GrabPay' THEN 3 ELSE 4 END
  `).all(req.user.id);
  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN type = 'in' THEN amount_cents ELSE 0 END), 0) AS cash_in_cents,
      COALESCE(SUM(CASE WHEN type = 'out' THEN amount_cents ELSE 0 END), 0) AS cash_out_cents,
      COALESCE(SUM(fee_cents), 0) AS fees_cents,
      COUNT(*) AS transaction_count
    FROM transactions WHERE user_id = ?
  `).get(req.user.id);
  const recentTransactions = db.prepare(`
    SELECT reference, type, rail, customer_name, amount_cents, fee_cents, created_at
    FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 3
  `).all(req.user.id);
  res.json({ rails, totals, recentTransactions });
});

app.get("/api/transactions", requireAuth, (req, res) => {
  const type = req.query.type;
  const query = String(req.query.q || "").toLowerCase();
  const rail = String(req.query.rail || "");
  const from = String(req.query.from || req.query.date || "");
  const to = String(req.query.to || req.query.date || "");
  let sql = "SELECT * FROM transactions";
  const params = [req.user.id];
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
    return res.status(400).json({ error: "Dates must use YYYY-MM-DD format." });
  }
  if (from && to && from > to) {
    return res.status(400).json({ error: "From date must be on or before To date." });
  }
  if (from) { conditions.push("date(created_at) >= ?"); params.push(from); }
  if (to) { conditions.push("date(created_at) <= ?"); params.push(to); }
  if (conditions.length) sql += " WHERE " + conditions.join(" AND ");
  sql += " ORDER BY id DESC LIMIT 250";
  res.json(db.prepare(sql).all(...params));
});

app.post("/api/transactions", requireAuth, (req, res) => {
  const { type, rail, customerName, mobile, amount, fee } = req.body;
  const amountCents = cents(amount);
  const feeCents = cents(fee);
  if (!["in", "out"].includes(type) || !rail || !customerName || !mobile ||
      !Number.isSafeInteger(amountCents) || amountCents <= 0 ||
      !Number.isSafeInteger(feeCents) || feeCents < 0) {
    return res.status(400).json({ error: "Invalid transaction details." });
  }

  const railRow = db.prepare("SELECT balance_cents FROM user_rail_balances WHERE user_id = ? AND name = ?").get(req.user.id, rail);
  if (!railRow) return res.status(400).json({ error: "Select a supported payment rail." });
  if (type === "out" && amountCents > railRow.balance_cents) {
    return res.status(400).json({ error: "Insufficient e-wallet float." });
  }

  const reference = `${type === "in" ? "INP" : "OUT"}-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomInt(100000000, 999999999)}`;
  const insert = db.prepare(`
    INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'success', ?)
  `);
  db.transaction(() => {
    insert.run(reference, type, rail, customerName, mobile, amountCents, feeCents, req.user.id);
    const nextBalance = type === "in" ? railRow.balance_cents + amountCents : railRow.balance_cents - amountCents;
    db.prepare("UPDATE user_rail_balances SET balance_cents = ? WHERE user_id = ? AND name = ?")
      .run(nextBalance, req.user.id, rail);
  })();

  res.status(201).json({ reference, type, rail, amountCents, feeCents });
});

app.post("/api/topup", requireAuth, (req, res) => {
  const rail = String(req.body.rail || "");
  const amountCents = cents(req.body.amount);
  if (!rail || !Number.isSafeInteger(amountCents) || amountCents <= 0) {
    return res.status(400).json({ error: "Invalid top-up details." });
  }
  const row = db.prepare("SELECT balance_cents, limit_cents FROM user_rail_balances WHERE user_id = ? AND name = ?")
    .get(req.user.id, rail);
  if (!row) return res.status(404).json({ error: "Rail not found." });
  if (row.balance_cents + amountCents > row.limit_cents) return res.status(400).json({ error: "Top-up exceeds rail limit." });
  db.prepare("UPDATE user_rail_balances SET balance_cents = ? WHERE user_id = ? AND name = ?")
    .run(row.balance_cents + amountCents, req.user.id, rail);
  res.json({ rail, balanceCents: row.balance_cents + amountCents });
});

app.get("/api/export", requireAuth, (req, res) => {
  const conditions = ["user_id = ?"];
  const params = [req.user.id];
  const from = String(req.query.from || req.query.date || "");
  const to = String(req.query.to || req.query.date || "");
  const rail = String(req.query.rail || "");
  if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
    return res.status(400).json({ error: "Dates must use YYYY-MM-DD format." });
  }
  if (from && to && from > to) return res.status(400).json({ error: "From date must be on or before To date." });
  if (from) { conditions.push("date(created_at) >= ?"); params.push(from); }
  if (to) { conditions.push("date(created_at) <= ?"); params.push(to); }
  if (rail && rail !== "all") {
    conditions.push("rail = ?");
    params.push(rail);
  }
  const where = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";
  const rows = db.prepare(`SELECT * FROM transactions${where} ORDER BY id DESC`).all(...params);
  const csv = [
    "Reference,Type,Rail,Customer,Mobile,Amount PHP,Fee PHP,Status,Created",
    ...rows.map(row => [
      row.reference, row.type, row.rail, row.customer_name, row.mobile,
      (row.amount_cents / 100).toFixed(2), (row.fee_cents / 100).toFixed(2), row.status, row.created_at
    ].map(value => `"${String(value).replace(/"/g, '""')}"`).join(","))
  ].join("\n");
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", 'attachment; filename="ledgerly-transactions.csv"');
  res.send(csv);
});

app.listen(port, "0.0.0.0", () => {
  console.log(`Ledgerly running at http://localhost:${port}`);
});
