/**
 * 账号近况的读写（服务端）。迁移 20261122_account_updates.sql 没执行时，读返回空、不挡生成。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { activeUpdates, readAccountUpdate, UPDATE_MAX_ACTIVE, type AccountUpdate } from './account-updates';

export async function loadAccountUpdates(db: SupabaseClient, userId: string, profileId: string, now = Date.now()): Promise<AccountUpdate[]> {
  try {
    const { data, error } = await db.from('account_updates')
      .select('id,kind,status,content,created_at,expires_at')
      .eq('user_id', userId).eq('profile_id', profileId)
      .gt('expires_at', new Date(now).toISOString())
      .order('created_at', { ascending: false })
      .limit(UPDATE_MAX_ACTIVE);
    if (error || !data) return [];
    return activeUpdates(data.map(readAccountUpdate).filter((u): u is AccountUpdate => !!u), now);
  } catch {
    return [];
  }
}
