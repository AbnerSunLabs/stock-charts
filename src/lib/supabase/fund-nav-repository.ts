import type { SupabaseClient } from '@supabase/supabase-js';

import type { MarketClosePoint } from '@/lib/market/market-primitives';
import {
  fetchAllPaginatedRows,
  parseFiniteNumber,
} from '@/lib/supabase/repository-helpers';

interface FundNavRow {
  nav_date: unknown;
  unit_nav: unknown;
}

/** 把共享表行映射成折线点。非法净值丢掉。 */
export function toFundNavPoints(rows: FundNavRow[]): MarketClosePoint[] {
  const points: MarketClosePoint[] = [];
  for (const row of rows) {
    const close = parseFiniteNumber(row.unit_nav, { positiveOnly: true });
    const tradeDate = String(row.nav_date ?? '').slice(0, 10);
    if (close == null || !/^\d{4}-\d{2}-\d{2}$/.test(tradeDate)) continue;
    points.push({ tradeDate, close });
  }
  return points;
}

/**
 * 读取一只场外基金的全部已落库单位净值，按日期从早到晚。
 * 共享表只读；不包含前端 API 回退编排（见 src/lib/index-levels/fund-nav-loader.ts）。
 */
export async function fetchStoredFundNavSeries(
  client: SupabaseClient,
  fundCode: string
): Promise<MarketClosePoint[]> {
  const rows = await fetchAllPaginatedRows<FundNavRow>(
    async (offset, pageSize) => {
      const { data, error } = await client
        .from('fund_nav_daily')
        .select('nav_date, unit_nav')
        .eq('fund_code', fundCode)
        .order('nav_date', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      return data ?? [];
    }
  );
  return toFundNavPoints(rows);
}
