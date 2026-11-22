import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/api-guard';
import { getServiceSupabase } from '@/lib/admin-auth';
import { loadAccountUpdates } from '@/lib/account-updates-load';
import { mergeUpdates } from '@/lib/planning-inventory';
import { applyCuration, applyCurationOp, deletedCount, libraryView, parseCurationOp } from '@/lib/planning-curation';
import { libraryGaps, loadLibraryBase, saveCuration } from '@/lib/planning-seed-server';
import { readJsonBody } from '@/lib/read-body';

export const dynamic = 'force-dynamic';

/**
 * 素材库（lib/planning-curation）：创作方向、内容规划用的素材盘点，编导能看、能改。
 *   GET   ?profileId=                         盘点 + 近况 + 编导改动叠好的清单、素材缺口
 *   POST  {profileId, op, ...}                增（add）、改（edit）、删（delete）、不要用（block）、恢复删掉的（restore）
 * 只能读写自己的档案。读不到盘点时给程序按档案拆的一版，不调模型。
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 自己的档案全文；不是自己的返回 null */
async function ownProfile(userId: string, profileId: string): Promise<Record<string, unknown> | null> {
  if (!UUID.test(profileId)) return null;
  const { data } = await getServiceSupabase().from('user_profiles').select('*').eq('id', profileId).eq('user_id', userId).maybeSingle();
  return (data as Record<string, unknown> | null) ?? null;
}

const notReady = (message?: string) => /planning_inventories|curation|relation|does not exist|schema cache|column/i.test(message ?? '');

async function snapshot(userId: string, profileId: string, profile: Record<string, unknown>) {
  const db = getServiceSupabase();
  const [lib, updates] = await Promise.all([loadLibraryBase(db, userId, profileId, profile), loadAccountUpdates(db, userId, profileId)]);
  const effective = applyCuration(mergeUpdates(lib.base, updates).inventory, lib.curation);
  const view = libraryView(lib.base, updates, lib.curation);
  return {
    lib,
    view,
    body: {
      groups: view,
      gaps: libraryGaps(effective),
      deleted: deletedCount(lib.curation),
      fresh: lib.fresh,
      editable: lib.curationReady,
    },
  };
}

export async function GET(request: Request) {
  const guard = await requireUser();
  if (!guard.ok) return guard.response!;
  const profileId = new URL(request.url).searchParams.get('profileId') ?? '';
  const profile = await ownProfile(guard.userId!, profileId);
  if (!profile) return NextResponse.json({ error: '没有找到这个档案' }, { status: 404 });
  return NextResponse.json((await snapshot(guard.userId!, profileId, profile)).body);
}

export async function POST(request: Request) {
  const guard = await requireUser();
  if (!guard.ok) return guard.response!;
  let body: Record<string, unknown>;
  try { body = await readJsonBody(request, guard.userId); } catch { return NextResponse.json({ error: '请求格式不正确' }, { status: 400 }); }
  const profileId = typeof body.profileId === 'string' ? body.profileId : '';
  const profile = await ownProfile(guard.userId!, profileId);
  if (!profile) return NextResponse.json({ error: '没有找到这个档案' }, { status: 404 });
  const op = parseCurationOp(body);
  if ('error' in op) return NextResponse.json({ error: op.error }, { status: 400 });
  const { lib, view } = await snapshot(guard.userId!, profileId, profile);
  if (!lib.curationReady) return NextResponse.json({ error: '素材库暂时只能看、不能改，请稍后再试或联系客服' }, { status: 503 });
  const next = applyCurationOp(lib.curation, op, view);
  if ('error' in next) return NextResponse.json({ error: next.error }, { status: 400 });
  const saved = await saveCuration(getServiceSupabase(), guard.userId!, profileId, profile, next, lib.exists);
  if (!saved.ok) {
    console.error('[planning-inventory] 保存失败', saved.message?.slice(0, 120));
    return NextResponse.json({ error: notReady(saved.message) ? '素材库暂时只能看、不能改，请稍后再试或联系客服' : '保存失败，请重试' }, { status: notReady(saved.message) ? 503 : 500 });
  }
  return NextResponse.json((await snapshot(guard.userId!, profileId, profile)).body);
}
