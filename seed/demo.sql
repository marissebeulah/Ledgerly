-- Local development demo data. Never apply this to a production database:
-- the demo account uses a publicly known password.
-- Password: Ledgerly123!

INSERT INTO users (name, email, password_hash, role)
VALUES (
  'Maria Santos',
  'cashier@ledgerly.local',
  'pbkdf2$100000$QFV3InGRTgzIGno8iotYBw==$nm4/X7WVNi2sXFpBhjuBx7Uz40U1YVec8MrCsCw+G2c=',
  'cashier'
);

INSERT INTO gcash_wallets (user_id, display_name, mobile, balance_cents, balance_synced_at)
SELECT id, 'Maria Santos', '0917 842 1930', 6420000, datetime('now')
FROM users WHERE email = 'cashier@ledgerly.local';

INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
SELECT 'INP-20251202-8823190', 'in', 'GCash', 'Juan D.', '0917-***-4829', 500000, 1000, 'success', id
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
SELECT 'OUT-20251202-8823191', 'out', 'GCash', 'Angelica R.', '0928-***-1102', 250000, 1000, 'success', id
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
SELECT 'INP-20251202-8823192', 'in', 'GCash', 'Maria S.', '0905-***-1920', 120000, 500, 'success', id
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
SELECT 'OUT-20251202-8823193', 'out', 'GCash', 'Roberto C.', '0919-***-7772', 120000, 1000, 'success', id
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
SELECT 'INP-20251202-8823194', 'in', 'GCash', 'Carla M.', '0966-***-4182', 30000, 500, 'success', id
FROM users WHERE email = 'cashier@ledgerly.local';
