/**
 * 家庭房贷计算方案 Supabase 持久化读写（单用户唯一主方案，强类型校验、首存账号绑定与跨标签页并发保护）。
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

/** 已保存方案无法解析时面向用户的统一提示。 */
const CORRUPT_MORTGAGE_PLAN_MESSAGE =
  '已保存的房贷方案数据异常，请刷新页面后重试';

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
    message = '房贷方案已在其他页面更新，请先加载最新方案后再保存'
  ) {
    super(message);
    this.name = 'MortgagePlanConflictError';
  }
}

export interface MortgagePlanSessionResult {
  /** 执行本次读取的已认证账号 ID（即使尚未存档也会返回，供首次保存强绑定防跨号污染） */
  userId: string;
  plan: FamilyMortgagePlan | null;
}

export interface UpsertMortgagePlanOptions {
  /** 已知上次读取/保存的云端 updated_at；传入 null 表示首次新建，传入字符串表示乐观并发更新。 */
  expectedUpdatedAt?: string | null;
  /** 页面读取阶段绑定的账号 ID；传入此字段时必须非空且与当前会话一致，否则拦截保存。 */
  expectedUserId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 严格数值检查：拒绝 boolean / string / array / null 被 Number() 隐式强转。 */
function isStrictFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * 解析轨道上的负债联动 ID：缺键保持 undefined，null 表示显式解绑，空串归一为 null。
 */
function parseLinkedLedgerItemId(
  raw: Record<string, unknown>
): string | null | undefined {
  if (!('linkedLedgerItemId' in raw)) return undefined;
  const value = raw.linkedLedgerItemId;
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function parseStrictTrackConfig(
  raw: unknown,
  _label: string
): MortgageTrackConfig {
  if (!isRecord(raw)) {
    throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
  }
  const { principalWan, years, ratePct, method, firstPaymentDate } = raw;
  if (
    (method !== 'equal_payment' && method !== 'equal_principal') ||
    typeof firstPaymentDate !== 'string' ||
    !isValidISODate(firstPaymentDate) ||
    !isStrictFiniteNumber(principalWan) ||
    !isStrictFiniteNumber(years) ||
    !Number.isInteger(years) ||
    !isStrictFiniteNumber(ratePct)
  ) {
    throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
  }
  const config: MortgageTrackConfig = {
    principalWan,
    years,
    ratePct,
    method: method as RepaymentMethod,
    firstPaymentDate,
  };
  const linkedLedgerItemId = parseLinkedLedgerItemId(raw);
  if (linkedLedgerItemId !== undefined) {
    config.linkedLedgerItemId = linkedLedgerItemId;
  }
  return config;
}

function parseStrictRateChanges(raw: unknown): MortgageRateChange[] {
  if (!Array.isArray(raw)) {
    throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
  }
  return raw.map(item => {
    if (!isRecord(item)) {
      throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
    }
    const { track, id, date, ratePct, note } = item;
    if (
      (track !== 'commercial' && track !== 'provident') ||
      typeof id !== 'string' ||
      !id ||
      typeof date !== 'string' ||
      !isValidISODate(date) ||
      !isStrictFiniteNumber(ratePct)
    ) {
      throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
    }
    if (note !== undefined && typeof note !== 'string') {
      throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
    }
    return {
      id,
      track: track as LoanTrackKind,
      date,
      ratePct,
      note: typeof note === 'string' ? note.slice(0, 60) : undefined,
    };
  });
}

function parseStrictPrepayments(raw: unknown): MortgagePrepayment[] {
  if (!Array.isArray(raw)) {
    throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
  }
  return raw.map(item => {
    if (!isRecord(item)) {
      throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
    }
    const { track, id, date, amountWan, strategy, source } = item;
    if (
      (track !== 'commercial' && track !== 'provident') ||
      typeof id !== 'string' ||
      !id ||
      typeof date !== 'string' ||
      !isValidISODate(date) ||
      !isStrictFiniteNumber(amountWan) ||
      (strategy !== 'reduce_payment' && strategy !== 'shorten_term') ||
      (source !== 'history' && source !== 'planned')
    ) {
      throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
    }
    return {
      id,
      track: track as LoanTrackKind,
      date,
      amountWan,
      strategy: strategy as PrepaymentStrategy,
      source: source as PrepaymentSource,
    };
  });
}

function parseStrictMortgagePlanRow(
  row: Record<string, unknown>
): FamilyMortgagePlan {
  const { schema_version, loan_mode, include_history_prepayments } = row;
  if (
    !isStrictFiniteNumber(schema_version) ||
    !Number.isInteger(schema_version) ||
    schema_version < 1
  ) {
    throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
  }
  if (schema_version > MORTGAGE_SCHEMA_VERSION) {
    throw new CorruptMortgagePlanError(
      '当前页面版本较旧，无法编辑该房贷方案，请刷新页面后再试'
    );
  }
  if (loan_mode !== 'combo' && loan_mode !== 'commercial' && loan_mode !== 'provident') {
    throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
  }
  if (typeof include_history_prepayments !== 'boolean') {
    throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
  }

  const commercialConfig = parseStrictTrackConfig(row.commercial_config, '商业贷款');
  const providentConfig = parseStrictTrackConfig(row.provident_config, '公积金贷款');
  const rateChanges = parseStrictRateChanges(row.rate_changes);
  const prepayments = parseStrictPrepayments(row.prepayments);

  const plan: FamilyMortgagePlan = {
    id: String(row.id ?? ''),
    userId: String(row.user_id ?? ''),
    schemaVersion: schema_version,
    name:
      typeof row.name === 'string' && row.name.trim()
        ? row.name.trim().slice(0, 60)
        : '默认房贷方案',
    loanMode: loan_mode as LoanMode,
    commercialConfig,
    providentConfig,
    rateChanges,
    prepayments,
    includeHistoryPrepayments: include_history_prepayments,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };

  const errors = validateMortgagePlanPayload(plan);
  if (errors.length > 0) {
    throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
  }
  return plan;
}

/** 读取当前登录账号及其唯一房贷主方案（未存档时同样返回已认证 userId，供首存强绑定）。 */
export async function getMortgagePlanSession(
  client: SupabaseClient
): Promise<MortgagePlanSessionResult> {
  const userId = await requireAuthenticatedUserId(client);
  const { data, error } = await client
    .from(TABLE_NAME)
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw mapPostgrestError('family-mortgage.get', error, {
      forbidden: '无权读取房贷方案，请重新登录',
      missingTable: '房贷服务暂未就绪，请稍后重试或联系管理员',
      fallback: '读取房贷方案失败，请稍后重试',
    });
  }
  if (!data) return { userId, plan: null };
  if (!isRecord(data)) {
    throw new CorruptMortgagePlanError(CORRUPT_MORTGAGE_PLAN_MESSAGE);
  }
  return { userId, plan: parseStrictMortgagePlanRow(data) };
}

/** 兼容入口：仅返回当前登录用户的房贷方案或 null。 */
export async function getMortgagePlan(
  client: SupabaseClient
): Promise<FamilyMortgagePlan | null> {
  const res = await getMortgagePlanSession(client);
  return res.plan;
}

/**
 * 写入/更新当前登录用户的唯一房贷主方案：
 * - 强制校验 expectedUserId（若传入），防止切换账号瞬间将旧草稿误写入新账号；
 * - 写入前与读取侧复用同一严格校验，绝不写入本客户端无法读回的载荷；
 * - 首次保存（expectedUpdatedAt === null）走 INSERT 防跨标签页首存覆盖；
 * - 已有存档（expectedUpdatedAt 为字符串）走条件 UPDATE 防跨标签页后写覆盖。
 */
export async function upsertMortgagePlan(
  client: SupabaseClient,
  payload: FamilyMortgagePlanPayload,
  options?: UpsertMortgagePlanOptions
): Promise<FamilyMortgagePlan> {
  const userId = await requireAuthenticatedUserId(client);
  if (
    options &&
    'expectedUserId' in options &&
    (!options.expectedUserId || options.expectedUserId !== userId)
  ) {
    throw new Error('登录账号已变更，为避免串号已取消本次保存，请刷新页面后重试');
  }

  const schemaVersion = payload.schemaVersion || MORTGAGE_SCHEMA_VERSION;
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1 || schemaVersion > MORTGAGE_SCHEMA_VERSION) {
    throw new Error('当前页面版本不支持保存该方案，请刷新页面后再试');
  }
  const errors = validateMortgagePlanPayload(payload);
  if (errors.length > 0) {
    throw new Error(errors[0]);
  }

  const trimmedName = (payload.name ?? '').trim().slice(0, 60) || '默认房贷方案';
  const rowPayload = {
    user_id: userId,
    schema_version: schemaVersion,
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
        missingTable: '房贷服务暂未就绪，请稍后重试或联系管理员',
        fallback: '保存失败，当前修改已保留，请重试',
      });
    }
    if (!data || !isRecord(data)) {
      throw new MortgagePlanConflictError();
    }
    return parseStrictMortgagePlanRow(data);
  }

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
        missingTable: '房贷服务暂未就绪，请稍后重试或联系管理员',
        fallback: '保存失败，当前修改已保留，请重试',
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
      missingTable: '房贷服务暂未就绪，请稍后重试或联系管理员',
      fallback: '保存失败，当前修改已保留，请重试',
    });
  }
  return parseStrictMortgagePlanRow(data as Record<string, unknown>);
}
