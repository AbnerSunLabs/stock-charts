import type {
  FamilyAssetHistoryRow,
  FamilyBalanceSnapshot,
  FamilyLedgerItem,
  FamilyMember,
  FamilyMemberRole,
  FamilyMentalAccount,
  FourPot,
  InsurancePolicy,
  LedgerCategory,
  LedgerSide,
  PolicyStatus,
  PolicyType,
} from '@/types/family-finance';
import { parseMoney } from '@/lib/family-finance/aggregates';
import { isValidMentalAccountPriority } from '@/lib/family-finance/mental-account';

const MEMBER_ROLES: ReadonlySet<string> = new Set([
  'self',
  'spouse',
  'child',
  'other',
]);
const LEDGER_SIDES: ReadonlySet<string> = new Set(['asset', 'liability']);
const LEDGER_CATEGORIES: ReadonlySet<string> = new Set([
  'cash',
  'deposit',
  'investment',
  'property',
  'vehicle',
  'other_asset',
  'mortgage',
  'consumer_loan',
  'credit_card',
  'other_liability',
]);
const FOUR_POTS: ReadonlySet<string> = new Set([
  'liquid',
  'stable',
  'long_term',
  'insurance',
]);
const STRUCTURE_POTS: ReadonlySet<string> = new Set([
  'liquid',
  'stable',
  'long_term',
]);
const POLICY_TYPES: ReadonlySet<string> = new Set([
  'life',
  'critical_illness',
  'medical',
  'accident',
  'property',
  'other',
]);
const POLICY_STATUSES: ReadonlySet<string> = new Set([
  'active',
  'lapsed',
  'pending',
]);

function assertEnum<T extends string>(
  value: unknown,
  allowed: ReadonlySet<string>,
  label: string
): T {
  const str = String(value);
  if (!allowed.has(str)) {
    throw new Error(`${label}枚举非法: ${str}`);
  }
  return str as T;
}

export function mapMember(row: Record<string, unknown>): FamilyMember {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    role: assertEnum<FamilyMemberRole>(row.role, MEMBER_ROLES, '成员角色'),
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapLedgerItem(row: Record<string, unknown>): FamilyLedgerItem {
  const fourPot =
    row.four_pot == null
      ? null
      : assertEnum<FourPot>(row.four_pot, FOUR_POTS, '四笔钱分类');

  return {
    id: String(row.id),
    userId: String(row.user_id),
    memberId: row.member_id ? String(row.member_id) : null,
    side: assertEnum<LedgerSide>(row.side, LEDGER_SIDES, '收支方向'),
    category: assertEnum<LedgerCategory>(
      row.category,
      LEDGER_CATEGORIES,
      '账目分类'
    ),
    name: String(row.name),
    amount: parseMoney(row.amount as string | number),
    currency: 'CNY',
    fourPot,
    note: row.note ? String(row.note) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapPolicy(row: Record<string, unknown>): InsurancePolicy {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    memberId: String(row.member_id),
    policyType: assertEnum<PolicyType>(row.policy_type, POLICY_TYPES, '险种'),
    insurer: row.insurer ? String(row.insurer) : null,
    name: String(row.name),
    coverageAmount: parseMoney(row.coverage_amount as string | number),
    annualPremium: parseMoney(row.annual_premium as string | number),
    status: assertEnum<PolicyStatus>(row.status, POLICY_STATUSES, '保单状态'),
    startDate: row.start_date ? String(row.start_date) : null,
    endDate: row.end_date ? String(row.end_date) : null,
    note: row.note ? String(row.note) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapBalanceSnapshot(
  row: Record<string, unknown>
): FamilyBalanceSnapshot {
  return {
    date: String(row.as_of_date),
    totalAssets: parseMoney(row.total_assets as string | number),
    totalLiabilities: parseMoney(row.total_liabilities as string | number),
    netWorth: parseMoney(row.net_worth as string | number),
  };
}

export function mapAssetHistoryRow(
  row: Record<string, unknown>
): FamilyAssetHistoryRow {
  return {
    date: String(row.as_of_date),
    memberId: String(row.member_id),
    memberName: String(row.member_name),
    sortOrder: Number(row.sort_order ?? 0),
    fourPot: assertEnum<FamilyAssetHistoryRow['fourPot']>(
      row.four_pot,
      STRUCTURE_POTS,
      '历史资产四笔钱'
    ),
    potOrder: Number(row.pot_order ?? 0),
    totalAssets: parseMoney(row.total_assets as string | number),
  };
}

export function mapMentalAccount(
  row: Record<string, unknown>,
  ledgerItemIds: string[]
): FamilyMentalAccount {
  const priority = String(row.priority);
  if (!isValidMentalAccountPriority(priority)) {
    throw new Error(`心理账户优先级非法: ${priority}`);
  }
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    targetAmount: parseMoney(row.target_amount as string | number),
    priority,
    startDate: String(row.start_date).slice(0, 10),
    targetDate: String(row.target_date).slice(0, 10),
    ledgerItemIds,
    showLinkedAccounts: row.show_linked_accounts !== false,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
