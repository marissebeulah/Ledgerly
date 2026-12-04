-- Each store can now run four wallets side by side: GCash, Maya, GoTyme and
-- MariBank. Every wallet keeps its own account name, number, QR, synced
-- balance and service-fee tiers. The existing GCash wallet carries over as is
-- and stays on; the other three start off until the owner sets them up.

CREATE TABLE wallets (
  store_id INTEGER NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('gcash', 'maya', 'gotyme', 'maribank')),
  enabled INTEGER NOT NULL DEFAULT 0,
  display_name TEXT NOT NULL DEFAULT '',
  mobile TEXT NOT NULL DEFAULT '',
  qr_data TEXT NOT NULL DEFAULT '',
  balance_cents INTEGER NOT NULL DEFAULT 0,
  balance_synced_at TEXT,
  fee_rules TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (store_id, provider),
  FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
);

INSERT INTO wallets
  (store_id, provider, enabled, display_name, mobile, qr_data, balance_cents, balance_synced_at, fee_rules, created_at, updated_at)
SELECT store_id, 'gcash', 1, display_name, mobile, qr_data, balance_cents, balance_synced_at, fee_rules, created_at, updated_at
FROM gcash_wallets;

INSERT INTO wallets (store_id, provider, enabled)
SELECT s.id, p.provider, CASE WHEN p.provider = 'gcash' THEN 1 ELSE 0 END
FROM stores s
CROSS JOIN (SELECT 'gcash' AS provider UNION ALL SELECT 'maya' UNION ALL SELECT 'gotyme' UNION ALL SELECT 'maribank') p
WHERE NOT EXISTS (SELECT 1 FROM wallets w WHERE w.store_id = s.id AND w.provider = p.provider);

DROP TABLE gcash_wallets;

-- The receipt reference is no longer GCash-only. A receipt can be recorded
-- once per wallet in a store (a voided record frees it again).
DROP INDEX IF EXISTS transactions_store_gcash_ref;
ALTER TABLE transactions RENAME COLUMN gcash_reference TO receipt_reference;
CREATE UNIQUE INDEX IF NOT EXISTS transactions_store_receipt_ref
  ON transactions(store_id, rail, receipt_reference) WHERE receipt_reference != '' AND voided_at IS NULL;
CREATE INDEX IF NOT EXISTS transactions_store_rail_created ON transactions(store_id, rail, created_at);
