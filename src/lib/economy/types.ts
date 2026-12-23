/** 宏观经济观察看板领域类型定义（纯类型层，无运行时依赖）。 */

/** 时间跨度筛选选项。 */
export type EconomySpanOption = '1y' | '3y' | '5y' | 'all';

/** 中/美/日 10 年期国债收益率单日记录（单位：%）。 */
export interface BondYieldPoint {
  /** 交易日（YYYY-MM-DD） */
  date: string;
  /** 中国 10 年期国债收益率（%），休市为 null */
  cn: number | null;
  /** 美国 10 年期国债收益率（%），休市为 null */
  us: number | null;
  /** 日本 10 年期国债收益率（%），休市为 null */
  jp: number | null;
  /** 中美 10 年期利差 = 美国 10Y − 中国 10Y（百分点），任一休市为 null */
  spread: number | null;
}

/** 中美双边共同交易日利差记录。 */
export interface UsChinaSpreadPoint {
  date: string;
  cn: number;
  us: number;
  /** 美 10Y − 中 10Y（百分点） */
  spread: number;
}

/** 中国政府、非金融企业及居民部门社融增量（过去 12 个月滚动求和，单位：万亿元）。 */
export interface TsfSectorPoint {
  /** 月份（YYYY-MM） */
  ym: string;
  /** 非金融企业部门 12 个月滚动净融资（万亿元） */
  corp: number;
  /** 政府部门（政府债券）12 个月滚动净融资（万亿元） */
  gov: number;
  /** 居民部门（住户人民币贷款）12 个月净增量（万亿元） */
  household: number;
  /** 全口径社融 12 个月滚动增量合计（万亿元） */
  total: number;
}

/** 中国社会消费品零售总额月度记录。 */
export interface RetailSalesPoint {
  /** 月份（YYYY-MM） */
  ym: string;
  /** 当月同比（%）；每年 2 月取 1—2 月累计同比 */
  yoy: number;
  /** 当月零售总额（亿元），2 月合并口径为 null */
  total: number | null;
  /** 年内累计同比（%） */
  accYoy: number | null;
  /** 是否为 1—2 月合并口径 */
  isCombinedJanFeb: boolean;
}

/** 中国固定资产投资（不含农户）年内累计同比月度记录。 */
export interface FixedAssetInvestPoint {
  /** 月份（YYYY-MM，每年 2—12 月共 11 期） */
  ym: string;
  /** 可比口径累计同比（%） */
  yoy: number;
  /** 年内累计投资完成额（亿元） */
  amount: number | null;
}

/** 中国货币供应量 M1 / M2 同比及剪刀差月度记录。 */
export interface MoneySupplyPoint {
  /** 月份（YYYY-MM） */
  ym: string;
  /** M1 同比增速（%） */
  m1Yoy: number;
  /** M2 同比增速（%） */
  m2Yoy: number;
  /** M1 − M2 剪刀差（百分点） */
  scissors: number;
  /** M1 余额（万亿元） */
  m1Balance: number | null;
  /** M2 余额（万亿元） */
  m2Balance: number | null;
}

/** M1 / M2 剪刀差核心摘要。 */
export interface MoneySupplySummary {
  latest: MoneySupplyPoint;
  previous: MoneySupplyPoint | null;
  /** 剪刀差较上月变化（百分点） */
  scissorsDeltaPp: number | null;
  /** 样本内剪刀差最高点 */
  peak: MoneySupplyPoint;
  /** 样本内剪刀差最低点 */
  trough: MoneySupplyPoint;
}

/** 全球主要经济体青年失业率月度记录（单位：%）。 */
export interface YouthUnemploymentPoint {
  ym: string;
  /** 中国 16–24 岁（2023-07 至 2023-11 暂停发布为 null；2023-12 起不含在校生） */
  cn: number | null;
  /** 美国 16–24 岁 */
  us: number | null;
  /** 日本 15–24 岁 */
  jp: number | null;
  /** 英国 16–24 岁 */
  uk: number | null;
  /** 韩国 15–24 岁 */
  kr: number | null;
  /** 欧盟 27 国 25 岁以下 */
  eu: number | null;
}

/** 单一经济体青年失业率最新快照。 */
export interface YouthCountrySnapshot {
  ym: string | null;
  value: number | null;
}

/** 全球主要经济体青年失业率核心摘要。 */
export interface YouthUnemploymentSummary {
  cn: YouthCountrySnapshot;
  us: YouthCountrySnapshot;
  eu: YouthCountrySnapshot;
  uk: YouthCountrySnapshot;
  kr: YouthCountrySnapshot;
  jp: YouthCountrySnapshot;
  /** 中国新口径（2023-12 起）历史高点及并列月份 */
  cnNewCaliberPeak: { value: number | null; yms: string[] };
}

/** 外部官方数据来源链接。 */
export interface EconomySourceLink {
  href: string;
  label: string;
}

/** 单条指标最新快照。 */
export interface LatestRateSnapshot {
  date: string;
  value: number;
}

/** 三国 10 年期国债收益率核心摘要。 */
export interface BondYieldSummary {
  cn: LatestRateSnapshot;
  us: LatestRateSnapshot;
  jp: LatestRateSnapshot;
  /** 最新共同交易日美中利差（BP） */
  usMinusCnBp: number;
  /** 美中利差共同交易日 */
  usCnCommonDate: string;
  /** 最新共同交易日日中利差（BP） */
  jpMinusCnBp: number;
  /** 日中利差共同交易日 */
  jpCnCommonDate: string;
  /** 中国 10Y 样本内最低值及日期 */
  cnLow: LatestRateSnapshot;
}

/** 中美 10 年期利差核心摘要。 */
export interface SpreadSummary {
  latest: UsChinaSpreadPoint;
  peak: UsChinaSpreadPoint;
  /** 样本内利差最低点 */
  trough: UsChinaSpreadPoint;
}

/** 单部门社融峰值信息。 */
export interface SectorPeakInfo {
  ym: string;
  value: number;
}

/** 社融分部门核心摘要。 */
export interface TsfSummary {
  latest: TsfSectorPoint;
  corpPeak: SectorPeakInfo;
  govPeak: SectorPeakInfo;
  householdPeak: SectorPeakInfo;
}

/** 月度增速指标摘要（社零 / 固投共用）。 */
export interface MonthlyGrowthSummary<T> {
  latest: T;
  previous: T | null;
  /** 较上期变化（百分点） */
  deltaPp: number | null;
  peak: T;
  trough: T;
}
