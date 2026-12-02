import type { SupabaseClient } from '@supabase/supabase-js';

/** Supabase / PostgREST 错误对象的最小公共形状 */
export interface PostgrestLikeError {
  code?: string;
  message: string;
  details?: string;
  hint?: string;
}

/** 各仓储按表定制的业务错误文案映射 */
export interface PostgrestErrorMessages {
  duplicate?: string;
  forbidden?: string;
  foreignKey?: string;
  missingTable?: string;
  fallback?: string;
}

const DEFAULT_PAGE_SIZE = 1000;
const DEFAULT_MAX_ROWS = 20_000;

/**
 * 校验当前登录会话并返回 user_id。
 * 统一收口所有用户数据仓储的鉴权前置检查。
 */
export async function requireAuthenticatedUserId(
  client: SupabaseClient,
  unauthenticatedMessage = '登录状态已失效，请重新登录'
): Promise<string> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw new Error(unauthenticatedMessage);
  }
  return data.user.id;
}

/**
 * 将 PostgREST 底层错误映射为面向用户的中文业务错误，同时输出排查日志（不含敏感数据）。
 */
export function mapPostgrestError(
  scope: string,
  error: PostgrestLikeError,
  messages: PostgrestErrorMessages = {}
): Error {
  console.error(
    `[${scope}]`,
    error.code,
    error.message,
    error.details,
    error.hint
  );

  if (error.code === '23505' && messages.duplicate) {
    return new Error(messages.duplicate);
  }
  if (error.code === '42501' && messages.forbidden) {
    return new Error(messages.forbidden);
  }
  if (error.code === '23503' && messages.foreignKey) {
    return new Error(messages.foreignKey);
  }
  if (
    messages.missingTable &&
    (error.code === '42P01' ||
      error.code === 'PGRST205' ||
      /relation .* does not exist/i.test(error.message) ||
      /could not find the table/i.test(error.message))
  ) {
    return new Error(messages.missingTable);
  }
  return new Error(messages.fallback ?? '操作失败，请稍后重试');
}

/**
 * 安全解析 Supabase 返回的 numeric/number 字段为有限数字。
 */
export function parseFiniteNumber(
  value: unknown,
  options?: { positiveOnly?: boolean }
): number | null {
  let num: number | null = null;
  if (typeof value === 'number') {
    num = value;
  } else if (typeof value === 'string' && value.trim() !== '') {
    num = Number(value);
  }
  if (num == null || !Number.isFinite(num)) return null;
  if (options?.positiveOnly && num <= 0) return null;
  return num;
}

/**
 * 按固定页宽分页拉取全量时间序列行，越过 PostgREST 单页 1000 行上限。
 */
export async function fetchAllPaginatedRows<TRow>(
  readPage: (offset: number, pageSize: number) => Promise<TRow[]>,
  options?: { pageSize?: number; maxRows?: number }
): Promise<TRow[]> {
  const pageSize = options?.pageSize ?? DEFAULT_PAGE_SIZE;
  const maxRows = options?.maxRows ?? DEFAULT_MAX_ROWS;
  const allRows: TRow[] = [];

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const rows = await readPage(offset, pageSize);
    allRows.push(...rows);
    if (rows.length < pageSize) break;
  }
  return allRows;
}
