/**
 * 带超时保护的外部 HTTP 请求封装（统一用于站内只读行情代理，避免上游挂死耗尽 serverless 窗口）。
 */
export const DEFAULT_UPSTREAM_TIMEOUT_MS = 10_000;

export async function fetchWithTimeout(
  input: string | URL,
  init: RequestInit & { next?: { revalidate?: number | false } } = {},
  timeoutMs = DEFAULT_UPSTREAM_TIMEOUT_MS
): Promise<Response> {
  if (init.signal) {
    return fetch(input, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
