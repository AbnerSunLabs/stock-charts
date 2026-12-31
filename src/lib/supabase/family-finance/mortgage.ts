/**
 * 家庭房贷计算方案 Supabase 持久化读写（单用户唯一主方案，支持云端异常检测与跨标签页并发冲突保护）。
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
  MORTGAGE_SCHEMA_VERSION,
  validateMortgagePlanPayload,
} from '@/lib/family-finance/mortgage-engine';
import { isValidISODate } from '@/lib/family-finance/mortgage-date';
import {
  mapPostgrestError,
  requireAuthenticatedUserId,
} from '@/lib/supabase/repository-helpers';

const TABLE_NAME = 'family_mortgage_plans';

/** 云端存档内容损坏或高于当前客户端版本时抛出的专用错误，防止静默回退示例覆盖存档。 */
export class CorruptMortgagePlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CorruptMortgagePlanError';
  }
}

/** 跨标签页并发更新冲突错误。 */
export class MortgagePlanConflictError extends Error {
  constructor(
    message = '云端方案已在其他标签页更新，请先刷新读取最新方案后再保存'
  ) {
    super(message);
    this.name = 'MortgagePlanConflictError';
  }
}

export interface UpsertMortgagePlanOptions {
  /** 已知上次读取/保存的云端 updated_at；传入时启用乐观并发检查，防多标签页互相覆盖。 */
  expectedUpdatedAt?: string | null;
  /** 已知当前页面加载时绑定的账号 ID；若提交瞬间会话已切换到另一账号，立即拦截防跨号污染。 */
  expectedUserId?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStrictTrackConfig(
  raw: unknown,
  label: string
): MortgageTrackConfig {
  if (!isRecord(raw)) {
    throw new CorruptMortgagePlanError(`云端存档中的${label}配置结构异常`);
  }
  const principalWan = Number(raw.principalWan);
  const years = Number(raw.years);
  const ratePct = Number(raw.ratePct);
  const method = raw.method;
  const firstPaymentDate = raw.firstPaymentDate;
  if (
    (method !== 'equal_payment' && method !== 'equal_principal') ||
    typeof firstPaymentDate !== 'string' ||
    !isValidISODate(firstPaymentDate) ||
    !Number.isFinite(principalWan) ||
    !Number.isInteger(years) ||
    !Number.isFinite(ratePct)
  ) {
    throw new CorruptMortgagePlanError(`云端存档中的${label}参数残缺或格式非法`);
  }
  return {
    principalWan,
    years,
    ratePct,
    method: method as RepaymentMethod,
    firstPaymentDate,
  };
}

function parseStrictRateChanges(raw: unknown): MortgageRateChange[] {
  if (!Array.isArray(raw)) {
    throw new CorruptMortgagePlanError('云端存档中的利率调整记录格式异常');
  }
  return raw.map(item => {
    if (!isRecord(item)) {
      throw new CorruptMortgagePlanError('云端存档中的利率调整记录包含非法项');
    }
    const track = item.track;
    const ratePct = Number(item.ratePct);
    if (
      (track !== 'commercial' && track !== 'provident') ||
      typeof item.id !== 'string' ||
      !item.id ||
      typeof item.date !== 'string' ||
      !isValidISODate(item.date) ||
      !Number.isFinite(ratePct)
    ) {
      throw new CorruptMortgagePlanError('云端存档中的利率调整记录字段残缺');
    }
    return {
      id: item.id,
      track: track as LoanTrackKind,
      date: item.date,
      ratePct,
      note: typeof item.note === 'string' ? item.note.slice(0, 60) : undefined,
    };
  });
}

function parseStrictPrepayments(raw: unknown): MortgagePrepayment[] {
  if (!Array.isArray(raw)) {
    throw new CorruptMortgagePlanError('云端存档中的提前还款记录格式异常');
  }
  return raw.map(item => {
    if (!isRecord(item)) {
      throw new CorruptMortgagePlanError('云端存档中的提前还款记录包含非法项');
    }
    const track = item.track;
    const amountWan = Number(item.amountWan);
    const strategy = item.strategy;
    const source = item.source;
    if (
      (track !== 'commercial' && track !== 'provident') ||
      typeof item.id !== 'string' ||
      !item.id ||
      typeof item.date !== 'string' ||
      !isValidISODate(item.date) ||
      !Number.isFinite(amountWan) ||
      (strategy !== 'reduce_payment' && strategy !== 'shorten_term') ||
      (source !== 'history' && source !== 'planned')
    ) {
      throw new CorruptMortgagePlanError('云端存档中的提前还款记录字段残缺');
    }
    return {
      id: item.id,
      track: track as LoanTrackKind,
      date: item.date,
      amountWan,
      strategy: strategy as PrepaymentStrategy,
      source: source as PrepaymentSource,
    };
  });
}

function parseStrictMortgagePlanRow(
  row: Record<string, unknown>
): FamilyMortgagePlan {
  const schemaVersion = Number(row.schema_version);
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1) {
    throw new CorruptMortgagePlanError('云端房贷方案版本号异常，已暂停覆盖保护原数据');
  }
  if (schemaVersion > MORTGAGE_SCHEMA_VERSION) {
    throw new CorruptMortgagePlanError(
      `云端房贷方案版本（v${schemaVersion}）高于当前页面支持版本，请刷新页面获取最新版后再编辑`
    );
  }
  const loanMode = row.loan_mode;
  if (loanMode !== 'combo' && loanMode !== 'commercial' && loanMode !== 'provident') {
    throw new CorruptMortgagePlanError('云端房贷方案的贷款类型非法');
  }
  if (typeof row.include_history_prepayments !== 'boolean') {
    throw new CorruptMortgagePlanError('云端房贷方案的历史开关字段异常');
  }

