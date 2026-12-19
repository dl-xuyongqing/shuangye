-- 为“忍住了”增加独立的显式状态；它与“撸了”一样按条保存发生时间。
-- SQLite 不能直接修改 CHECK 约束，因此重建独立记录表并保留现有数据。
CREATE TABLE record_entries_v3 (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  day TEXT NOT NULL,
  status TEXT CHECK (status IN ('clear', 'reset', 'restrained') OR status IS NULL),
  occurred_at TEXT,
  updated_at INTEGER NOT NULL,
  mutation_id TEXT NOT NULL,
  PRIMARY KEY (owner_id, id)
) WITHOUT ROWID;

INSERT INTO record_entries_v3 (owner_id, id, day, status, occurred_at, updated_at, mutation_id)
SELECT owner_id, id, day, status, occurred_at, updated_at, mutation_id FROM record_entries;

DROP TABLE record_entries;
ALTER TABLE record_entries_v3 RENAME TO record_entries;

CREATE INDEX IF NOT EXISTS record_entries_by_day ON record_entries (owner_id, day);
