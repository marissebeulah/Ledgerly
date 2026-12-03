-- Per-user service-fee tiers, stored as JSON on the wallet row. An empty value
-- means the app's built-in defaults apply (₱5 up to ₱500, ₱10 above).
ALTER TABLE gcash_wallets ADD COLUMN fee_rules TEXT NOT NULL DEFAULT '';
