-- When the operator was last mailed about a problem (alerts.ts, tellOperator).
ALTER TABLE alerts ADD COLUMN mailed_at TEXT;
