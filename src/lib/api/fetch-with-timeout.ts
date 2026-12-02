/**
 * 带端到端超时保护的外部 HTTP 请求封装（覆盖连接、响应头与正文读取全链路），
 * 统一用于站内只读行情代理，避免上游挂死耗尽 serverless 窗口。
 */
export const DEFAULT_UPSTREAM_TIMEOUT_MS = 10_000;

export type UpstreamFetchInit = RequestInit & {
  next?: { revalidate?: number | false };
};

function createTimeoutError(timeoutMs: number): Error {
  const err = new Error(`Upstream request timed out after ${timeoutMs}ms`);
  err.name = 'AbortError';
  return err;
}

/**
 * 组合调用方 signal 与超时定时器：任一触发均中止底层请求，并在回调结束后释放资源。
 */
async function runWithTimeoutSignal<T>(
  callerSignal: AbortSignal | null | undefined,
  timeoutMs: number,
  runner: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => {
    controller.abort(callerSignal?.reason);
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort(callerSignal.reason);
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  let abortReject: ((reason?: unknown) => void) | null = null;
  const abortPromise = new Promise<never>((_, reject) => {
    abortReject = reject;
    if (controller.signal.aborted) {
      reject(
        controller.signal.reason ?? createTimeoutError(timeoutMs)
      );
      return;
    }
    controller.signal.addEventListener(
      'abort',
      () => {
        reject(
          timedOut
            ? createTimeoutError(timeoutMs)
            : (controller.signal.reason ?? createTimeoutError(timeoutMs))
        );
      },
      { once: true }
    );
  });

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(createTimeoutError(timeoutMs));
    abortReject?.(createTimeoutError(timeoutMs));
  }, timeoutMs);

  const runnerPromise = runner(controller.signal);
  // 防止超时分支先胜出后，底层 runner 随后因 abort 抛错触发 unhandledrejection
  runnerPromise.catch(() => undefined);

  try {
    return await Promise.race([runnerPromise, abortPromise]);
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
}

/**
 * 发起带超时与调用方取消信号组合的请求，并在同一超时预算内完成正文读取与校验。
 * 超时计时器持续生效直至 `readResponse` 结束，防止响应头先到而正文卡死。
 */
export async function fetchWithBodyTimeout<T>(
  input: string | URL,
  init: UpstreamFetchInit,
  readResponse: (response: Response) => Promise<T>,
  timeoutMs = DEFAULT_UPSTREAM_TIMEOUT_MS
): Promise<T> {
  return runWithTimeoutSignal(init.signal, timeoutMs, async signal => {
    const response = await fetch(input, { ...init, signal });
    return await readResponse(response);
  });
}

/** 仅等待响应头的超时请求（向后兼容便捷封装；需要读正文时优先使用 fetchWithBodyTimeout）。 */
export async function fetchWithTimeout(
  input: string | URL,
  init: UpstreamFetchInit = {},
  timeoutMs = DEFAULT_UPSTREAM_TIMEOUT_MS
): Promise<Response> {
  return runWithTimeoutSignal(init.signal, timeoutMs, signal =>
    fetch(input, { ...init, signal })
  );
}
