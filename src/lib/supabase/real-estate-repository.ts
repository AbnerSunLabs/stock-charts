import type { SupabaseClient } from '@supabase/supabase-js';

import type {
  CommunityDealRow,
  LprMonthlyRow,
  Nbs70CityRow,
  RealEstateDataset,
  XianLandDealRow,
  XianZjjMonthlyRow,
} from '@/lib/real-estate/types';

const PAGE_SIZE = 1000;

/**
 * 分页拉取全部 70 城二手住宅价格指数，避免受 PostgREST 默认 1000 行上限截断。
 */
async function fetchAllNbs70(client: SupabaseClient): Promise<Nbs70CityRow[]> {
  const all: Nbs70CityRow[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await client
      .from('real_estate_nbs_70city')
      .select(
        'ym, city, all_mom, all_yoy, mid_mom, mid_yoy, base_year, published_date, source_url'
      )
      .order('ym', { ascending: true })
      .order('city', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const batch = (data ?? []) as Nbs70CityRow[];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return all;
}

/**
 * 只读拉取西安楼市看板全部 5 张表（仅 authenticated 角色具备 SELECT 权限）。
 */
export async function fetchRealEstateDataset(
  client: SupabaseClient
): Promise<RealEstateDataset> {
  const [nbs70, zjjRes, lprRes, landRes, communityRes] = await Promise.all([
    fetchAllNbs70(client),
    client
      .from('real_estate_xian_zjj_monthly')
      .select(
        'ym, total_area_wan_sqm, res_units, res_area_wan_sqm, published_date, source_url'
      )
      .order('ym', { ascending: true }),
    client
      .from('real_estate_lpr_monthly')
      .select('ym, published_date, lpr_1y, lpr_5y, source_url')
      .order('ym', { ascending: true }),
    client
      .from('real_estate_xian_land_deals')
      .select(
        'deal_date, ym, parcel_code, district, location, land_use, area_mu, max_gfa_sqm, deal_price_wan, floor_price_yuan, buyer, source_url'
      )
      .order('deal_date', { ascending: false })
      .order('parcel_code', { ascending: true }),
    client
      .from('real_estate_community_deals')
      .select(
        'id, deal_date, ym, community_name, area_sqm, total_price_wan, unit_price_yuan, unit_price_approx, layout, source'
      )
      .order('deal_date', { ascending: false })
      .order('id', { ascending: true }),
  ]);

  if (zjjRes.error) throw zjjRes.error;
  if (lprRes.error) throw lprRes.error;
  if (landRes.error) throw landRes.error;
  if (communityRes.error) throw communityRes.error;

  return {
    nbs70,
    zjjMonthly: (zjjRes.data ?? []) as XianZjjMonthlyRow[],
    lprMonthly: (lprRes.data ?? []) as LprMonthlyRow[],
    landDeals: (landRes.data ?? []) as XianLandDealRow[],
    communityDeals: (communityRes.data ?? []) as CommunityDealRow[],
  };
}
