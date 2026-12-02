import type { IndexClosePoint } from '@/lib/index-levels/close-series';
import { STORED_FUND_CODES } from '@/lib/index-levels/fund-nav';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { fetchStoredFundNavSeries } from '@/lib/supabase/fund-nav-repository';

/** 已落库的场外基金优先读共享表；表尚无数据时回退到站内净值代理接口。 */
export async function loadChartFundNav(
  code: string
): Promise<IndexClosePoint[]> {
  if (STORED_FUND_CODES.has(code)) {
    const stored = await readStoredOrEmpty(code);
    if (stored.length > 0) return stored;
  }
  return fetchLiveFundNav(code);
}

async function readStoredOrEmpty(code: string): Promise<IndexClosePoint[]> {
  try {
    return await fetchStoredFundNavSeries(createBrowserSupabaseClient(), code);
  } catch {
    return [];
  }
}

async function fetchLiveFundNav(code: string): Promise<IndexClosePoint[]> {
  const response = await fetch(
    `/api/index-levels/fund-nav?code=${encodeURIComponent(code)}`
  );
  if (!response.ok) throw new Error('fund nav failed');
  const body = (await response.json()) as { points?: IndexClosePoint[] };
  return body.points ?? [];
}
