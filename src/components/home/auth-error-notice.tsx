'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Button } from 'antd';

/** OAuth 回调失败码（auth/callback/route.ts 三处失败路径写入 ?auth_error=） */
export type AuthErrorCode = 'missing_code' | 'config' | 'exchange';

/** 失败码 → 面向用户的原因说明（短中文：发生了什么 + 下一步） */
export const AUTH_ERROR_REASONS: Record<AuthErrorCode, string> = {
  missing_code: '授权已取消或链接无效，请重试',
  config: '登录服务配置缺失，暂时不可用',
  exchange: '登录服务暂时不可用，请稍后重试',
};

/** 全部合法失败码集合（Set 判定避免对象原型链误匹配） */
const AUTH_ERROR_CODES = new Set<string>(Object.keys(AUTH_ERROR_REASONS));

/**
 * 从 URL 查询串读取 auth_error 失败码。
 * @param search 形如 '?auth_error=exchange' 的查询串
 * @returns 合法失败码；缺失或未知码返回 null（首页不展示提示）
 */
export function readAuthErrorCode(search: string): AuthErrorCode | null {
  const raw = new URLSearchParams(search).get('auth_error');
  return raw !== null && AUTH_ERROR_CODES.has(raw) ? (raw as AuthErrorCode) : null;
}

/**
 * 校验回调带回的重试目标：仅接受站内相对路径，防开放重定向。
 */
export function readAuthRetryNext(search: string): string | null {
  const raw = new URLSearchParams(search).get('next');
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || raw.includes('://')) {
    return null;
  }
  return raw;
}

/**
 * 一次性消费 OAuth 回调失败参数：读 ?auth_error= 展示顶部提示，
 * 并用 router.replace 清掉参数，避免刷新或分享链接时重复弹出。
 * 沿用 useLegacyToolsRedirect 惯用法（effect 读 window.location + replace），
 * 不引入 useSearchParams，首页保持静态渲染、无需 Suspense 边界。
 * @returns [失败原因文案, 关闭提示的回调, 重试登录的目标路径（无则 null）]
 */
export function useAuthErrorNotice(): [string | null, () => void, string | null] {
  const router = useRouter();
  const [reason, setReason] = useState<string | null>(null);
  const [retryNext, setRetryNext] = useState<string | null>(null);

  useEffect(() => {
    // 挂载后才读 location：SSR 首帧不依赖浏览器环境，避免水合不一致
    const code = readAuthErrorCode(window.location.search);
    if (!code) return;
    setReason(AUTH_ERROR_REASONS[code]);
    // 重试沿用发起登录时的目标页（如从网格保存发起，重试成功后回到网格）
    setRetryNext(readAuthRetryNext(window.location.search));
    // 只清 auth_error 与 next 两个参数，保留路径、hash 与其余查询参数
    // （同跳携带的 utm 等深链参数不应随失败提示一起消失）
    const rest = new URLSearchParams(window.location.search);
    rest.delete('auth_error');
    rest.delete('next');
    const query = rest.toString();
    router.replace(
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    );
  }, [router]);

  const clearReason = useCallback((): void => setReason(null), []);
  return [reason, clearReason, retryNext];
}

/**
 * OAuth 登录失败顶部提示：如实说明原因并给「重新登录」入口，
 * 入口由用户点击触发（不再让失败静默无交代）。
 */
export function AuthFailureAlert({
  reason,
  onClose,
  onRetry,
}: {
  reason: string;
  onClose: () => void;
  onRetry: () => void;
}) {
  return (
    <Alert
      className="motion-enter--card"
      type="error"
      showIcon
      closable
      message={`登录未成功：${reason}`}
      action={
        <Button size="small" onClick={onRetry}>
          重新登录
        </Button>
      }
      afterClose={onClose}
    />
  );
}
