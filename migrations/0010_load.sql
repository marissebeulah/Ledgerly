-- 2.15: Load. Buying load for a customer (GCash GLoad, for example) sends
-- wallet money for them exactly like a cash-in: the wallet pays the amount and
-- any convenience fee, and the customer pays cash. So a load is stored as
-- type 'in' and keeps every cash-in rule (balance check, wallet fee, void,
-- drawer cash); category tells the two apart in the ledger and the totals.
-- Adding columns leaves the existing records and the type check untouched:
-- every older record is a 'cash' record.
ALTER TABLE transactions ADD COLUMN category TEXT NOT NULL DEFAULT 'cash' CHECK (category IN ('cash', 'load'));
-- What was loaded, as the receipt names it ("NEW SAYA ALL 99"). Empty for
-- cash-ins and cash-outs.
ALTER TABLE transactions ADD COLUMN product TEXT NOT NULL DEFAULT '';
