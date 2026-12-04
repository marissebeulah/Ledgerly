-- A replacement authenticator secret waiting for its first code. The current
-- secret keeps working (and two-factor stays on) until the new one is
-- confirmed, so a half-finished "Replace authenticator app" never leaves the
-- account without a second factor.
ALTER TABLE users ADD COLUMN totp_pending_secret TEXT NOT NULL DEFAULT '';
