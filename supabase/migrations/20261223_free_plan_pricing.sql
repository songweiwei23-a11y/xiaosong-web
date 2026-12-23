-- 调整收费标准：free 套餐改为 15 元入门套餐
-- 2026-12-23：取消免费体验，15元起充

-- 注意：free 套餐现在是付费的（15元），但 plan_id 仍然是 'free'
-- payment_orders 表已经支持 'free' 作为有效的 plan_id
-- 如果之前的约束只包含 'basic', 'pro', 'enterprise'，需要添加 'free'

-- 检查并更新 payment_orders 表的约束（如果需要）
DO $$
BEGIN
  -- 只在约束存在且不包含 'free' 时才更新
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'payment_orders_plan_id_check'
    AND conrelid = 'payment_orders'::regclass
  ) THEN
    ALTER TABLE payment_orders 
    DROP CONSTRAINT payment_orders_plan_id_check;
    
    ALTER TABLE payment_orders
    ADD CONSTRAINT payment_orders_plan_id_check 
    CHECK (plan_id IN ('free', 'basic', 'pro', 'enterprise'));
  END IF;
END $$;

-- 检查并更新 subscriptions 表的约束（如果存在）
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'subscriptions_plan_check'
    AND conrelid = 'public.subscriptions'::regclass
  ) THEN
    ALTER TABLE public.subscriptions 
    DROP CONSTRAINT subscriptions_plan_check;
    
    ALTER TABLE public.subscriptions
    ADD CONSTRAINT subscriptions_plan_check 
    CHECK (plan IN ('free', 'basic', 'pro', 'enterprise'));
  END IF;
END $$;

-- 注释：前端配置文件 lib/config/plans.ts 已同步更新
-- - free 套餐改为 15 元（取代原来的 0 元免费版）
-- - 保留体验额度
-- - 这是最低起充价
