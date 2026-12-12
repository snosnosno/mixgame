-- Credits server schema (plan/adr/0005-credits-server.md).
-- Balances are never stored: they are replayed from the ledger (src/credits/ledger.ts).

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  reason TEXT NOT NULL,
  ref TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('free', 'paid')),
  delta INTEGER NOT NULL,
  at TEXT NOT NULL,
  UNIQUE (account_id, reason, ref, kind)
);
CREATE INDEX ledger_account ON ledger(account_id, id);

CREATE TABLE orders (
  order_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  product_id TEXT NOT NULL,
  credits INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('created', 'paid', 'refunded')),
  payment_key TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE INDEX orders_account ON orders(account_id, created_at);
