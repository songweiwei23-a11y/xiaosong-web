-- 选题质量闭环：把一批 Markdown 选题拆为稳定实例，避免标题润色、重名或删除后反馈归因漂移。
-- 旧 script_history 保持可读；没有质量元数据的旧批次不会被猜测为已验收。
BEGIN;

CREATE TABLE IF NOT EXISTS public.topic_instances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  history_id uuid NOT NULL REFERENCES public.script_history(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id uuid NULL REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  candidate_id text NOT NULL,
  ordinal integer NOT NULL CHECK (ordinal > 0),
  title text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'needs_confirmation' CHECK (status IN ('accepted', 'needs_confirmation', 'blocked', 'deleted')),
  quality jsonb NOT NULL DEFAULT '{}'::jsonb,
  quality_schema_version smallint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(history_id, candidate_id),
  UNIQUE(history_id, ordinal)
);

CREATE INDEX IF NOT EXISTS topic_instances_user_profile_created_idx
  ON public.topic_instances(user_id, profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS topic_instances_history_idx ON public.topic_instances(history_id);

ALTER TABLE public.topic_instances ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own topic instances" ON public.topic_instances;
CREATE POLICY "own topic instances" ON public.topic_instances
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- 实例随服务端已核实归属的历史批次写入；客户端只能读取自己的记录。
REVOKE ALL ON public.topic_instances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.topic_instances TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.topic_instances TO service_role;

-- Migrations are parsed one ALTER TABLE per statement by scripts/gen-migration-registry.mjs.
ALTER TABLE public.result_feedback ADD COLUMN IF NOT EXISTS history_id uuid NULL REFERENCES public.script_history(id) ON DELETE SET NULL;
ALTER TABLE public.result_feedback ADD COLUMN IF NOT EXISTS topic_instance_id uuid NULL REFERENCES public.topic_instances(id) ON DELETE SET NULL;
ALTER TABLE public.result_feedback ADD COLUMN IF NOT EXISTS work_id uuid NULL REFERENCES public.works(id) ON DELETE SET NULL;
ALTER TABLE public.result_feedback ADD COLUMN IF NOT EXISTS generation_task_id uuid NULL REFERENCES public.generation_tasks(id) ON DELETE SET NULL;
ALTER TABLE public.result_feedback ADD COLUMN IF NOT EXISTS result_version integer NULL;
ALTER TABLE public.result_feedback ADD COLUMN IF NOT EXISTS event_id uuid NULL;

-- 迁移台账生成器按单条 ALTER 解析，逐列独立写出使状态可核验。

CREATE UNIQUE INDEX IF NOT EXISTS result_feedback_user_event_uniq
  ON public.result_feedback(user_id, event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS result_feedback_topic_instance_created_idx
  ON public.result_feedback(topic_instance_id, created_at DESC);

-- 重跑部署时统一命名/引用 schema，方便迁移扫描器与状态页确认数据库能力已经启用。
COMMENT ON TABLE public.topic_instances IS 'Stable, user-scoped topic candidates and their quality contract.';
NOTIFY pgrst, 'reload schema';
COMMIT;
