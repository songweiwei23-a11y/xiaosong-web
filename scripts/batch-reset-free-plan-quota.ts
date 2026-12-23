/**
 * 批量重置所有已支付15元但额度仍为0的用户
 *
 * 自动找出符合条件的用户：
 * 1. 有已通过的 free 套餐订单
 * 2. 但所有功能的 _used 计数器都等于上限（等于没有额度）
 */

import { createClient } from '@supabase/supabase-js';
import { SUBSCRIPTION_PLANS } from '../lib/config/plans';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function batchReset() {
  console.log('\n🔍 查找需要重置额度的用户...\n');

  // 1. 找出所有已通过的 free 套餐订单的用户
  const { data: orders, error: ordersError } = await supabase
    .from('payment_orders')
    .select('user_id, created_at')
    .eq('plan_id', 'free')
    .eq('status', 'approved')
    .order('created_at', { ascending: false });

  if (ordersError) {
    console.error('❌ 读取订单失败:', ordersError.message);
    process.exit(1);
  }

  if (!orders || orders.length === 0) {
    console.log('✅ 没有找到已支付15元套餐的订单');
    return;
  }

  console.log(`📋 找到 ${orders.length} 个已通过的15元套餐订单\n`);

  const userIds = [...new Set(orders.map(o => o.user_id))];
  console.log(`👥 涉及 ${userIds.length} 个用户\n`);

  // 2. 检查每个用户的额度，找出需要重置的
  const needReset: string[] = [];
  const freePlan = SUBSCRIPTION_PLANS.free;

  for (const userId of userIds) {
    const { data: quota } = await supabase
      .from('user_quotas')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (!quota) continue;

    // 检查是否所有功能都已用完（计数器 = 上限）
    const allExhausted =
      quota.script_used >= freePlan.quotas.script &&
      quota.topic_used >= freePlan.quotas.topic &&
      quota.positioning_used >= freePlan.quotas.positioning &&
      quota.free_chat_used >= freePlan.quotas.freeChat &&
      quota.knowledge_used >= freePlan.quotas.knowledge;

    if (allExhausted) {
      needReset.push(userId);
      console.log(`⚠️  用户 ${userId.substring(0, 8)}... 额度为0，需要重置`);
    }
  }

  if (needReset.length === 0) {
    console.log('\n✅ 所有用户额度正常，无需重置\n');
    return;
  }

  console.log(`\n⚡ 找到 ${needReset.length} 个需要重置的用户，开始批量重置...\n`);

  // 3. 批量重置额度
  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 86400_000);
  let successCount = 0;
  let failCount = 0;

  for (const userId of needReset) {
    const { error } = await supabase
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

    if (error) {
      console.error(`❌ 用户 ${userId.substring(0, 8)}... 重置失败:`, error.message);
      failCount++;
    } else {
      console.log(`✅ 用户 ${userId.substring(0, 8)}... 额度已重置`);
      successCount++;
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log(`📊 重置完成: ${successCount} 成功, ${failCount} 失败`);
  console.log('='.repeat(60) + '\n');
}

batchReset().catch(err => {
  console.error('❌ 执行失败:', err);
  process.exit(1);
});
