'use client';

import { useEffect, useMemo, useState } from 'react';
import { extractEtfCode } from '@/lib/market/market-primitives';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import {
  fetchLatestEtfCloses,
  type EtfLatestClose,
} from '@/lib/supabase/etf-daily-repository';

/**
 * 批量读取多个标的对应的最新 ETF 收盘价（供组合看板与计算器复用，避免组件内直连 Supabase）。
 * @param refreshTrigger 可选刷新信号（如看板策略列表引用变化）；即便代码集合不变，信号变化也会重新拉取最新收盘价。
 */
export function useGridLatestCloses(
  symbols: readonly string[],
  refreshTrigger?: unknown
): Map<string, EtfLatestClose> {
  const [closes, setCloses] = useState<Map<string, EtfLatestClose>>(
    () => new Map()
  );

  const codesKey = useMemo(() => {
    const unique = Array.from(
      new Set(
        symbols
          .map(symbol => extractEtfCode(symbol))
          .filter((code): code is string => code != null)
      )
    ).sort();
    return unique.join(',');
  }, [symbols]);

  useEffect(() => {
    if (!codesKey) {
      setCloses(prev => (prev.size > 0 ? new Map() : prev));
      return;
    }
    const codes = codesKey.split(',');
    let cancelled = false;
    void fetchLatestEtfCloses(createBrowserSupabaseClient(), codes)
      .then(map => {
        if (!cancelled) setCloses(map);
      })
      .catch(() => {
        if (!cancelled) setCloses(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [codesKey, refreshTrigger]);

  return closes;
}

/**
 * 读取单个策略标的对应的最新 ETF 收盘价。
 */
export function useGridLatestClose(symbol: string): number | null {
  const symbols = useMemo(() => (symbol ? [symbol] : []), [symbol]);
  const closes = useGridLatestCloses(symbols);
  const code = extractEtfCode(symbol);
  return code ? (closes.get(code)?.close ?? null) : null;
}
