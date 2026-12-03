-- Ledgerly now tracks one GCash wallet per user instead of linked banks and
-- six e-wallet rails. The wallet holds the merchant's own GCash identity (the
-- QR image they uploaded), a manually synced balance, and the last sync time.

CREATE TABLE IF NOT EXISTS gcash_wallets (
  user_id INTEGER PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  mobile TEXT NOT NULL DEFAULT '',
  qr_data TEXT NOT NULL DEFAULT '',
  balance_cents INTEGER NOT NULL DEFAULT 0,
  balance_synced_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Carry forward each merchant's GCash balance before retiring the legacy tables.
INSERT INTO gcash_wallets (user_id, balance_cents, balance_synced_at, created_at)
SELECT user_id, balance_cents, datetime('now'), datetime('now')
FROM user_rail_balances
WHERE name = 'GCash';

-- This intentionally deletes linked bank details and balances for other rails.
DROP TABLE IF EXISTS bank_accounts;
DROP TABLE IF EXISTS user_rail_balances;
