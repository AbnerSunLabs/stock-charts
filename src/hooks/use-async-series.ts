'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type AsyncSeriesPhase = 'loading' | 'ready' | 'error';

/**
 * 通用异步序列拉取状态机（支持切 key 瞬时重置防脏帧、竞态取消、错误态手动重试）。
 * 统一替代多处手写的 { points, phase, retry, cancelled } 样板。
 */
export function useAsyncSeries<T>(options: {
  key: unknown;
  enabled: boolean;
  initialValue: T;
  load: () => Promise<T>;
}): { data: T; phase: AsyncSeriesPhase; reload: () => void } {
  const { key, enabled, initialValue, load } = options;
  const [data, setData] = useState<T>(initialValue);
  const [phase, setPhase] = useState<AsyncSeriesPhase>(
    enabled ? 'loading' : 'ready'
  );
  const [retry, setRetry] = useState(0);
  const [loadedKey, setLoadedKey] = useState(key);

  // key 变化的那次渲染先同步重置，避免 effect 生效前的提交帧展示旧 key 数据
  if (!Object.is(loadedKey, key)) {
    setLoadedKey(key);
    setData(initialValue);
    setPhase(enabled ? 'loading' : 'ready');
  }

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  const initialValueRef = useRef(initialValue);
  useEffect(() => {
    initialValueRef.current = initialValue;
  }, [initialValue]);

  useEffect(() => {
    let cancelled = false;
    setData(initialValueRef.current);
    if (!enabled) {
      setPhase('ready');
      return undefined;
    }
    setPhase('loading');
    loadRef
      .current()
      .then(result => {
        if (cancelled) return;
        setData(result);
        setPhase('ready');
      })
      .catch(() => {
        if (!cancelled) setPhase('error');
      });
    return () => {
      cancelled = true;
    };
  }, [key, enabled, retry]);

  const reload = useCallback(() => setRetry(count => count + 1), []);
  return { data, phase, reload };
}
