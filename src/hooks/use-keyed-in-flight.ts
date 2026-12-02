'use client';

import { useCallback, useRef } from 'react';

/**
 * 按键复用在途请求：确认弹窗取消后再确认同一条目时，不并发第二个相同请求
 * （如重复删除）。请求结束（无论成败）即释放，之后同一键可再次发起。
 * @returns `(key, task)`：同键已有请求在途时直接返回该请求，否则记录并返回 `task()` 的结果
 */
export function useKeyedInFlight(): <T>(
  key: string,
  task: () => Promise<T>
) => Promise<T> {
  const inFlightRef = useRef(new Map<string, Promise<unknown>>());

  return useCallback(<T>(key: string, task: () => Promise<T>): Promise<T> => {
    const existing = inFlightRef.current.get(key);
    if (existing) {
      return existing as Promise<T>;
    }
    const request = task().finally(() => {
      inFlightRef.current.delete(key);
    });
    inFlightRef.current.set(key, request);
    return request;
  }, []);
}
