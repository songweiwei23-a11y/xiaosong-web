import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/api-guard';
import { getServerSupabase } from '@/lib/admin-auth';
import { getPlan, SUBSCRIPTION_PLANS } from '@/lib/config/plans';
import { countPackById, countPackPurchaseBlock, isCountPackId } from '@/lib/config/count-packs';
import { countApprovedPackOrders } from '@/lib/count-pack';

export const dynamic = 'force-dynamic';

/**
 * 用户侧的订单：下单、补传凭证、查自己的订单。
 *
 * 收款是人工核对：用户按收款码转账，上传截图，管理员在后台看图放行。
 * 不接支付宝/微信的真实支付接口——那需要企业资质和签约。
 *
 * 【金额必须服务端定】前端传过来的价格一律不采信，按 plan_id 和
 * billing_cycle 从 lib/config/plans.ts 现取。否则改一下请求体就能
 * 花 1 块钱开企业版。下单时把当时的价格快照进订单，日后调价不影响对账。
 */

export async function GET() {
  const guard = await requireUser();
  if (!guard.ok) return guard.response!;

  /*
   * 显式按 user_id 过滤。
   *
   * 行级权限（own orders read）本来就只放行自己的订单，但这个项目里
   * 出现过表的 RLS 没开的情况——一旦哪天被关掉，不带过滤的查询会把
   * 所有人的订单（含金额、付款截图路径）返回给任何一个登录用户。
   * 两道都守着，不赌其中一道一直在。
   */
  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from('payment_orders')
    .select('*')
    .eq('user_id', guard.userId!)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    const missing = /schema cache|does not exist/i.test(error.message);
    return NextResponse.json(
      { error: missing ? '订单功能暂时不可用，稍后再试' : '读取订单失败，稍后再试' },
      { status: missing ? 503 : 500 }
    );
  }
  return NextResponse.json(data ?? []);
}

export async function POST(request: Request) {
  const guard = await requireUser();
  if (!guard.ok) return guard.response!;

  const body = await request.json();
  const planId = String(body.planId || '');
  // 所有会员一律按月收费（2026-09-27 起不再卖年付）。请求里带 yearly 也按月付下单
  const cycle = 'monthly';
  const method = body.paymentMethod === 'wechat' ? 'wechat' : 'alipay';

  // 次数包（一次付款买断一批创作次数）走单独的分支：价格和限购都从 lib/config/count-packs.ts 读
  if (isCountPackId(planId)) {
    return createCountPackOrder(guard.userId!, planId, method);
  }

  // 【2026-12-23 收费调整】free 套餐现在是15元入门套餐，可以下单付费
  // 判断是否可付费：套餐存在且价格 > 0
  if (!(planId in SUBSCRIPTION_PLANS)) {
    return NextResponse.json({ error: '请选择一个有效的套餐' }, { status: 400 });
  }

  const plan = getPlan(planId);
  const amount = plan.price;

  if (amount <= 0) {
    return NextResponse.json({ error: '这个套餐不需要付费' }, { status: 400 });
  }

  // 已有未完成的同款订单就复用，避免用户反复点「立即购买」攒出一堆待审订单。
  // 必须按本人过滤：和上面 GET 一样，不赌行级权限一直开着——
  // 否则会把别人的待审订单当成自己的返回回来
  const supabase = await getServerSupabase();
  const { data: existing } = await supabase
    .from('payment_orders')
    .select('*')
    .eq('user_id', guard.userId!)
    .eq('plan_id', planId)
    .eq('billing_cycle', cycle)
    .in('status', ['pending', 'reviewing'])
    .order('created_at', { ascending: false })
    .limit(1);

  if (existing && existing.length > 0) {
    return NextResponse.json({ ...existing[0], reused: true });
  }

  const { data, error } = await supabase
    .from('payment_orders')
    .insert({
      user_id: guard.userId!,
      plan_id: planId,
      plan_name: plan.name,
      amount,
      billing_cycle: cycle,
      payment_method: method,
      status: 'pending',
    })
    .select()
    .single();

  if (error) {
    const missing = /schema cache|does not exist/i.test(error.message);
    console.error('[orders] 下单失败:', error.message);
    return NextResponse.json(
      {
        error: missing
          ? '订单功能暂时不可用，请稍后再试，还不行就刷新页面或联系客服'
          : '下单失败：' + error.message,
      },
      { status: missing ? 503 : 500 }
    );
  }

  return NextResponse.json(data);
}

