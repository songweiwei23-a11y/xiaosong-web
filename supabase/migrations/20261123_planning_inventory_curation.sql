-- 素材库：编导对素材盘点的增、删、改和「不要用」（2026-11-22 产品方同意把盘点做成编导可见、可改）。
-- 依赖 20261122_account_updates.sql（建 planning_inventories 表）；先执行那个。
-- curation：编导的改动，单独一列，档案改了重新盘点时只重写 profile_hash、inventory，这一列不动。
--   { "added": [{group,name,kind,replaces?,at}], "hidden": ["分组|名字"], "blocked": ["分组|名字"] }
-- 没执行时：素材库面板能看、不能改；生成照常（不带编导改动）。可以重复执行。执行前请先备份。
BEGIN;

ALTER TABLE public.planning_inventories
  ADD COLUMN IF NOT EXISTS curation jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.planning_inventories
  ADD COLUMN IF NOT EXISTS curation_updated_at timestamptz;

COMMIT;
