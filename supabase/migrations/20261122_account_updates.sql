-- 账号近况与素材盘点（2026-11-22 创作方向 / 内容规划同质化整改）。
-- account_updates：编导、老板随手记的这段时间的情况（上新、活动、客人反馈、人员变化、拍摄条件……），带有效期，过期自动不再带进创作。
-- planning_inventories：按档案整理出的人、货、场、人群时刻清单（素材盘点）的缓存，档案改了才重做。
-- 只用服务端（service role）读写：开启 RLS、不建策略，和 account_work_insights 一样。可以重复执行。执行前请先备份。
BEGIN;

CREATE TABLE IF NOT EXISTS public.account_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  kind text NOT NULL,
  status text NOT NULL DEFAULT '已发生',
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS account_updates_profile_idx
  ON public.account_updates (user_id, profile_id, expires_at DESC);

ALTER TABLE public.account_updates ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.planning_inventories (
  profile_id uuid PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_hash text NOT NULL,
  inventory jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.planning_inventories ENABLE ROW LEVEL SECURITY;

COMMIT;
