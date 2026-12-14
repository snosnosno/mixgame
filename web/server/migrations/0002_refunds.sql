-- Refunds (plan/adr/0006-full-paid-operations.md). One row per refund, from the operator page or
-- canceled directly at Toss. "pending": the credits are already held, Toss has not answered yet.

CREATE TABLE refunds (
  ref TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(order_id),
  credits INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'done')),
  at TEXT NOT NULL
);
CREATE INDEX refunds_order ON refunds(order_id);

-- Daily statistics and recent orders on the operator page.
CREATE INDEX ledger_at ON ledger(at);
CREATE INDEX orders_paid ON orders(paid_at);
CREATE INDEX accounts_created ON accounts(created_at);
