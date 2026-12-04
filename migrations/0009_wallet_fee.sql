-- 2.14: what the wallet itself charged the store for a cash-in send (a bank
-- transfer fee, for example). It comes off the wallet balance together with
-- the amount; the store's own service fee stays in fee_cents. Older records
-- keep 0, which is what they recorded.
ALTER TABLE transactions ADD COLUMN wallet_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (wallet_fee_cents >= 0);
