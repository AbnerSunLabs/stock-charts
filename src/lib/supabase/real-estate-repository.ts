import type { SupabaseClient } from '@supabase/supabase-js';

import type {
  CommunityDealRow,
  LprMonthlyRow,
  Nbs70CityRow,
  RealEstateDataset,
  XianLandDealRow,
  XianZjjMonthlyRow,
} from '@/lib/real-estate/types';
import {
  fetchAllPaginatedRows,
  mapPostgrestError,
} from '@/lib/supabase/repository-helpers';

/**
 * 只读拉取西安楼市看板全部 5 张表（仅 authenticated 角色具备 SELECT 权限）。
 * 对可能超过 1000 行的表统一分页拉取，避免被 PostgREST 单页上限静默截断。
 */
export async function fetchRealEstateDataset(
  client: SupabaseClient
): Promise<RealEstateDataset> {
  const [nbs70, zjjRes, lprRes, landDeals, communityDeals] = await Promise.all([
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
          forbidden: '无权读取 70 城房价数据，请确认已登录。',
          fallback: '读取 70 城房价数据失败，请稍后重试。',
        });
      }
      return (data ?? []) as Nbs70CityRow[];
    }),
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
          forbidden: '无权读取土地出让数据，请确认已登录。',
          fallback: '读取土地出让数据失败，请稍后重试。',
        });
      }
      return (data ?? []) as XianLandDealRow[];
    }),
    fetchAllPaginatedRows<CommunityDealRow>(async (offset, pageSize) => {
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
          forbidden: '无权读取小区成交数据，请确认已登录。',
          fallback: '读取小区成交数据失败，请稍后重试。',
        });
      }
      return (data ?? []) as CommunityDealRow[];
    }),
  ]);

  if (zjjRes.error) {
    throw mapPostgrestError('real_estate_xian_zjj_monthly', zjjRes.error, {
      forbidden: '无权读取西安网签数据，请确认已登录。',
      fallback: '读取西安网签数据失败，请稍后重试。',
    });
  }
  if (lprRes.error) {
    throw mapPostgrestError('real_estate_lpr_monthly', lprRes.error, {
      forbidden: '无权读取 LPR 数据，请确认已登录。',
      fallback: '读取 LPR 数据失败，请稍后重试。',
    });
  }

  return {
    nbs70,
    zjjMonthly: (zjjRes.data ?? []) as XianZjjMonthlyRow[],
    lprMonthly: (lprRes.data ?? []) as LprMonthlyRow[],
    landDeals,
    communityDeals,
  };
}
