import type { SupabaseClient } from '@supabase/supabase-js';
import type { FamilyMember, FamilyMemberRole } from '@/types/family-finance';
import { requireAuthenticatedUserId } from '@/lib/supabase/repository-helpers';
import { mapMember } from './mappers';

/** 同页并发（如 React Strict Mode 双挂载）合并为一次 ensureSelf。 */
const ensureSelfInflight = new Map<string, Promise<FamilyMember>>();

async function ensureSelfMemberOnce(
  client: SupabaseClient,
  userId: string,
  defaultName: string
): Promise<FamilyMember> {
  const { data: existing, error: listError } = await client
    .from('family_members')
    .select('*')
    .eq('user_id', userId)
    .eq('role', 'self')
    .order('created_at', { ascending: true })
    .limit(1);

  if (listError) throw new Error(listError.message);
  if (existing && existing.length > 0) return mapMember(existing[0]);

  const { data, error } = await client
    .from('family_members')
    .insert({
      user_id: userId,
      name: defaultName,
      role: 'self',
      sort_order: 0,
    })
    .select('*')
    .single();

  // 唯一索引冲突：另一并发请求已插入，回读即可
  if (error) {
    if (error.code === '23505') {
      const { data: raced, error: racedError } = await client
        .from('family_members')
        .select('*')
        .eq('user_id', userId)
        .eq('role', 'self')
        .order('created_at', { ascending: true })
        .limit(1);
      if (racedError) throw new Error(racedError.message);
      if (raced && raced.length > 0) return mapMember(raced[0]);
    }
    throw new Error(error.message);
  }
  return mapMember(data);
}

/** 幂等确保存在 role=self 的成员。 */
export async function ensureSelfMember(
  client: SupabaseClient,
  defaultName = '我'
): Promise<FamilyMember> {
  const userId = await requireAuthenticatedUserId(client, '未登录');
  const inflight = ensureSelfInflight.get(userId);
  if (inflight) return inflight;

  const promise = ensureSelfMemberOnce(client, userId, defaultName).finally(
    () => {
      ensureSelfInflight.delete(userId);
    }
  );
  ensureSelfInflight.set(userId, promise);
  return promise;
}

export async function listMembers(
  client: SupabaseClient
): Promise<FamilyMember[]> {
  const { data, error } = await client
    .from('family_members')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapMember);
}

export async function createMember(
  client: SupabaseClient,
  input: {
    name: string;
    role: Exclude<FamilyMemberRole, 'self'>;
  }
): Promise<FamilyMember> {
  const userId = await requireAuthenticatedUserId(client, '未登录');
  const { data, error } = await client
    .from('family_members')
    .insert({
      user_id: userId,
      name: input.name.trim(),
      role: input.role,
      sort_order: 10,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return mapMember(data);
}

export async function renameMember(
  client: SupabaseClient,
  id: string,
  name: string
): Promise<FamilyMember> {
  const { data, error } = await client
    .from('family_members')
    .update({ name: name.trim(), updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return mapMember(data);
}

export async function deleteMember(
  client: SupabaseClient,
  id: string
): Promise<void> {
  const { error } = await client.from('family_members').delete().eq('id', id);
  if (error) {
    if (error.code === '23503') {
      throw new Error('仍有资产条目/保单引用该成员，请先改挂或删除相关记录');
    }
    throw new Error(error.message);
  }
}
