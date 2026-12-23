-- 允许15元入门套餐（free）下单
-- 2026-12-23 收费调整：free 套餐改为15元入门套餐，需要付费

-- 修改 plan_id 约束，允许 'free'
ALTER TABLE public.payment_orders DROP CONSTRAINT IF EXISTS payment_orders_plan_id_pack_check;
ALTER TABLE public.payment_orders ADD CONSTRAINT payment_orders_plan_id_pack_check
  CHECK (plan_id IN ('free', 'basic', 'pro', 'enterprise') OR left(plan_id, 11) = 'count_pack_');
