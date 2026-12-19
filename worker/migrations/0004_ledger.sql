-- 手动记账与“撸了么”共用 Worker，但使用独立的数据表和独立的派生凭证。
CREATE TABLE IF NOT EXISTS ledger_categories (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('income', 'repayment')),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  mutation_id TEXT NOT NULL,
  PRIMARY KEY (owner_id, id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS ledger_entries (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  month TEXT NOT NULL,
  category_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  updated_at INTEGER NOT NULL,
  mutation_id TEXT NOT NULL,
  PRIMARY KEY (owner_id, id)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS ledger_entries_by_month ON ledger_entries (owner_id, month);