/**
 * 次数包下单。销售入口关闭时直接拒绝（COUNT_PACK_SALES_ENABLED = false）。
 * 价格、次数、限购都由服务端配置决定，前端传来的价格一律不采信。
 */
async function createCountPackOrder(userId: string, packId: string, method: 'wechat' | 'alipay') {
  const block = countPackPurchaseBlock(packId);
  if (block) {
    return NextResponse.json({ error: block, code: 'COUNT_PACK_CLOSED' }, { status: 403 });
  }
  const pack = countPackById(packId)!;

  let bought: number;
  try {
    bought = pack.maxPurchasesPerAccount === null ? 0 : await countApprovedPackOrders(userId, packId);
  } catch {
    return NextResponse.json({ error: '次数包限购暂时无法确认，稍后再试' }, { status: 503 });
  }
  if (pack.maxPurchasesPerAccount !== null && bought >= pack.maxPurchasesPerAccount) {
    return NextResponse.json({ error: `这个次数包每个账号最多购买 ${pack.maxPurchasesPerAccount} 次`, code: 'COUNT_PACK_LIMIT' }, { status: 403 });
  }

  const supabase = await getServerSupabase();
  // 已有未完成的同款订单就复用，和会员订单一样
  const { data: existing } = await supabase
    .from('payment_orders')
    .select('*')
    .eq('user_id', userId)
    .eq('plan_id', packId)
    .in('status', ['pending', 'reviewing'])
    .order('created_at', { ascending: false })
    .limit(1);
  if (existing && existing.length > 0) {
    return NextResponse.json({ ...existing[0], reused: true });
  }

  const { data, error } = await supabase
    .from('payment_orders')
    .insert({
      user_id: userId,
      plan_id: packId,
      plan_name: pack.name,
      amount: pack.price,
      billing_cycle: 'pack',
      payment_method: method,
      status: 'pending',
    })
    .select()
    .single();
  if (error) {
    console.error('[orders] 次数包下单失败:', error.message);
    return NextResponse.json({ error: '下单失败，稍后再试' }, { status: 500 });
  }
  return NextResponse.json(data);
}

/** 补传转账凭证。只允许改自己的、且只在还没审的阶段 */
export async function PATCH(request: Request) {
  const guard = await requireUser();
  if (!guard.ok) return guard.response!;

  const { orderId, proofPath, paymentMethod } = await request.json();
  if (!orderId || !proofPath) {
    return NextResponse.json({ error: '缺少订单或凭证' }, { status: 400 });
  }

  /*
   * 凭证路径必须落在这个用户自己的目录下。
   * 不校验的话，用户可以把别人目录里的文件路径填进自己的订单，
   * 借别人的转账截图过审。存储桶的 RLS 管得住「谁能传」，
   * 管不住「订单里填谁的路径」。
   */
  if (!String(proofPath).startsWith(`${guard.userId}/`)) {
    return NextResponse.json({ error: '凭证路径不合法' }, { status: 400 });
  }

  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from('payment_orders')
    .update({
      proof_image_url: proofPath,
      proof_uploaded_at: new Date().toISOString(),
      status: 'reviewing',
      ...(paymentMethod ? { payment_method: paymentMethod } : {}),
    })
    .eq('id', orderId)
    .eq('user_id', guard.userId!)
    .in('status', ['pending', 'reviewing'])
    .select()
    .maybeSingle();

  if (error) {
    console.error('[orders] 上传凭证失败:', error.message);
    return NextResponse.json({ error: '提交失败：' + error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: '订单不存在或已审核，无法再改' }, { status: 404 });
  }

  return NextResponse.json(data);
}
