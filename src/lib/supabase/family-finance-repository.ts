import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  FamilyAssetHistoryRow,
  FamilyBalanceSnapshot,
  FamilyLedgerItem,
  FamilyMember,
  FamilyMemberRole,
  FamilyMentalAccount,
  InsurancePolicy,
} from '@/types/family-finance';
import type {
  FamilyMortgagePlan,
  FamilyMortgagePlanPayload,
} from '@/types/family-mortgage';
import {
  getMortgagePlan,
  getMortgagePlanSession,
  upsertMortgagePlan,
  type MortgagePlanSessionResult,
  type UpsertMortgagePlanOptions,
} from './family-finance/mortgage';
import {
  deleteLedgerItem,
  listAssetHistory,
  listBalanceSnapshots,
  listLedgerItems,
  transferLedgerAmount,
  upsertLedgerItem,
  type UpsertLedgerItemInput,
} from './family-finance/ledger';
import {
  createMember,
  deleteMember,
  ensureSelfMember,
  listMembers,
  renameMember,
} from './family-finance/members';
import {
  deleteMentalAccount,
  listMentalAccounts,
  upsertMentalAccount,
  type UpsertMentalAccountInput,
} from './family-finance/mental-accounts';
import {
  deletePolicy,
  listPolicies,
  upsertPolicy,
  type UpsertPolicyInput,
} from './family-finance/policies';

/**
 * 家庭财务 Supabase Repository 门面（活账 + 每日历史 + 成员 + 保单 + 心理账户）。
 * 具体领域读写分别内聚于 ./family-finance/* 子模块，对外保持统一稳定接口。
 */
export class FamilyFinanceRepository {
  constructor(private readonly client: SupabaseClient) {}

  ensureSelfMember(defaultName = '我'): Promise<FamilyMember> {
    return ensureSelfMember(this.client, defaultName);
  }

  listMembers(): Promise<FamilyMember[]> {
    return listMembers(this.client);
  }

  createMember(input: {
    name: string;
    role: Exclude<FamilyMemberRole, 'self'>;
  }): Promise<FamilyMember> {
    return createMember(this.client, input);
  }

  renameMember(id: string, name: string): Promise<FamilyMember> {
    return renameMember(this.client, id, name);
  }

  deleteMember(id: string): Promise<void> {
    return deleteMember(this.client, id);
  }

  listLedgerItems(): Promise<FamilyLedgerItem[]> {
    return listLedgerItems(this.client);
  }

  listBalanceSnapshots(): Promise<FamilyBalanceSnapshot[]> {
    return listBalanceSnapshots(this.client);
  }

  listAssetHistory(): Promise<FamilyAssetHistoryRow[]> {
    return listAssetHistory(this.client);
  }

  upsertLedgerItem(input: UpsertLedgerItemInput): Promise<FamilyLedgerItem> {
    return upsertLedgerItem(this.client, input);
  }

  deleteLedgerItem(id: string): Promise<void> {
    return deleteLedgerItem(this.client, id);
  }

  transferLedgerAmount(input: {
    fromId: string;
    toId: string;
    amount: number;
  }): Promise<{ source: FamilyLedgerItem; target: FamilyLedgerItem }> {
    return transferLedgerAmount(this.client, input);
  }

  listPolicies(): Promise<InsurancePolicy[]> {
    return listPolicies(this.client);
  }

  upsertPolicy(input: UpsertPolicyInput): Promise<InsurancePolicy> {
    return upsertPolicy(this.client, input);
  }

  deletePolicy(id: string): Promise<void> {
    return deletePolicy(this.client, id);
  }

  listMentalAccounts(): Promise<FamilyMentalAccount[]> {
    return listMentalAccounts(this.client);
  }

  upsertMentalAccount(
    input: UpsertMentalAccountInput
  ): Promise<FamilyMentalAccount> {
    return upsertMentalAccount(this.client, input);
  }

  deleteMentalAccount(id: string): Promise<void> {
    return deleteMentalAccount(this.client, id);
  }

  getMortgagePlan(): Promise<FamilyMortgagePlan | null> {
    return getMortgagePlan(this.client);
  }

  getMortgagePlanSession(): Promise<MortgagePlanSessionResult> {
    return getMortgagePlanSession(this.client);
  }

  upsertMortgagePlan(
    payload: FamilyMortgagePlanPayload,
    options?: UpsertMortgagePlanOptions
  ): Promise<FamilyMortgagePlan> {
    return upsertMortgagePlan(this.client, payload, options);
  }
}
