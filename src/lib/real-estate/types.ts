/** 西安楼市数据看板领域类型定义。 */

/** 国家统计局 70 城二手住宅价格指数（单月单城） */
export interface Nbs70CityRow {
  ym: string;
  city: string;
  all_mom: number | null;
  all_yoy: number | null;
  mid_mom: number | null;
  mid_yoy: number | null;
  base_year: number;
  published_date: string | null;
  source_url: string;
}

/** 西安市住建局二手住宅月度网签 */
export interface XianZjjMonthlyRow {
  ym: string;
  total_area_wan_sqm: number | null;
  res_units: number;
  res_area_wan_sqm: number;
  published_date: string | null;
  source_url: string;
}

/** 中国货币网 LPR 月度报价 */
export interface LprMonthlyRow {
  ym: string;
  published_date: string;
  lpr_1y: number;
  lpr_5y: number;
  source_url: string;
}

/** 西安市公共资源交易中心住宅及商住用地成交明细 */
export interface XianLandDealRow {
  deal_date: string;
  ym: string;
  parcel_code: string;
  district: string;
  location: string;
  land_use: string;
  area_mu: number;
  max_gfa_sqm: number | null;
  deal_price_wan: number;
  floor_price_yuan: number | null;
  buyer: string;
  source_url: string;
}

/** 重点小区二手房成交记录（个人提供截图导入） */
export interface CommunityDealRow {
  id: number;
  deal_date: string;
  ym: string;
  community_name: string;
  area_sqm: number;
  total_price_wan: number;
  unit_price_yuan: number;
  unit_price_approx: boolean;
  layout: string;
  source: string;
}

/** 重点小区住宅租赁成交记录（个人提供截图导入） */
export interface CommunityRentalRow {
  id: number;
  deal_date: string;
  ym: string;
  community_name: string;
  listing_id: string;
  area_sqm: number;
  list_rent_yuan: number | null;
  deal_rent_yuan: number;
  layout: string;
  floor_info: string;
  orientation: string;
  source: string;
}

/** 看板完整只读数据集 */
export interface RealEstateDataset {
  nbs70: Nbs70CityRow[];
  zjjMonthly: XianZjjMonthlyRow[];
  lprMonthly: LprMonthlyRow[];
  landDeals: XianLandDealRow[];
  communityDeals: CommunityDealRow[];
  communityRentals: CommunityRentalRow[];
}

export type TimeSpanOption = '1y' | '3y' | '5y' | 'all';
export type NbsScopeOption = 'all' | 'mid';
export type VolumeModeOption = 'monthly' | 'cny';
export type LandPeriodOption = 'quarter' | 'month';
export type CommunitySizeOption = 'all' | 'near' | 'exact';
