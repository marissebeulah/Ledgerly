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

INSERT INTO user_rail_balances (user_id, name, balance_cents, limit_cents)
SELECT id, 'GCash', 6420000, 10000000 FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO user_rail_balances (user_id, name, balance_cents, limit_cents)
SELECT id, 'Maya', 4815000, 10000000 FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO user_rail_balances (user_id, name, balance_cents, limit_cents)
SELECT id, 'GrabPay', 1950000, 5000000 FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO user_rail_balances (user_id, name, balance_cents, limit_cents)
SELECT id, 'ShopeePay', 1100000, 1500000 FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO user_rail_balances (user_id, name, balance_cents, limit_cents)
SELECT id, 'GoTyme', 3250000, 5000000 FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO user_rail_balances (user_id, name, balance_cents, limit_cents)
SELECT id, 'MariBank', 2780000, 5000000 FROM users WHERE email = 'cashier@ledgerly.local';

INSERT INTO bank_accounts (user_id, bank_name, account_name, account_number, account_type, status, is_default)
SELECT id, 'BPI', 'Ledgerly Merchant', '9941', 'Merchant Checking', 'verified', 1
FROM users WHERE email = 'cashier@ledgerly.local';

INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
SELECT 'INP-20251202-8823190', 'in', 'GCash', 'Juan D.', '0917-***-4829', 500000, 1000, 'success', id
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
SELECT 'OUT-20251202-8823191', 'out', 'Maya', 'Angelica R.', '0928-***-1102', 250000, 1000, 'success', id
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
SELECT 'INP-20251202-8823192', 'in', 'GrabPay', 'Maria S.', '0905-***-1920', 120000, 500, 'success', id
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
SELECT 'OUT-20251202-8823193', 'out', 'GCash', 'Roberto C.', '0919-***-7772', 120000, 1000, 'success', id
FROM users WHERE email = 'cashier@ledgerly.local';
INSERT INTO transactions (reference, type, rail, customer_name, mobile, amount_cents, fee_cents, status, user_id)
SELECT 'INP-20251202-8823194', 'in', 'ShopeePay', 'Carla M.', '0966-***-4182', 30000, 500, 'success', id
FROM users WHERE email = 'cashier@ledgerly.local';
