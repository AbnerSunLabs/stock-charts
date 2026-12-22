import type { SupabaseClient } from '@supabase/supabase-js';

import type {
  CommunityDealRow,
  LprMonthlyRow,
  Nbs70CityRow,
  XianLandDealRow,
  XianZjjMonthlyRow,
} from '@/lib/real-estate/types';
import {
  fetchAllPaginatedRows,
  mapPostgrestError,
} from '@/lib/supabase/repository-helpers';

export interface PublicRealEstateDataset {
  nbs70: Nbs70CityRow[];
  zjjMonthly: XianZjjMonthlyRow[];
  lprMonthly: LprMonthlyRow[];
  landDeals: XianLandDealRow[];
}

/**
 * 只读拉取 4 张官方公开楼市表（anon 与 authenticated 均可读取）。
 * 对可能超过 1000 行的表统一分页拉取，避免被 PostgREST 单页上限静默截断。
 */
export async function fetchPublicRealEstateDataset(
  client: SupabaseClient
): Promise<PublicRealEstateDataset> {
  const [nbs70, zjjRes, lprRes, landDeals] = await Promise.all([
    fetchAllPaginatedRows<Nbs70CityRow>(async (offset, pageSize) => {
      const { data, error } = await client
        .from('real_estate_nbs_70city')
        .select(
          'ym, city, all_mom, all_yoy, mid_mom, mid_yoy, base_year, published_date, source_url'
        )
        .order('ym', { ascending: true })
        .order('city', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) {
        throw mapPostgrestError('real_estate_nbs_70city', error, {
          fallback: '读取 70 城房价数据失败，请稍后重试。',
        });
      }
      return (data ?? []) as Nbs70CityRow[];
    }, { maxRows: 50_000 }),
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
    fetchAllPaginatedRows<XianLandDealRow>(async (offset, pageSize) => {
      const { data, error } = await client
        .from('real_estate_xian_land_deals')
        .select(
          'deal_date, ym, parcel_code, district, location, land_use, area_mu, max_gfa_sqm, deal_price_wan, floor_price_yuan, buyer, source_url'
        )
        .order('deal_date', { ascending: false })
        .order('parcel_code', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) {
        throw mapPostgrestError('real_estate_xian_land_deals', error, {
          fallback: '读取土地出让数据失败，请稍后重试。',
        });
      }
      return (data ?? []) as XianLandDealRow[];
    }),
  ]);

  if (zjjRes.error) {
    throw mapPostgrestError('real_estate_xian_zjj_monthly', zjjRes.error, {
      fallback: '读取西安网签数据失败，请稍后重试。',
    });
  }
  if (lprRes.error) {
    throw mapPostgrestError('real_estate_lpr_monthly', lprRes.error, {
      fallback: '读取 LPR 数据失败，请稍后重试。',
    });
  }

  return {
    nbs70,
    zjjMonthly: (zjjRes.data ?? []) as XianZjjMonthlyRow[],
    lprMonthly: (lprRes.data ?? []) as LprMonthlyRow[],
    landDeals,
  };
}

/**
 * 只读拉取重点小区二手房成交记录（仅 authenticated 角色可读）。
 */
export async function fetchCommunityDeals(
  client: SupabaseClient
): Promise<CommunityDealRow[]> {
  return fetchAllPaginatedRows<CommunityDealRow>(async (offset, pageSize) => {
    const { data, error } = await client
      .from('real_estate_community_deals')
      .select(
        'id, deal_date, ym, community_name, area_sqm, total_price_wan, unit_price_yuan, unit_price_approx, layout, source'
      )
      .order('deal_date', { ascending: false })
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) {
      throw mapPostgrestError('real_estate_community_deals', error, {
        forbidden: '无权读取小区成交数据，请登录后查看。',
        fallback: '读取小区成交数据失败，请稍后重试。',
      });
    }
    // 旧成交记录仍保留录入时的简称，展示和筛选统一使用全名。
    return ((data ?? []) as CommunityDealRow[]).map(row =>
      row.community_name === '天谷时代'
        ? { ...row, community_name: '中海天谷时代' }
        : row
    );
  });
}
