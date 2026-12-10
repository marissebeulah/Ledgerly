-- A 2-year plan ('two_year'). SQLite cannot change a CHECK constraint in
-- place, so stores and payments are rebuilt with 'two_year' allowed, keeping
-- every row, id and column as it was. scripts/db-migrate.mjs runs this with
-- foreign keys off, so dropping the old stores table does not cascade-delete
-- the shifts, invites and wallets that point at it; they point at the new
-- table by name once it is renamed to stores.

CREATE TABLE stores_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL DEFAULT '',
  owner_user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  plan TEXT NOT NULL DEFAULT 'trial'
    CHECK (plan IN ('trial', 'monthly', 'annual', 'two_year', 'lifetime', 'comp')),
  trial_ends_at TEXT,
  paid_until TEXT,
  suspended_at TEXT,
  suspended_reason TEXT NOT NULL DEFAULT ''
);
INSERT INTO stores_new (id, name, owner_user_id, created_at, plan, trial_ends_at, paid_until, suspended_at, suspended_reason)
  SELECT id, name, owner_user_id, created_at, plan, trial_ends_at, paid_until, suspended_at, suspended_reason FROM stores;
-- Keep the id counter, so a deleted store's id is never handed out again.
INSERT INTO sqlite_sequence (name, seq)
  SELECT 'stores_new', seq FROM sqlite_sequence
  WHERE name = 'stores' AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'stores_new');
UPDATE sqlite_sequence
  SET seq = MAX(seq, COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'stores'), 0))
  WHERE name = 'stores_new';
DROP TABLE stores;
ALTER TABLE stores_new RENAME TO stores;

CREATE TABLE payments_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL,
  store_name TEXT NOT NULL DEFAULT '',
  owner_email TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL CHECK (plan IN ('monthly', 'annual', 'two_year', 'lifetime')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  method TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  access_until TEXT,
  recorded_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO payments_new (id, store_id, store_name, owner_email, plan, amount_cents, method, reference, note, access_until, recorded_by, created_at)
  SELECT id, store_id, store_name, owner_email, plan, amount_cents, method, reference, note, access_until, recorded_by, created_at FROM payments;
INSERT INTO sqlite_sequence (name, seq)
  SELECT 'payments_new', seq FROM sqlite_sequence
  WHERE name = 'payments' AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'payments_new');
UPDATE sqlite_sequence
  SET seq = MAX(seq, COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'payments'), 0))
  WHERE name = 'payments_new';
DROP TABLE payments;
ALTER TABLE payments_new RENAME TO payments;
CREATE INDEX IF NOT EXISTS payments_store ON payments(store_id, id);
