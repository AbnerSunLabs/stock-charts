'use client';

import { useEffect, useMemo, useState } from 'react';

import { INDEX_WATCHES } from '@/lib/index-levels/catalog';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { fetchEtfTrackingIndexes } from '@/lib/supabase/etf-pool-repository';

function parseEtfSymbol(symbol: string): string | undefined {
  return /^(\d{6})(?:\.(?:SH|SZ))?$/i.exec(symbol.trim())?.[1];
}

/** 仅返回点位跟踪页已收录的指数代码。 */
export function useGridEtfIndexes(symbols: readonly string[], active: boolean) {
  const [indexes, setIndexes] = useState<Map<string, string>>(() => new Map());
  const codesKey = useMemo(() => {
    const codes = symbols.map(parseEtfSymbol).filter((code): code is string => code !== undefined);
    return Array.from(new Set(codes)).sort().join(',');
  }, [symbols]);

  useEffect(() => {
    if (!active || !codesKey) return;
    let cancelled = false;

    async function loadIndexes() {
      try {
        const tracking = await fetchEtfTrackingIndexes(
          createBrowserSupabaseClient(),
          codesKey.split(',')
        );
        if (!cancelled) {
          setIndexes(new Map(
            Array.from(tracking).filter(([, code]) => INDEX_WATCHES.some(watch => watch.code === code))
          ));
        }
      } catch {
        if (!cancelled) setIndexes(new Map());
      }
    }

    void loadIndexes();
    return () => {
      cancelled = true;
    };
  }, [active, codesKey]);

  return (symbol: string) => indexes.get(parseEtfSymbol(symbol) ?? '');
}
