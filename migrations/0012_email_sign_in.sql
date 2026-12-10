-- 2.17: sign-in codes come by email instead of from an authenticator app.
-- An account counts as set up once email_verified = 1, so every account that
-- finished authenticator setup is marked set up; its first emailed sign-in
-- code proves the address. Run before deploying 2.17: until then those
-- accounts would look like unfinished sign-ups.
--
-- The authenticator columns stay as they are (unused from 2.17), so the
-- previous server, live until the deploy, still asks for authenticator codes
-- and never signs anyone in with a password alone.
UPDATE users SET email_verified = 1 WHERE totp_enabled = 1;
DELETE FROM recovery_codes;

-- 'login' joins 'verify' (sign-up) and 'reset' (password). Codes last 15
-- minutes, so the table is rebuilt empty rather than copied.
DROP TABLE IF EXISTS email_codes;
CREATE TABLE email_codes (
  user_id INTEGER NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'login', 'reset')),
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, purpose),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
