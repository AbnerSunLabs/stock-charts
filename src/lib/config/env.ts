/**
 * 应用环境变量与公开配置单一权威来源（Single Source of Truth）。
 *
 * 除本模块与 next.config.mjs 外，src/ 业务代码禁止直接读取 process.env，
 * 以便统一校验、静态审计与测试替换。
 */

export interface SupabasePublicConfig {
  url: string;
  anonKey: string;
}

/** 读取公开的 Supabase 配置；缺失时返回 null（适用于路由容错分支）。 */
export function getSupabasePublicConfig(): SupabasePublicConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return null;
  }
  return { url, anonKey };
}

/** 读取必填的公开 Supabase 配置；缺失时抛明确错误。 */
export function requireSupabasePublicConfig(): SupabasePublicConfig {
  const config = getSupabasePublicConfig();
  if (!config) {
    throw new Error('缺少 NEXT_PUBLIC_SUPABASE_URL 或 NEXT_PUBLIC_SUPABASE_ANON_KEY');
  }
  return config;
}

/** 解析站点基础 URL，供 metadataBase / OG 图片生成使用。 */
export function getAppBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    'http://localhost:3000'
  );
}

/** 判断当前是否处于本地开发模式。 */
export function isDevelopmentEnv(): boolean {
  return process.env.NODE_ENV === 'development';
}
