-- PayApp next to Toss Payments (plan/adr/0009-payapp.md).
-- request_no: PayApp's 결제요청번호 (mul_no), known before the player pays; a notice must carry the same one.
-- event_no: which PayApp partial cancel a refund row stands for, so a repeated notice counts once.
ALTER TABLE orders ADD COLUMN provider TEXT NOT NULL DEFAULT 'toss';
ALTER TABLE orders ADD COLUMN request_no TEXT;
ALTER TABLE refunds ADD COLUMN event_no TEXT;
