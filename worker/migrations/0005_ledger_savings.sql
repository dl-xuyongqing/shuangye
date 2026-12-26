-- 支出记录增加“是否储蓄”标记：储蓄金额仍计入支出合计，但不参与结余扣减。
ALTER TABLE ledger_entries ADD COLUMN is_savings INTEGER NOT NULL DEFAULT 0;
