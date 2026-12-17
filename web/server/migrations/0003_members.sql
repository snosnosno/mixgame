-- Members (plan/adr/0008-member-login.md): a Supabase Auth user linked to a credits account.
-- Linking sets accounts.token_hash to 'member:<id>', so the old anonymous token (recovery code) stops working.

CREATE TABLE members (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id),
  user_id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  agreed_at TEXT NOT NULL,
  linked_at TEXT NOT NULL
);
CREATE INDEX members_email ON members(email);