  const commercialConfig = parseStrictTrackConfig(row.commercial_config, '商业贷款');
  const providentConfig = parseStrictTrackConfig(row.provident_config, '公积金贷款');
  const rateChanges = parseStrictRateChanges(row.rate_changes);
  const prepayments = parseStrictPrepayments(row.prepayments);

  const plan: FamilyMortgagePlan = {
    id: String(row.id ?? ''),
    userId: String(row.user_id ?? ''),
    schemaVersion,
    name:
      typeof row.name === 'string' && row.name.trim()
        ? row.name.trim().slice(0, 60)
        : '默认房贷方案',
    loanMode: loanMode as LoanMode,
    commercialConfig,
    providentConfig,
    rateChanges,
    prepayments,
    includeHistoryPrepayments: row.include_history_prepayments,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };

  const errors = validateMortgagePlanPayload(plan);
  if (errors.length > 0) {
    throw new CorruptMortgagePlanError(`云端房贷方案校验未通过：${errors[0]}`);
  }
  return plan;
}

/** 读取当前登录用户的唯一房贷主方案；未保存过时返回 null，结构异常时抛出 CorruptMortgagePlanError。 */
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
  if (!data) return null;
  if (!isRecord(data)) {
    throw new CorruptMortgagePlanError('云端返回了无法识别的房贷方案结构');
  }
  return parseStrictMortgagePlanRow(data);
}

/**
 * 写入/更新当前登录用户的唯一房贷主方案：
 * - 首次保存（expectedUpdatedAt 为空）：原子 INSERT（或基于 user_id 的首次写入），若并发已有存档则报冲突防静默覆盖；
 * - 已有存档（传入 expectedUpdatedAt）：带 `eq('updated_at', expectedUpdatedAt)` 条件更新，若另一标签页已修改则报冲突。
 */
export async function upsertMortgagePlan(
  client: SupabaseClient,
  payload: FamilyMortgagePlanPayload,
  options?: UpsertMortgagePlanOptions
): Promise<FamilyMortgagePlan> {
  const userId = await requireAuthenticatedUserId(client, '未登录，无法保存房贷方案');
  if (options?.expectedUserId && options.expectedUserId !== userId) {
    throw new Error('登录账号已切换，已拦截保存，请刷新页面后再试');
  }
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
  };

  const expectedUpdatedAt = options?.expectedUpdatedAt;
  if (typeof expectedUpdatedAt === 'string' && expectedUpdatedAt.length > 0) {
    const { data, error } = await client
      .from(TABLE_NAME)
      .update(rowPayload)
      .eq('user_id', userId)
      .eq('updated_at', expectedUpdatedAt)
      .select('*')
      .maybeSingle();

    if (error) {
      throw mapPostgrestError('family-mortgage.update', error, {
        forbidden: '无权保存房贷方案，请确认账号登录状态',
        missingTable: '房贷方案表尚未初始化，请稍后重试',
        fallback: '保存房贷方案失败，本地草稿已保留，请重试',
      });
    }
    if (!data || !isRecord(data)) {
      throw new MortgagePlanConflictError();
    }
    return parseStrictMortgagePlanRow(data);
  }

  // 明确传入 expectedUpdatedAt: null 表示首次新建，使用 INSERT 配合 user_id 唯一约束拦截双标签页并发首存覆盖
  if (expectedUpdatedAt === null) {
    const { data, error } = await client
      .from(TABLE_NAME)
      .insert(rowPayload)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new MortgagePlanConflictError();
      }
      throw mapPostgrestError('family-mortgage.insert', error, {
        forbidden: '无权保存房贷方案，请确认账号登录状态',
        missingTable: '房贷方案表尚未初始化，请稍后重试',
        fallback: '保存房贷方案失败，本地草稿已保留，请重试',
      });
    }
    return parseStrictMortgagePlanRow(data as Record<string, unknown>);
  }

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
  return parseStrictMortgagePlanRow(data as Record<string, unknown>);
}
