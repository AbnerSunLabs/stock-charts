import type { SupabaseClient } from '@supabase/supabase-js';

import {
  toIndexTopHoldings,
  type IndexTopHoldingRow,
  type IndexTopHoldings,
} from '@/lib/market/index-top-holdings';

/**
 * 读取一只指数前十大持仓的最新一个数据日（按名次从 1 到 10）。
 * 共享表只读；这只指数还没有行时返回 null。
 */
export async function fetchLatestIndexTopHoldings(
  client: SupabaseClient,
  indexCode: string
): Promise<IndexTopHoldings | null> {
  const { data, error } = await client
    .from('index_top_holdings')
    .select(
      'as_of_date, holding_rank, security_code, security_name, weight_pct, precise_weight, industry_name, source'
    )
    .eq('index_code', indexCode)
    .order('as_of_date', { ascending: false })
    .order('holding_rank', { ascending: true })
    .limit(10);
  if (error) throw error;
  return toIndexTopHoldings((data ?? []) as IndexTopHoldingRow[], indexCode);
}
