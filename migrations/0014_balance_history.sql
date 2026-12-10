-- Every change to a wallet's recorded balance made by hand (Sync balance):
-- who made it, when, and the balance before and after. The owner reviews
-- them with cashier voids, so a balance quietly lowered to hide missing money
-- shows up. Rows go with the store (ON DELETE CASCADE).
CREATE TABLE IF NOT EXISTS wallet_balance_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL,
  provider TEXT NOT NULL,
  user_id INTEGER,
  old_cents INTEGER,
  new_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS wallet_balance_changes_store ON wallet_balance_changes(store_id, id);

-- When the owner last opened the review of voids and balance changes; the
-- dashboard counts what cashiers did after it.
ALTER TABLE stores ADD COLUMN review_seen_at TEXT;
