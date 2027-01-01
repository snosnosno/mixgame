-- Problems the operator has to look at (plan/adr/0012-launch-safety.md). One row per kind until it is
-- cleared; never anything that identifies a customer beyond an order number.

CREATE TABLE alerts (
  kind TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  detail TEXT NOT NULL,
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL
);
