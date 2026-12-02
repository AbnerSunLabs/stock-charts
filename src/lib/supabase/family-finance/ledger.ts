import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  FamilyAssetHistoryRow,
  FamilyBalanceSnapshot,
  FamilyLedgerItem,
  FourPot,
  LedgerCategory,
  LedgerSide,
} from '@/types/family-finance';
import { parseMoney } from '@/lib/family-finance/aggregates';
import { computeLedgerTransfer } from '@/lib/family-finance/ledger-transfer';
import { requireAuthenticatedUserId } from '@/lib/supabase/repository-helpers';
import {
  mapAssetHistoryRow,
  mapBalanceSnapshot,
  mapLedgerItem,
} from './mappers';

export interface UpsertLedgerItemInput {
  id?: string;
  side: LedgerSide;
  category: LedgerCategory;
  name: string;
  amount: number;
  memberId: string | null;
  fourPot?: FourPot | null;
  note?: string | null;
}

export async function listLedgerItems(
  client: SupabaseClient
): Promise<FamilyLedgerItem[]> {
  const { data, error } = await client
    .from('family_ledger_items')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapLedgerItem);
}

/** 读取家庭日汇总快照（总资产 / 总负债 / 净资产）。 */
export async function listBalanceSnapshots(
  client: SupabaseClient
): Promise<FamilyBalanceSnapshot[]> {
  const { data, error } = await client
    .from('family_snapshots')
    .select('as_of_date,total_assets,total_liabilities,net_worth')
    .order('as_of_date', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapBalanceSnapshot);
}

/** 读取每位成员按活钱 / 稳钱 / 长钱聚合的每日历史。 */
export async function listAssetHistory(
  client: SupabaseClient
): Promise<FamilyAssetHistoryRow[]> {
  const { data, error } = await client
    .from('family_asset_history')
    .select(
      'as_of_date,member_id,member_name,sort_order,four_pot,pot_order,total_assets'
    )
    .order('as_of_date', { ascending: true })
    .order('sort_order', { ascending: true })
    .order('pot_order', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapAssetHistoryRow);
}

export async function upsertLedgerItem(
  client: SupabaseClient,
  input: UpsertLedgerItemInput
): Promise<FamilyLedgerItem> {
  const userId = await requireAuthenticatedUserId(client, '未登录');
  if (input.side === 'asset' && !input.memberId) {
    throw new Error('资产条目必须选择成员');
  }
  if (input.side === 'liability' && input.memberId) {
    throw new Error('负债条目不归属成员');
  }

  const payload = {
    user_id: userId,
    side: input.side,
    category: input.category,
    name: input.name.trim(),
    amount: parseMoney(input.amount),
    currency: 'CNY',
    member_id: input.side === 'asset' ? input.memberId : null,
    // 四笔钱仅用于资产标签；负债强制清空
    four_pot: input.side === 'asset' ? (input.fourPot ?? null) : null,
    note: input.note ?? null,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data, error } = await client
      .from('family_ledger_items')
      .update(payload)
      .eq('id', input.id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapLedgerItem(data);
  }

  const { data, error } = await client
    .from('family_ledger_items')
    .insert(payload)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return mapLedgerItem(data);
}

export async function deleteLedgerItem(
  client: SupabaseClient,
  id: string
): Promise<void> {
  const { error } = await client
    .from('family_ledger_items')
    .delete()
    .eq('id', id);
  if (error) throw new Error(error.message);
}

/**
 * 将源资产金额转移到目标资产；源余额可为 0，不删除条目。
 * 目标更新失败时会尝试把源金额回滚，避免钱凭空消失。
 */
export async function transferLedgerAmount(
  client: SupabaseClient,
  input: {
    fromId: string;
    toId: string;
    amount: number;
  }
): Promise<{ source: FamilyLedgerItem; target: FamilyLedgerItem }> {
  if (input.fromId === input.toId) {
    throw new Error('不能转移到自身');
  }
  await requireAuthenticatedUserId(client, '未登录');

  const { data, error } = await client
    .from('family_ledger_items')
    .select('*')
    .in('id', [input.fromId, input.toId]);
  if (error) throw new Error(error.message);

  const rows = (data ?? []).map(mapLedgerItem);
  const source = rows.find(r => r.id === input.fromId);
  const target = rows.find(r => r.id === input.toId);
  if (!source || !target) {
    throw new Error('转移条目不存在');
  }
  if (source.side !== 'asset' || target.side !== 'asset') {
    throw new Error('仅支持资产条目之间转移');
  }

  const { sourceAfter, targetAfter } = computeLedgerTransfer({
    sourceAmount: source.amount,
    targetAmount: target.amount,
    transferAmount: input.amount,
  });

  const updatedAt = new Date().toISOString();
  const { data: sourceRow, error: sourceError } = await client
    .from('family_ledger_items')
    .update({ amount: sourceAfter, updated_at: updatedAt })
    .eq('id', input.fromId)
    .eq('amount', source.amount)
    .select('*')
    .maybeSingle();
  if (sourceError) throw new Error(sourceError.message);
  if (!sourceRow) {
    throw new Error('源条目余额已变更，请关闭后重新打开再转移');
  }

  const { data: targetRow, error: targetError } = await client
    .from('family_ledger_items')
    .update({ amount: targetAfter, updated_at: updatedAt })
    .eq('id', input.toId)
    .eq('amount', target.amount)
    .select('*')
    .maybeSingle();
  if (targetError || !targetRow) {
    const { data: rolledBack, error: rollbackError } = await client
      .from('family_ledger_items')
      .update({ amount: source.amount, updated_at: new Date().toISOString() })
      .eq('id', input.fromId)
      .eq('amount', sourceAfter)
      .select('*')
      .maybeSingle();
    if (rollbackError || !rolledBack) {
      throw new Error(
        `目标更新失败且源回滚未确认，请核对两侧余额（${targetError?.message ?? '目标余额已变更'}；回滚：${rollbackError?.message ?? '未匹配到可回滚行'}）`
      );
    }
    throw new Error(
      targetError?.message ?? '目标条目余额已变更，源金额已回滚，请重试'
    );
  }

  return {
    source: mapLedgerItem(sourceRow),
    target: mapLedgerItem(targetRow),
  };
}
