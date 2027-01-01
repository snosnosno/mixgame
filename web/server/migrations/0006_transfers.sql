-- Bank transfers the operator confirms by hand (plan/adr/0013-bank-transfer.md).
-- payer: the name the money comes in under. Only on transfer orders; left out of the backup, and cleared from orders never paid.
ALTER TABLE orders ADD COLUMN payer TEXT;
