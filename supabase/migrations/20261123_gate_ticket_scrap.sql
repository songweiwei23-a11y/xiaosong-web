-- 首页门票「报废」（2026-11-23，产品方要求）：管理员发出的任何首页门票，管理员都能直接报废。
-- 哪怕门票已经给了别人、别人已经注册登录、已经有使用记录，报废后：
--   1) 这张门票发出去的设备通行立即失效，新的人也不能再用这条链接进门；
--   2) 凭这张门票进来过的账号（管理员除外）一律挡回首页门票页，不看「有没有使用记录」，
--      只有拿到另一张有效门票重新进门才能再进。
-- 和原来的「撤销」不同：撤销只挡没有使用记录的人、而且「不可撤销」的门票撤不掉；报废不看这两样。
--
-- 本迁移：
--   gate_tickets         加 scrapped_at / scrapped_by / scrap_reason（报废时间、操作人、原因）
--   gate_ticket_users    新表：哪个账号凭哪张门票进来过（设备通行会在退出登录时删掉，所以单独记一份，不随之消失）
--   gate_user_blocks     加 hard：报废造成的拦截，不看使用记录
--   scrap_gate_ticket()  一个事务里完成「记账号 + 硬拦截 + 报废门票」
-- 可重复执行。执行本迁移不会报废任何门票；「报废所有旧门票」是单独的脚本 scripts/scrap-all-gate-tickets.mjs。

ALTER TABLE public.gate_tickets ADD COLUMN IF NOT EXISTS scrapped_at timestamptz NULL;
ALTER TABLE public.gate_tickets ADD COLUMN IF NOT EXISTS scrapped_by uuid NULL;
ALTER TABLE public.gate_tickets ADD COLUMN IF NOT EXISTS scrap_reason text NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gate_tickets_scrap_reason_len') THEN
    ALTER TABLE public.gate_tickets ADD CONSTRAINT gate_tickets_scrap_reason_len CHECK (scrap_reason IS NULL OR char_length(scrap_reason) <= 200);
  END IF;
END $$;

COMMENT ON COLUMN public.gate_tickets.scrapped_at IS '报废时间。报废的门票同时写 revoked_at；凭它进来的账号一律挡在门外（管理员除外）';

CREATE TABLE IF NOT EXISTS public.gate_ticket_users (
  ticket_id uuid NOT NULL REFERENCES public.gate_tickets(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ticket_id, user_id)
);

CREATE INDEX IF NOT EXISTS gate_ticket_users_user_idx ON public.gate_ticket_users (user_id);

ALTER TABLE public.gate_ticket_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gate_ticket_users FROM anon, authenticated;

-- 已有的进门记录（2026-10-18 起设备通行上记了账号）补进来
INSERT INTO public.gate_ticket_users (ticket_id, user_id, first_seen_at, last_seen_at)
SELECT ticket_id, user_id, min(created_at), max(created_at)
FROM public.gate_device_passes
WHERE user_id IS NOT NULL
GROUP BY ticket_id, user_id
ON CONFLICT (ticket_id, user_id) DO NOTHING;

ALTER TABLE public.gate_user_blocks ADD COLUMN IF NOT EXISTS hard boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.gate_user_blocks.hard IS 'true = 门票被报废造成的拦截：不看使用记录，凭另一张有效门票重新进门才解除';
REVOKE ALL ON public.gate_user_blocks FROM anon, authenticated;

-- 报废一张门票。返回 {ok, users}：users = 这次挡在门外的账号数（含管理员，管理员在服务端判断时放行）。
-- 已经报废过的再报废：不改原来的报废时间和操作人，但会把后来补记的账号也挡上。
CREATE OR REPLACE FUNCTION public.scrap_gate_ticket(p_ticket_id uuid, p_by uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.gate_tickets%ROWTYPE;
  n integer;
BEGIN
  SELECT * INTO t FROM public.gate_tickets WHERE id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  WITH users AS (
    SELECT user_id FROM public.gate_ticket_users WHERE ticket_id = p_ticket_id
    UNION
    SELECT user_id FROM public.gate_device_passes WHERE ticket_id = p_ticket_id AND user_id IS NOT NULL
  ), upserted AS (
    INSERT INTO public.gate_user_blocks (user_id, ticket_id, blocked_at, hard)
    SELECT user_id, p_ticket_id, now(), true FROM users
    ON CONFLICT (user_id) DO UPDATE SET ticket_id = EXCLUDED.ticket_id, blocked_at = EXCLUDED.blocked_at, hard = true
    RETURNING 1
  )
  SELECT count(*) INTO n FROM upserted;

  UPDATE public.gate_tickets
  SET revoked_at = coalesce(revoked_at, now()),
      scrapped_at = coalesce(scrapped_at, now()),
      scrapped_by = coalesce(scrapped_by, p_by),
      scrap_reason = coalesce(scrap_reason, nullif(left(btrim(coalesce(p_reason, '')), 200), ''))
  WHERE id = p_ticket_id;

  RETURN jsonb_build_object('ok', true, 'users', n, 'already', t.scrapped_at IS NOT NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.scrap_gate_ticket(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.scrap_gate_ticket(uuid, uuid, text) TO service_role;

NOTIFY pgrst, 'reload schema';
