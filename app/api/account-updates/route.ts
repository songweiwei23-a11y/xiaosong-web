import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/api-guard';
import { getServiceSupabase } from '@/lib/admin-auth';
import { parseUpdateInput, UPDATE_MAX_ACTIVE } from '@/lib/account-updates';
import { loadAccountUpdates } from '@/lib/account-updates-load';
import { readJsonBody } from '@/lib/read-body';

export const dynamic = 'force-dynamic';

/**
 * 账号近况（lib/account-updates）。
 *   GET    ?profileId=          这个档案还在有效期内的近况
 *   POST   {profileId, kind, status, content, ttlDays}   记一条
 *   DELETE ?profileId=&id=      删一条
 * 只能读写自己的档案。
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function owns(userId: string, profileId: string): Promise<boolean> {
  if (!UUID.test(profileId)) return false;
  const { data } = await getServiceSupabase().from('user_profiles').select('id').eq('id', profileId).eq('user_id', userId).maybeSingle();
  return !!data;
}

const notReady = (message?: string) => /account_updates|relation|does not exist|schema cache/i.test(message ?? '');

export async function GET(request: Request) {
  const guard = await requireUser();
  if (!guard.ok) return guard.response!;
  const profileId = new URL(request.url).searchParams.get('profileId') ?? '';
  if (!(await owns(guard.userId!, profileId))) return NextResponse.json({ error: '没有找到这个档案' }, { status: 404 });
  return NextResponse.json({ updates: await loadAccountUpdates(getServiceSupabase(), guard.userId!, profileId) });
}

export async function POST(request: Request) {
  const guard = await requireUser();
  if (!guard.ok) return guard.response!;
  let body: Record<string, unknown>;
  try { body = await readJsonBody(request, guard.userId); } catch { return NextResponse.json({ error: '请求格式不正确' }, { status: 400 }); }
  const profileId = typeof body.profileId === 'string' ? body.profileId : '';
  if (!(await owns(guard.userId!, profileId))) return NextResponse.json({ error: '没有找到这个档案' }, { status: 404 });
  const parsed = parseUpdateInput(body);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const db = getServiceSupabase();
  const current = await loadAccountUpdates(db, guard.userId!, profileId);
  if (current.length >= UPDATE_MAX_ACTIVE) return NextResponse.json({ error: `近况最多 ${UPDATE_MAX_ACTIVE} 条，先删掉过时的` }, { status: 400 });
  const { error } = await db.from('account_updates').insert({ user_id: guard.userId!, profile_id: profileId, ...parsed });
  if (error) {
    console.error('[account-updates] 保存失败', error.code);
    return NextResponse.json({ error: notReady(error.message) ? '账号近况暂时用不了，请稍后再试或联系客服' : '保存失败，请重试' }, { status: 500 });
  }
  return NextResponse.json({ updates: await loadAccountUpdates(db, guard.userId!, profileId) });
}

export async function DELETE(request: Request) {
  const guard = await requireUser();
  if (!guard.ok) return guard.response!;
  const url = new URL(request.url);
  const profileId = url.searchParams.get('profileId') ?? '';
  const id = url.searchParams.get('id') ?? '';
  if (!(await owns(guard.userId!, profileId)) || !UUID.test(id)) return NextResponse.json({ error: '没有找到这条近况' }, { status: 404 });
  const db = getServiceSupabase();
  const { error } = await db.from('account_updates').delete().eq('id', id).eq('user_id', guard.userId!).eq('profile_id', profileId);
  if (error) return NextResponse.json({ error: '删除失败，请重试' }, { status: 500 });
  return NextResponse.json({ updates: await loadAccountUpdates(db, guard.userId!, profileId) });
}
