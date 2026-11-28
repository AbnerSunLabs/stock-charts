/**
 * 资产条目间金额转移（纯函数）。
 */

import type { FamilyLedgerItem, FamilyMember } from '@/types/family-finance';
import { roundMoney } from '@/lib/family-finance/aggregates';
import { formatCny, type FormatCnyOptions } from '@/lib/family-finance/format';

export interface LedgerTransferResult {
  sourceAfter: number;
  targetAfter: number;
}

/**
 * 校验并计算转移后两侧余额；源余额可为 0（不删除条目）。
 */
export function computeLedgerTransfer(params: {
  sourceAmount: number;
  targetAmount: number;
  transferAmount: number;
}): LedgerTransferResult {
  const sourceAmount = roundMoney(params.sourceAmount);
  const targetAmount = roundMoney(params.targetAmount);
  const transferAmount = roundMoney(params.transferAmount);

  if (!(transferAmount > 0)) {
    throw new Error('转移金额必须大于 0');
  }
  if (transferAmount > sourceAmount) {
    throw new Error('转移金额不能超过当前余额');
  }

  return {
    sourceAfter: roundMoney(sourceAmount - transferAmount),
    targetAfter: roundMoney(targetAmount + transferAmount),
  };
}

/**
 * 转移目标下拉文案：名称 · 成员 · 金额。
 * @param options.visible 为 false 时金额替换为掩码（金额显隐开关透传，防止下拉击穿）
 */
export function formatTransferTargetLabel(
  item: FamilyLedgerItem,
  memberNameById: Map<string, string>,
  options?: FormatCnyOptions
): string {
  const memberName =
    item.memberId != null ? (memberNameById.get(item.memberId) ?? '未知成员') : '—';
  return `${item.name} · ${memberName} · ${formatCny(item.amount, options)}`;
}

/**
 * 可选转移目标：其他资产条目（含金额 0），排除源条目。
 * @param params.visible 为 false 时选项金额打码（默认 true，保持纯函数兼容）
 */
export function listTransferTargetOptions(params: {
  items: FamilyLedgerItem[];
  members: FamilyMember[];
  sourceId: string;
  visible?: boolean;
}): Array<{ value: string; label: string }> {
  const { items, members, sourceId, visible } = params;
  const memberNameById = new Map(members.map(m => [m.id, m.name]));

  return items
    .filter(item => item.side === 'asset' && item.id !== sourceId)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
    .map(item => ({
      value: item.id,
      label: formatTransferTargetLabel(item, memberNameById, {
        visible: visible ?? true,
      }),
    }));
}
