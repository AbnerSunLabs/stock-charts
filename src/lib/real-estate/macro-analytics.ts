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
  cn: number | null;
  euro: number | null;
  developed: number | null;
  emerging: number | null;
  cnPeakQuarter: string | null;
  cnPeakVal: number | null;
}

export interface DsrSummary {
  cnOrigin: number;
  usOrigin: number;
  latestCnOffset: number;
  latestCnQuarter: string;
  latestCnVal: number;
  matchingUsQuarter: string;
  matchingUsVal: number | null;
  usPostOriginTrough: number | null;
  usPostOriginTroughQuarter: string | null;
  usAtEndVal: number | null;
  usAtEndQuarter: string | null;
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

function shiftYm(ym: string, deltaMonths: number): string {
  const total =
    Number.parseInt(ym.slice(0, 4), 10) * 12 +
    (Number.parseInt(ym.slice(5, 7), 10) - 1) +
    deltaMonths;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

function shiftQuarter(quarter: string, deltaQuarters: number): string {
  const y0 = Number.parseInt(quarter.slice(0, 4), 10);
  const q0 = Number.parseInt(quarter.slice(6), 10);
  const total = y0 * 4 + (q0 - 1) + deltaQuarters;
  const y = Math.floor(total / 4);
  const q = (total % 4) + 1;
  return `${String(y).padStart(4, '0')}-Q${q}`;
}

/** 按严格自然月跨度截取房地产开发投资序列（3 年 = 36 月、5 年 = 60 月，防御无序输入）。 */
export function filterDevInvestBySpan(
  rows: readonly RealEstateDevInvestPoint[],
  span: MacroSpanOption
): RealEstateDevInvestPoint[] {
  if (span === 'all' || rows.length === 0) return [...rows];
  const years = span === '3y' ? 3 : span === '5y' ? 5 : 10;
  let lastYm = rows[0].ym;
  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i].ym > lastYm) lastYm = rows[i].ym;
  }
  const cutoff = shiftYm(lastYm, -(years * 12 - 1));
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

/** 按严格季度跨度截取 BIS 居民杠杆率序列（5 年 = 20 季、10 年 = 40 季，防御无序输入）。 */
export function filterLeverageBySpan(
  rows: readonly HouseholdLeveragePoint[],
  span: MacroSpanOption
): HouseholdLeveragePoint[] {
  if (span === 'all' || rows.length === 0) return [...rows];
  const years = span === '3y' ? 3 : span === '5y' ? 5 : 10;
  let lastQ = rows[0].quarter;
  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i].quarter > lastQ) lastQ = rows[i].quarter;
  }
  const cutoff = shiftQuarter(lastQ, -(years * 4 - 1));
  return rows.filter((r) => r.quarter >= cutoff);
}

/** 计算 BIS 居民杠杆率核心摘要（缺失数据保持 null，不伪造 0%）。 */
export function buildLeverageSummary(
  rows: readonly HouseholdLeveragePoint[]
): LeverageSummary | null {
  if (rows.length === 0) return null;
  const latest = rows[rows.length - 1];
  let cnPeakQuarter: string | null = null;
  let cnPeakVal: number | null = null;
  for (const r of rows) {
    if (r.cn != null && Number.isFinite(r.cn) && (cnPeakVal == null || r.cn > cnPeakVal)) {
      cnPeakVal = r.cn;
      cnPeakQuarter = r.quarter;
    }
  }
  return {
    latestQuarter: latest.quarter,
    cn: latest.cn != null && Number.isFinite(latest.cn) ? latest.cn : null,
    euro: latest.euro != null && Number.isFinite(latest.euro) ? latest.euro : null,
    developed:
      latest.developed != null && Number.isFinite(latest.developed) ? latest.developed : null,
    emerging:
      latest.emerging != null && Number.isFinite(latest.emerging) ? latest.emerging : null,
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
  let usPostOriginTrough: number | null = null;
  let usPostOriginTroughQuarter: string | null = null;
  for (const r of rows) {
    if (r.offset >= 0 && r.us != null && Number.isFinite(r.us)) {
      if (usPostOriginTrough == null || r.us < usPostOriginTrough) {
        usPostOriginTrough = r.us;
        usPostOriginTroughQuarter = r.usQuarter;
      }
    }
  }
  const endRow = rows[rows.length - 1];
  return {
    cnOrigin: origin.cn,
    usOrigin: origin.us,
    latestCnOffset: latestCn.offset,
    latestCnQuarter: latestCn.cnQuarter,
    latestCnVal: latestCn.cn as number,
    matchingUsQuarter: latestCn.usQuarter,
    matchingUsVal: latestCn.us,
    usPostOriginTrough,
    usPostOriginTroughQuarter,
    usAtEndVal: endRow?.us ?? null,
    usAtEndQuarter: endRow?.usQuarter ?? null,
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
