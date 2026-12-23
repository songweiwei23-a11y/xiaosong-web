/**
 * 手动重置15元入门套餐用户的额度
 *
 * 问题：用户支付了15元但审核通过后额度没有重置，仍然是0，被拦截无法使用
 * 原因：activationPlan() 判断 free 套餐续费时不重置额度，但首次支付应该重置
 *
 * 使用方法：
 * 1. 找到被拦截用户的 user_id（从后台「用户管理」或订单记录）
 * 2. 运行：npx tsx scripts/reset-free-plan-quota.ts <user_id>
 */

import { createClient } from '@supabase/supabase-js';
import { SUBSCRIPTION_PLANS } from '../lib/config/plans';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function resetQuota(userId: string) {
  console.log(`\n开始重置用户 ${userId} 的额度...\n`);

  // 1. 检查用户订阅状态
  const { data: sub, error: subError } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (subError) {
    console.error('❌ 读取订阅失败:', subError.message);
    process.exit(1);
  }

  if (!sub) {
    console.error('❌ 用户没有订阅记录');
    process.exit(1);
  }

  console.log('📋 当前订阅:', {
    plan: sub.plan,
    status: sub.status,
    end_date: sub.end_date,
  });

  // 2. 检查当前额度
  const { data: quota, error: quotaError } = await supabase
    .from('user_quotas')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (quotaError) {
    console.error('❌ 读取额度失败:', quotaError.message);
    process.exit(1);
  }

  if (!quota) {
    console.error('❌ 用户没有额度记录');
    process.exit(1);
  }

  console.log('📊 当前额度（已用/总计）:', {
    script: `${quota.script_used}/${SUBSCRIPTION_PLANS.free.quotas.script}`,
    topic: `${quota.topic_used}/${SUBSCRIPTION_PLANS.free.quotas.topic}`,
    positioning: `${quota.positioning_used}/${SUBSCRIPTION_PLANS.free.quotas.positioning}`,
    freeChat: `${quota.free_chat_used}/${SUBSCRIPTION_PLANS.free.quotas.freeChat}`,
    knowledge: `${quota.knowledge_used}/${SUBSCRIPTION_PLANS.free.quotas.knowledge}`,
  });

  // 3. 重置额度（将所有 _used 计数器清零）
  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 86400_000);

  const { error: updateError } = await supabase
    .from('user_quotas')
    .update({
      script_used: 0,
      topic_used: 0,
      positioning_used: 0,
      free_chat_used: 0,
      storyboard_used: 0,
      review_used: 0,
      title_used: 0,
      deal_reason_used: 0,
      interview_used: 0,
      breakdown_used: 0,
      remix_used: 0,
      direction_used: 0,
      knowledge_used: 0,
      current_period_start: now.toISOString(),
      current_period_end: periodEnd.toISOString(),
    })
    .eq('user_id', userId);

  if (updateError) {
    console.error('❌ 重置额度失败:', updateError.message);
    process.exit(1);
  }

  console.log('\n✅ 额度已重置！所有功能计数器归零，用户现在可以正常使用。\n');
  console.log('📅 新额度周期:', {
    start: now.toISOString(),
    end: periodEnd.toISOString(),
  });
}

// 从命令行获取 user_id
const userId = process.argv[2];

if (!userId) {
  console.error('❌ 请提供 user_id');
  console.log('\n用法: npx tsx scripts/reset-free-plan-quota.ts <user_id>\n');
  process.exit(1);
}

// 验证是否是有效的 UUID
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
  console.error('❌ 无效的 user_id（必须是 UUID 格式）');
  process.exit(1);
}

resetQuota(userId).catch(err => {
  console.error('❌ 执行失败:', err);
  process.exit(1);
});
