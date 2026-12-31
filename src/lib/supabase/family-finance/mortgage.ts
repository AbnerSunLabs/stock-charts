/**
 * 家庭房贷计算方案 Supabase 持久化读写（单用户唯一主方案，基于 user_id 原子 UPSERT）。
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  FamilyMortgagePlan,
  FamilyMortgagePlanPayload,
  LoanMode,
  LoanTrackKind,
  MortgagePrepayment,
  MortgageRateChange,
  MortgageTrackConfig,
  PrepaymentSource,
  PrepaymentStrategy,
  RepaymentMethod,
} from '@/types/family-mortgage';
import {
  createDefaultMortgagePlanPayload,
  MORTGAGE_SCHEMA_VERSION,
  validateMortgagePlanPayload,
} from '@/lib/family-finance/mortgage-engine';
import { isValidISODate } from '@/lib/family-finance/mortgage-date';
import {
  mapPostgrestError,
  requireAuthenticatedUserId,
} from '@/lib/supabase/repository-helpers';

const TABLE_NAME = 'family_mortgage_plans';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseLoanMode(value: unknown): LoanMode {
  if (value === 'combo' || value === 'commercial' || value === 'provident') {
    return value;
  }
  return 'combo';
}

function parseMethod(value: unknown, fallback: RepaymentMethod): RepaymentMethod {
  return value === 'equal_payment' || value === 'equal_principal'
    ? value
    : fallback;
}

function parseTrackKind(value: unknown): LoanTrackKind | null {
  return value === 'commercial' || value === 'provident' ? value : null;
}

function parseStrategy(value: unknown): PrepaymentStrategy {
  return value === 'shorten_term' ? 'shorten_term' : 'reduce_payment';
}

function parseSource(value: unknown): PrepaymentSource {
  return value === 'planned' ? 'planned' : 'history';
}

function parseTrackConfig(
  raw: unknown,
  fallback: MortgageTrackConfig
): MortgageTrackConfig {
  if (!isRecord(raw)) return { ...fallback };
  const principalWan = Number(raw.principalWan);
  const years = Number(raw.years);
  const ratePct = Number(raw.ratePct);
  const firstPaymentDate =
    typeof raw.firstPaymentDate === 'string' && isValidISODate(raw.firstPaymentDate)
      ? raw.firstPaymentDate
      : fallback.firstPaymentDate;
  return {
    principalWan:
      Number.isFinite(principalWan) && principalWan > 0 && principalWan <= 5000
        ? principalWan
        : fallback.principalWan,
    years:
      Number.isInteger(years) && years >= 1 && years <= 30
        ? years
        : fallback.years,
    ratePct:
      Number.isFinite(ratePct) && ratePct >= 0.1 && ratePct <= 15
        ? ratePct
        : fallback.ratePct,
    method: parseMethod(raw.method, fallback.method),
    firstPaymentDate,
  };
}

function parseRateChanges(raw: unknown): MortgageRateChange[] {
  if (!Array.isArray(raw)) return [];
  const list: MortgageRateChange[] = [];
  raw.forEach((item, idx) => {
    if (!isRecord(item)) return;
    const track = parseTrackKind(item.track);
    const ratePct = Number(item.ratePct);
    if (
      !track ||
      typeof item.date !== 'string' ||
      !isValidISODate(item.date) ||
      !Number.isFinite(ratePct) ||
      ratePct <= 0 ||
      ratePct > 15
    ) {
      return;
    }
    list.push({
      id: typeof item.id === 'string' && item.id ? item.id : `rc_${idx}`,
      track,
      date: item.date,
      ratePct,
      note: typeof item.note === 'string' ? item.note.slice(0, 60) : undefined,
    });
  });
  return list;
}

function parsePrepayments(raw: unknown): MortgagePrepayment[] {
  if (!Array.isArray(raw)) return [];
  const list: MortgagePrepayment[] = [];
  raw.forEach((item, idx) => {
    if (!isRecord(item)) return;
    const track = parseTrackKind(item.track);
    const amountWan = Number(item.amountWan);
    if (
      !track ||
      typeof item.date !== 'string' ||
      !isValidISODate(item.date) ||
      !Number.isFinite(amountWan) ||
      amountWan <= 0
    ) {
      return;
    }
    list.push({
      id: typeof item.id === 'string' && item.id ? item.id : `pp_${idx}`,
      track,
      date: item.date,
      amountWan,
      strategy: parseStrategy(item.strategy),
      source: parseSource(item.source),
    });
  });
  return list;
}

function mapMortgagePlanRow(row: Record<string, unknown>): FamilyMortgagePlan {
  const defaults = createDefaultMortgagePlanPayload();
  const schemaVersion = Number(row.schema_version);
  return {
    id: String(row.id ?? ''),
    userId: String(row.user_id ?? ''),
    schemaVersion:
      Number.isInteger(schemaVersion) && schemaVersion > 0
        ? schemaVersion
        : MORTGAGE_SCHEMA_VERSION,
    name:
      typeof row.name === 'string' && row.name.trim()
        ? row.name.trim().slice(0, 60)
        : defaults.name,
    loanMode: parseLoanMode(row.loan_mode),
    commercialConfig: parseTrackConfig(
      row.commercial_config,
      defaults.commercialConfig
    ),
    providentConfig: parseTrackConfig(
      row.provident_config,
      defaults.providentConfig
    ),
    rateChanges: parseRateChanges(row.rate_changes),
    prepayments: parsePrepayments(row.prepayments),
    includeHistoryPrepayments:
      typeof row.include_history_prepayments === 'boolean'
        ? row.include_history_prepayments
        : true,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

/** 读取当前登录用户的唯一房贷主方案；未保存过时返回 null。 */
export async function getMortgagePlan(
  client: SupabaseClient
): Promise<FamilyMortgagePlan | null> {
  const userId = await requireAuthenticatedUserId(client, '未登录，无法读取房贷方案');
  const { data, error } = await client
    .from(TABLE_NAME)
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw mapPostgrestError('family-mortgage.get', error, {
      forbidden: '无权读取房贷方案，请重新登录',
      missingTable: '房贷方案表尚未初始化，请联系管理员执行数据库迁移',
      fallback: '读取房贷方案失败，请稍后重试',
    });
  }
  if (!data || !isRecord(data)) return null;
  return mapMortgagePlanRow(data);
}

