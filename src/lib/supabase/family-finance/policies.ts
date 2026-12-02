import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  InsurancePolicy,
  PolicyStatus,
  PolicyType,
} from '@/types/family-finance';
import { parseMoney } from '@/lib/family-finance/aggregates';
import { requireAuthenticatedUserId } from '@/lib/supabase/repository-helpers';
import { mapPolicy } from './mappers';

export interface UpsertPolicyInput {
  id?: string;
  memberId: string;
  policyType: PolicyType;
  name: string;
  insurer?: string | null;
  coverageAmount: number;
  annualPremium: number;
  status: PolicyStatus;
  startDate?: string | null;
  endDate?: string | null;
  note?: string | null;
}

export async function listPolicies(
  client: SupabaseClient
): Promise<InsurancePolicy[]> {
  const { data, error } = await client
    .from('insurance_policies')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapPolicy);
}

export async function upsertPolicy(
  client: SupabaseClient,
  input: UpsertPolicyInput
): Promise<InsurancePolicy> {
  const userId = await requireAuthenticatedUserId(client, '未登录');
  const payload: Record<string, unknown> = {
    user_id: userId,
    member_id: input.memberId,
    policy_type: input.policyType,
    name: input.name.trim(),
    insurer: input.insurer ?? null,
    coverage_amount: parseMoney(input.coverageAmount),
    annual_premium: parseMoney(input.annualPremium),
    status: input.status,
    note: input.note ?? null,
    updated_at: new Date().toISOString(),
  };

  // 新建时补齐 nullable 列；更新时只覆盖调用方明确提供的日期，
  // 避免不展示日期的编辑界面悄然清空历史数据。
  if (!input.id || input.startDate !== undefined) {
    payload.start_date = input.startDate || null;
  }
  if (!input.id || input.endDate !== undefined) {
    payload.end_date = input.endDate || null;
  }

  if (input.id) {
    const { data, error } = await client
      .from('insurance_policies')
      .update(payload)
      .eq('id', input.id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return mapPolicy(data);
  }

  const { data, error } = await client
    .from('insurance_policies')
    .insert(payload)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return mapPolicy(data);
}

export async function deletePolicy(
  client: SupabaseClient,
  id: string
): Promise<void> {
  const { error } = await client
    .from('insurance_policies')
    .delete()
    .eq('id', id);
  if (error) throw new Error(error.message);
}
