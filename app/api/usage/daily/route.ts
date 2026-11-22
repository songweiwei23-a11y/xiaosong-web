import { requireUser } from '@/lib/api-guard';
import { getServiceSupabase } from '@/lib/admin-auth';
import { monthStartShanghai } from '@/lib/usage-month';

export const dynamic = 'force-dynamic';

/**
 * 本月每天生成了几次（界面还原阶段 3，2026-11-23 产品方拍板第 5 条）。
 *
 * 首页「本月已用」数据卡的迷你折线用。和 /api/quota/check 的「本月已用」同一个口径：
 * 读 usage_events（每次成功生成记一条、只增不删），按北京时间的日期分组；表没建时退回数生成记录。
 * 只读、只看自己的、只返回每天的次数。
 */
const DAY = 86_400_000;

export async function GET() {
  const guard = await requireUser();
  if (!guard.ok) return guard.response!;
  const headers = { 'Cache-Control': 'private, no-store' };
  const since = monthStartShanghai();
  const db = getServiceSupabase();
  const read = async (table: 'usage_events' | 'script_history') => {
    const rows: { created_at: string }[] = [];
    // 一个月的量不大，按页取完；最多 20 页（2 万次）兜底
    for (let page = 0; page < 20; page++) {
      const { data, error } = await db.from(table).select('created_at')
        .eq('user_id', guard.userId!).gte('created_at', since.toISOString())
        .order('created_at', { ascending: true }).range(page * 1000, page * 1000 + 999);
      if (error) return null;
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    return rows;
  };
  try {
    const rows = (await read('usage_events')) ?? (await read('script_history')) ?? [];
    const start = since.getTime();
    // since 是北京时间本月 1 号 0 点，按 24 小时一格切，格子就是北京时间的日期
    const today = Math.floor((Date.now() - start) / DAY);
    const days = Array.from({ length: Math.max(1, today + 1) }, () => 0);
    for (const r of rows) {
      const i = Math.floor((Date.parse(r.created_at) - start) / DAY);
      if (i >= 0 && i < days.length) days[i] += 1;
    }
    return Response.json({ days }, { headers });
  } catch {
    return Response.json({ days: [], unavailable: true }, { headers });
  }
}