/** 原子写入/更新当前登录用户的唯一房贷主方案（基于 user_id 唯一约束防并发双行）。 */
export async function upsertMortgagePlan(
  client: SupabaseClient,
  payload: FamilyMortgagePlanPayload
): Promise<FamilyMortgagePlan> {
  const userId = await requireAuthenticatedUserId(client, '未登录，无法保存房贷方案');
  const errors = validateMortgagePlanPayload(payload);
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }

  const trimmedName = (payload.name ?? '').trim().slice(0, 60) || '默认房贷方案';
  const rowPayload = {
    user_id: userId,
    schema_version: payload.schemaVersion || MORTGAGE_SCHEMA_VERSION,
    name: trimmedName,
    loan_mode: payload.loanMode,
    commercial_config: payload.commercialConfig,
    provident_config: payload.providentConfig,
    rate_changes: payload.rateChanges,
    prepayments: payload.prepayments,
    include_history_prepayments: Boolean(payload.includeHistoryPrepayments),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await client
    .from(TABLE_NAME)
    .upsert(rowPayload, { onConflict: 'user_id' })
    .select('*')
    .single();

  if (error) {
    throw mapPostgrestError('family-mortgage.upsert', error, {
      forbidden: '无权保存房贷方案，请确认账号登录状态',
      missingTable: '房贷方案表尚未初始化，请稍后重试',
      fallback: '保存房贷方案失败，本地草稿已保留，请重试',
    });
  }
  return mapMortgagePlanRow(data as Record<string, unknown>);
}
