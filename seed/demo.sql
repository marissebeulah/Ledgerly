-- Local development demo data. Never apply this to a production database:
-- the demo account uses a publicly known password.
-- Password: Ledgerly123!
-- The demo account has no authenticator, so registering it again with the
-- same email walks through the authenticator setup.

INSERT INTO users (name, email, password_hash, role)
VALUES (
  'Maria Santos',
  'cashier@ledgerly.local',
  'pbkdf2$100000$QFV3InGRTgzIGno8iotYBw==$nm4/X7WVNi2sXFpBhjuBx7Uz40U1YVec8MrCsCw+G2c=',
  'owner'
);

INSERT INTO stores (name, owner_user_id)
SELECT name, id FROM users WHERE email = 'cashier@ledgerly.local';

UPDATE users SET store_id = (SELECT id FROM stores WHERE owner_user_id = users.id)
WHERE email = 'cashier@ledgerly.local';

INSERT INTO wallets (store_id, provider, enabled, display_name, mobile, balance_cents, balance_synced_at)
SELECT store_id, 'gcash', 1, 'Maria Santos', '0917 842 1930', 6420000, datetime('now')
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO wallets (store_id, provider, enabled, display_name, mobile, balance_cents, balance_synced_at)
SELECT store_id, 'maya', 1, 'Maria Santos', '0917 842 1930', 1850000, datetime('now')
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO wallets (store_id, provider, enabled)
SELECT store_id, 'gotyme', 0 FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO wallets (store_id, provider, enabled)
SELECT store_id, 'maribank', 0 FROM users WHERE email = 'cashier@ledgerly.local';

INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, cash_cents, status, user_id, store_id)
SELECT 'INP-20251202-8823190', 'in', 'GCash', 'Juan D.', '0917-***-4829', 500000, 1000, 501000, 'recorded', id, store_id
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, cash_cents, status, user_id, store_id)
SELECT 'OUT-20251202-8823191', 'out', 'GCash', 'Angelica R.', '0928-***-1102', 250000, 1000, -249000, 'recorded', id, store_id
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, cash_cents, status, user_id, store_id)
SELECT 'INP-20251202-8823192', 'in', 'Maya', 'Maria S.', '0905-***-1920', 120000, 500, 120500, 'recorded', id, store_id
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, cash_cents, status, user_id, store_id)
SELECT 'OUT-20251202-8823193', 'out', 'Maya', 'Roberto C.', '0919-***-7772', 120000, 1000, -119000, 'recorded', id, store_id
FROM users WHERE email = 'cashier@ledgerly.local';
