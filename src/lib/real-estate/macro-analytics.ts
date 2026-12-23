/** 楼市观察全国宏观层纯函数计算（无 UI 依赖）。 */

import type {
  HouseholdLeveragePoint,
  HouseholdMonthlyLoanPoint,
  PrivateDsrAlignedPoint,
  RealEstateDevInvestPoint,
} from './macro-real-estate-dataset';

export type MacroSpanOption = '3y' | '5y' | '10y' | 'all';

export interface DevInvestSummary {
  latest: RealEstateDevInvestPoint;
  previous: RealEstateDevInvestPoint | null;
  deltaPp: number | null;
  peak: RealEstateDevInvestPoint;
  trough: RealEstateDevInvestPoint;
}

export interface LeverageSummary {
  latestQuarter: string;
  cn: number;
  euro: number;
  developed: number;
  emerging: number;
  cnPeakQuarter: string;
  cnPeakVal: number;
}

export interface DsrSummary {
  cnOrigin: number;
  usOrigin: number;
  latestCnOffset: number;
  latestCnQuarter: string;
  latestCnVal: number;
  matchingUsQuarter: string;
  matchingUsVal: number | null;
  cnDeltaFromOriginPp: number;
  usDeltaFromOriginPp: number | null;
}

export interface SameMonthLoanSummary {
  month: number;
  rows: HouseholdMonthlyLoanPoint[];
  latest: HouseholdMonthlyLoanPoint;
  peak: HouseholdMonthlyLoanPoint;
  trough: HouseholdMonthlyLoanPoint;
}

/** 按时间跨度截取按 ym 升序的房地产开发投资序列。 */
export function filterDevInvestBySpan(
  rows: readonly RealEstateDevInvestPoint[],
  span: MacroSpanOption
): RealEstateDevInvestPoint[] {
  if (span === 'all' || rows.length === 0) return [...rows];
  const years = span === '3y' ? 3 : span === '5y' ? 5 : 10;
  const lastYm = rows[rows.length - 1].ym;
  const cutoff = `${Number.parseInt(lastYm.slice(0, 4), 10) - years}${lastYm.slice(4)}`;
  return rows.filter((r) => r.ym >= cutoff);
}

/** 计算全国房地产开发投资核心摘要。 */
export function buildDevInvestSummary(
  rows: readonly RealEstateDevInvestPoint[]
): DevInvestSummary | null {
  if (rows.length === 0) return null;
  const latest = rows[rows.length - 1];
  const previous = rows.length >= 2 ? rows[rows.length - 2] : null;
  let peak = rows[0];
  let trough = rows[0];
  for (const r of rows) {
    if (r.yoy > peak.yoy) peak = r;
    if (r.yoy < trough.yoy) trough = r;
  }
  return {
    latest,
    previous,
    deltaPp: previous ? Number((latest.yoy - previous.yoy).toFixed(2)) : null,
    peak,
    trough,
  };
}

/** 按时间跨度截取 BIS 居民杠杆率季度序列。 */
export function filterLeverageBySpan(
  rows: readonly HouseholdLeveragePoint[],
  span: MacroSpanOption
): HouseholdLeveragePoint[] {
  if (span === 'all' || rows.length === 0) return [...rows];
  const years = span === '3y' ? 3 : span === '5y' ? 5 : 10;
  const lastQ = rows[rows.length - 1].quarter;
  const cutoff = `${Number.parseInt(lastQ.slice(0, 4), 10) - years}${lastQ.slice(4)}`;
  return rows.filter((r) => r.quarter >= cutoff);
}

/** 计算 BIS 居民杠杆率核心摘要。 */
export function buildLeverageSummary(
  rows: readonly HouseholdLeveragePoint[]
): LeverageSummary | null {
  if (rows.length === 0) return null;
  const latest = rows[rows.length - 1];
  let cnPeakQuarter = latest.quarter;
  let cnPeakVal = latest.cn ?? 0;
  for (const r of rows) {
    if (r.cn != null && r.cn > cnPeakVal) {
      cnPeakVal = r.cn;
      cnPeakQuarter = r.quarter;
    }
  }
  return {
    latestQuarter: latest.quarter,
    cn: latest.cn ?? 0,
    euro: latest.euro ?? 0,
    developed: latest.developed ?? 0,
    emerging: latest.emerging ?? 0,
    cnPeakQuarter,
    cnPeakVal,
  };
}

/** 计算中美私营非金融部门偿债率（DSR）周期对比摘要。 */
export function buildDsrSummary(
  rows: readonly PrivateDsrAlignedPoint[]
): DsrSummary | null {
  const origin = rows.find((r) => r.offset === 0);
  const cnRows = rows.filter((r) => r.cn != null);
  if (!origin || origin.cn == null || origin.us == null || cnRows.length === 0) {
    return null;
  }
  const latestCn = cnRows[cnRows.length - 1];
  return {
    cnOrigin: origin.cn,
    usOrigin: origin.us,
    latestCnOffset: latestCn.offset,
    latestCnQuarter: latestCn.cnQuarter,
    latestCnVal: latestCn.cn as number,
    matchingUsQuarter: latestCn.usQuarter,
    matchingUsVal: latestCn.us,
    cnDeltaFromOriginPp: Number(((latestCn.cn as number) - origin.cn).toFixed(1)),
    usDeltaFromOriginPp:
      latestCn.us != null ? Number((latestCn.us - origin.us).toFixed(1)) : null,
  };
}

/** 按指定自然月（1–12）筛选历年同期居民部门新增贷款并计算极值。 */
export function buildSameMonthLoanSummary(
  rows: readonly HouseholdMonthlyLoanPoint[],
  month: number
): SameMonthLoanSummary | null {
  const suffix = `-${String(month).padStart(2, '0')}`;
  const filtered = rows.filter((r) => r.ym.endsWith(suffix));
  if (filtered.length === 0) return null;
  let peak = filtered[0];
  let trough = filtered[0];
  for (const r of filtered) {
    if (r.incYi > peak.incYi) peak = r;
    if (r.incYi < trough.incYi) trough = r;
  }
  return {
    month,
    rows: filtered,
    latest: filtered[filtered.length - 1],
    peak,
    trough,
  };
}
