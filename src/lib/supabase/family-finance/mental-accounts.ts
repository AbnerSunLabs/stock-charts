import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  FamilyMentalAccount,
  MentalAccountPriority,
} from '@/types/family-finance';
import { parseMoney } from '@/lib/family-finance/aggregates';
import {
  assertMentalAccountDateRange,
  isValidMentalAccountPriority,
} from '@/lib/family-finance/mental-account';
import { requireAuthenticatedUserId } from '@/lib/supabase/repository-helpers';
import { mapMentalAccount } from './mappers';

export interface UpsertMentalAccountInput {
  id?: string;
  name: string;
  targetAmount: number;
  priority: MentalAccountPriority;
  startDate: string;
  targetDate: string;
  ledgerItemIds: string[];
  showLinkedAccounts: boolean;
}

/** 列出心理账户（并行拉取账户与关联表）。 */
export async function listMentalAccounts(
  client: SupabaseClient
): Promise<FamilyMentalAccount[]> {
  const [accountsRes, linksRes] = await Promise.all([
    client
      .from('family_mental_accounts')
      .select('*')
      .order('priority', { ascending: true })
      .order('target_date', { ascending: true }),
    client
      .from('family_mental_account_links')
      .select('mental_account_id, ledger_item_id'),
  ]);

  if (accountsRes.error) throw new Error(accountsRes.error.message);
  if (linksRes.error) throw new Error(linksRes.error.message);

  const idsByAccount = new Map<string, string[]>();
  for (const row of linksRes.data ?? []) {
    const accountId = String(row.mental_account_id);
    const list = idsByAccount.get(accountId) ?? [];
    list.push(String(row.ledger_item_id));
    idsByAccount.set(accountId, list);
  }

  return (accountsRes.data ?? []).map(row =>
    mapMentalAccount(row, idsByAccount.get(String(row.id)) ?? [])
  );
}

/** 校验关联账目均为活钱/稳钱/长钱，且未被其他心理账户占用。 */
async function assertStructurePotExclusiveIds(
  client: SupabaseClient,
  uniqueIds: string[],
  editingAccountId: string | undefined
): Promise<void> {
  const [ledgerRes, occupiedRes] = await Promise.all([
    client
      .from('family_ledger_items')
      .select('id, side, four_pot')
      .in('id', uniqueIds),
    client
      .from('family_mental_account_links')
      .select('ledger_item_id, mental_account_id')
      .in('ledger_item_id', uniqueIds),
  ]);

  if (ledgerRes.error) throw new Error(ledgerRes.error.message);
  if ((ledgerRes.data ?? []).length !== uniqueIds.length) {
    throw new Error('部分关联账目不存在');
  }
  for (const row of ledgerRes.data ?? []) {
    const pot = row.four_pot as string | null;
    if (
      row.side !== 'asset' ||
      (pot !== 'liquid' && pot !== 'stable' && pot !== 'long_term')
    ) {
      throw new Error('只能关联标注为活钱、稳钱或长钱的资产账目');
    }
  }

  if (occupiedRes.error) throw new Error(occupiedRes.error.message);
  for (const link of occupiedRes.data ?? []) {
    if (editingAccountId && String(link.mental_account_id) === editingAccountId) {
      continue;
    }
    throw new Error('部分账目已被其他心理账户关联');
  }
}

/** 写入心理账户主表，返回保存后的行。 */
async function saveMentalAccountRow(
  client: SupabaseClient,
  input: {
    id?: string;
    userId: string;
    name: string;
    targetAmount: number;
    priority: MentalAccountPriority;
    startDate: string;
    targetDate: string;
    showLinkedAccounts: boolean;
  }
): Promise<Record<string, unknown>> {
  const payload = {
    user_id: input.userId,
    name: input.name,
    target_amount: parseMoney(input.targetAmount),
    priority: input.priority,
    start_date: input.startDate,
    target_date: input.targetDate,
    show_linked_accounts: input.showLinkedAccounts,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data, error } = await client
      .from('family_mental_accounts')
      .update(payload)
      .eq('id', input.id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data;
  }

  const { data, error } = await client
    .from('family_mental_accounts')
    .insert(payload)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

/** 差量同步关联：只删移除项、只插新增项。 */
async function syncMentalAccountLinks(
  client: SupabaseClient,
  accountId: string,
  userId: string,
  nextIds: string[]
): Promise<void> {
  const { data: existing, error: listError } = await client
    .from('family_mental_account_links')
    .select('ledger_item_id')
    .eq('mental_account_id', accountId);
  if (listError) throw new Error(listError.message);

  const current = new Set((existing ?? []).map(r => String(r.ledger_item_id)));
  const desired = new Set(nextIds);
  const toRemove = Array.from(current).filter(id => !desired.has(id));
  const toAdd = Array.from(desired).filter(id => !current.has(id));

  if (toRemove.length > 0) {
    const { error } = await client
      .from('family_mental_account_links')
      .delete()
      .eq('mental_account_id', accountId)
      .in('ledger_item_id', toRemove);
    if (error) throw new Error(error.message);
  }

  if (toAdd.length > 0) {
    const { error } = await client.from('family_mental_account_links').insert(
      toAdd.map(ledgerItemId => ({
        mental_account_id: accountId,
        ledger_item_id: ledgerItemId,
        user_id: userId,
      }))
    );
    if (error) {
      if (error.code === '23505') {
        throw new Error('部分账目已被其他心理账户关联');
      }
      throw new Error(error.message);
    }
  }
}

/**
 * 创建或更新心理账户，并差量同步关联账目（活钱 / 稳钱 / 长钱）。
 * 新建若 links 失败会回滚删除账户，避免孤儿记录。
 */
export async function upsertMentalAccount(
  client: SupabaseClient,
  input: UpsertMentalAccountInput
): Promise<FamilyMentalAccount> {
  const userId = await requireAuthenticatedUserId(client, '未登录');
  const name = input.name.trim();
  if (!name || name.length > 32) {
    throw new Error('名称必填且不超过 32 字');
  }
  if (!(input.targetAmount > 0)) {
    throw new Error('预期目标必须大于 0');
  }
  if (!isValidMentalAccountPriority(input.priority)) {
    throw new Error('请选择优先级');
  }
  assertMentalAccountDateRange(input.startDate, input.targetDate);
  if (input.ledgerItemIds.length === 0) {
    throw new Error('请至少关联一笔账目');
  }

  const uniqueIds = Array.from(new Set(input.ledgerItemIds));
  await assertStructurePotExclusiveIds(client, uniqueIds, input.id);

  const isCreate = !input.id;
  const savedRow = await saveMentalAccountRow(client, {
    id: input.id,
    userId,
    name,
    targetAmount: input.targetAmount,
    priority: input.priority,
    startDate: input.startDate,
    targetDate: input.targetDate,
    showLinkedAccounts: input.showLinkedAccounts,
  });
  const accountId = String(savedRow.id);

  try {
    await syncMentalAccountLinks(client, accountId, userId, uniqueIds);
  } catch (e) {
    if (isCreate) {
      await client.from('family_mental_accounts').delete().eq('id', accountId);
    }
    throw e;
  }

  return mapMentalAccount(savedRow, uniqueIds);
}

export async function deleteMentalAccount(
  client: SupabaseClient,
  id: string
): Promise<void> {
  const { error } = await client
    .from('family_mental_accounts')
    .delete()
    .eq('id', id);
  if (error) throw new Error(error.message);
}
