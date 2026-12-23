/** 宏观经济观察纯函数计算层（无 UI 与副作用依赖）。 */

import type {
  BondYieldPoint,
  BondYieldSummary,
  EconomySpanOption,
  FixedAssetInvestPoint,
  LatestRateSnapshot,
  MoneySupplyPoint,
  MoneySupplySummary,
  MonthlyGrowthSummary,
  RetailSalesPoint,
  SectorPeakInfo,
  SpreadSummary,
  TsfSectorPoint,
  TsfSummary,
  UsChinaSpreadPoint,
  YouthCountrySnapshot,
  YouthUnemploymentPoint,
  YouthUnemploymentSummary,
} from './types';

const SPAN_YEARS: Record<Exclude<EconomySpanOption, 'all'>, number> = {
  '1y': 1,
  '3y': 3,
  '5y': 5,
};

function shiftYmMonths(ym: string, deltaMonths: number): string {
  const total =
    Number.parseInt(ym.slice(0, 4), 10) * 12 +
    (Number.parseInt(ym.slice(5, 7), 10) - 1) +
    deltaMonths;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

/** 按指定时间跨度（1 年 / 3 年 / 5 年 / 全部）截取时间序列（月频严格 12/36/60 个自然月，防御无序输入）。 */
export function filterByDateSpan<T>(
  rows: readonly T[],
  getDate: (row: T) => string,
  span: EconomySpanOption
): T[] {
  if (span === 'all' || rows.length === 0) {
    return [...rows];
  }
  let latestDate = getDate(rows[0]);
  for (let i = 1; i < rows.length; i += 1) {
    const cur = getDate(rows[i]);
    if (cur > latestDate) latestDate = cur;
  }
  const baseYear = Number.parseInt(latestDate.slice(0, 4), 10);
  if (!Number.isFinite(baseYear)) {
    return [...rows];
  }
  const years = SPAN_YEARS[span];
  const cutoff =
    latestDate.length === 7
      ? shiftYmMonths(latestDate, -(years * 12 - 1))
      : `${baseYear - years}${latestDate.slice(4)}`;
  return rows.filter((row) => getDate(row) >= cutoff);
}

/** 提取某列最新有效值及日期。 */
function findLatestSnapshot(
  rows: readonly BondYieldPoint[],
  pick: (row: BondYieldPoint) => number | null
): LatestRateSnapshot {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const val = pick(rows[i]);
    if (val != null && Number.isFinite(val)) {
      return { date: rows[i].date, value: val };
    }
  }
  return { date: '暂无', value: 0 };
}

/** 提取中国 10Y 样本内最低值及对应日期。 */
function findMinCnSnapshot(rows: readonly BondYieldPoint[]): LatestRateSnapshot {
  let best: LatestRateSnapshot | null = null;
  for (const row of rows) {
    if (row.cn == null || !Number.isFinite(row.cn)) continue;
    if (!best || row.cn < best.value) {
      best = { date: row.date, value: row.cn };
    }
  }
  return best ?? { date: '暂无', value: 0 };
}

/** 将百分点利差稳健换算为整数基点（先修正二进制浮点尾差再四舍五入，避免半基点偏差）。 */
function spreadPctToBp(spreadPct: number): number {
  const normalized = Number(spreadPct.toFixed(6));
  return Math.round(normalized * 100);
}

/** 提取两国最新共同交易日利差（BP，与利差卡共用同一计算口径与舍入规则）。 */
function findLatestCommonSpreadBp(
  rows: readonly BondYieldPoint[],
  pickOther: (row: BondYieldPoint) => number | null,
  pickPrecomputed?: (row: BondYieldPoint) => number | null
): { bp: number; date: string } {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const cn = rows[i].cn;
    const other = pickOther(rows[i]);
    if (cn != null && other != null && Number.isFinite(cn) && Number.isFinite(other)) {
      const pre = pickPrecomputed?.(rows[i]);
      const diff = pre != null && Number.isFinite(pre) ? pre : other - cn;
      return { bp: spreadPctToBp(diff), date: rows[i].date };
    }
  }
  return { bp: 0, date: '暂无' };
}

/** 计算中/美/日 10 年期国债收益率 KPI 摘要。 */
export function buildBondYieldSummary(rows: readonly BondYieldPoint[]): BondYieldSummary {
  const cn = findLatestSnapshot(rows, (r) => r.cn);
  const us = findLatestSnapshot(rows, (r) => r.us);
  const jp = findLatestSnapshot(rows, (r) => r.jp);
  const usCommon = findLatestCommonSpreadBp(rows, (r) => r.us, (r) => r.spread);
  const jpCommon = findLatestCommonSpreadBp(rows, (r) => r.jp);
  return {
    cn,
    us,
    jp,
    usMinusCnBp: usCommon.bp,
    usCnCommonDate: usCommon.date,
    jpMinusCnBp: jpCommon.bp,
    jpCnCommonDate: jpCommon.date,
    cnLow: findMinCnSnapshot(rows),
  };
}

/** 构造中美双边共同交易日利差序列（美 10Y − 中 10Y）。 */
export function buildSpreadSeries(
  rows: readonly BondYieldPoint[],
  span: EconomySpanOption
): UsChinaSpreadPoint[] {
  const bilateral: UsChinaSpreadPoint[] = [];
  for (const row of rows) {
    if (row.cn == null || row.us == null || row.spread == null) continue;
    bilateral.push({
      date: row.date,
      cn: row.cn,
      us: row.us,
      spread: row.spread,
    });
  }
  return filterByDateSpan(bilateral, (r) => r.date, span);
}

/** 计算中美 10 年期利差全量摘要（最新值、历史峰值与低点）。 */
export function buildSpreadSummary(rows: readonly BondYieldPoint[]): SpreadSummary | null {
  const bilateral = buildSpreadSeries(rows, 'all');
  if (bilateral.length === 0) return null;
  let peak = bilateral[0];
  let trough = bilateral[0];
  for (const item of bilateral) {
    if (item.spread > peak.spread) peak = item;
    if (item.spread < trough.spread) trough = item;
  }
  return {
    latest: bilateral[bilateral.length - 1],
    peak,
    trough,
  };
}

/** 查找单个社融分部门的历史峰值。 */
function findSectorPeak(
  rows: readonly TsfSectorPoint[],
  pick: (row: TsfSectorPoint) => number
): SectorPeakInfo {
  let best = rows[0];
  for (const row of rows) {
    if (pick(row) > pick(best)) {
      best = row;
    }
  }
  return { ym: best.ym, value: pick(best) };
}

/** 计算社融分部门核心摘要（最新值与三部门历史峰值）。 */
export function buildTsfSummary(rows: readonly TsfSectorPoint[]): TsfSummary | null {
  if (rows.length === 0) return null;
  return {
    latest: rows[rows.length - 1],
    corpPeak: findSectorPeak(rows, (r) => r.corp),
    govPeak: findSectorPeak(rows, (r) => r.gov),
    householdPeak: findSectorPeak(rows, (r) => r.household),
  };
}

/** 计算月度同比序列的核心摘要（最新值、前值、变化百分点与极值）。 */
export function buildMonthlyGrowthSummary<T extends { yoy: number }>(
  rows: readonly T[]
): MonthlyGrowthSummary<T> | null {
  if (rows.length === 0) return null;
  const latest = rows[rows.length - 1];
  const previous = rows.length >= 2 ? rows[rows.length - 2] : null;
  let peak = rows[0];
  let trough = rows[0];
  for (const row of rows) {
    if (row.yoy > peak.yoy) peak = row;
    if (row.yoy < trough.yoy) trough = row;
  }
  return {
    latest,
    previous,
    deltaPp: previous ? Number((latest.yoy - previous.yoy).toFixed(2)) : null,
    peak,
    trough,
  };
}

/** 构造社零月度摘要。 */
export function buildRetailSummary(
  rows: readonly RetailSalesPoint[]
): MonthlyGrowthSummary<RetailSalesPoint> | null {
  return buildMonthlyGrowthSummary(rows);
}

/** 构造固定资产投资月度摘要。 */
export function buildFaiSummary(
  rows: readonly FixedAssetInvestPoint[]
): MonthlyGrowthSummary<FixedAssetInvestPoint> | null {
  return buildMonthlyGrowthSummary(rows);
}

/** 计算 M1 / M2 同比及剪刀差核心摘要（最新值、环比变化与极值）。 */
export function buildMoneySupplySummary(
  rows: readonly MoneySupplyPoint[]
): MoneySupplySummary | null {
  if (rows.length === 0) return null;
  const latest = rows[rows.length - 1];
  const previous = rows.length >= 2 ? rows[rows.length - 2] : null;
  let peak = rows[0];
  let trough = rows[0];
  for (const row of rows) {
    if (row.scissors > peak.scissors) peak = row;
    if (row.scissors < trough.scissors) trough = row;
  }
  return {
    latest,
    previous,
    scissorsDeltaPp: previous
      ? Number((latest.scissors - previous.scissors).toFixed(2))
      : null,
    peak,
    trough,
  };
}

/** 格式化带正负号的数值文案，消除 -0.0 显示。 */
export function formatSignedNumber(
  value: number | null | undefined,
  decimals = 2,
  suffix = '%'
): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const epsilon = Math.pow(10, -(decimals + 1)) * 5;
  const normalized = Math.abs(value) < epsilon ? 0 : value;
  const sign = normalized > 0 ? '+' : '';
  return `${sign}${normalized.toFixed(decimals)}${suffix}`;
}

/** 将百分点利差格式化为带符号基点（BP）。 */
export function formatBp(spreadPct: number | null | undefined): string {
  if (spreadPct == null || !Number.isFinite(spreadPct)) return '—';
  const bp = spreadPctToBp(spreadPct);
  const sign = bp > 0 ? '+' : '';
  return `${sign}${bp} BP`;
}

function findLatestYouth(
  rows: readonly YouthUnemploymentPoint[],
  pick: (r: YouthUnemploymentPoint) => number | null
): YouthCountrySnapshot {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const val = pick(rows[i]);
    if (val != null && Number.isFinite(val)) {
      return { ym: rows[i].ym, value: val };
    }
  }
  return { ym: null, value: null };
}

function findCnNewCaliberPeak(
  rows: readonly YouthUnemploymentPoint[]
): { value: number | null; yms: string[] } {
  let maxVal: number | null = null;
  let yms: string[] = [];
  for (const r of rows) {
    if (r.ym < '2023-12' || r.cn == null || !Number.isFinite(r.cn)) continue;
    if (maxVal == null || r.cn > maxVal + 1e-9) {
      maxVal = r.cn;
      yms = [r.ym];
    } else if (Math.abs(r.cn - maxVal) <= 1e-9) {
      yms.push(r.ym);
    }
  }
  return { value: maxVal, yms };
}

/** 计算全球主要经济体青年失业率各国最新快照与新口径高点。 */
export function buildYouthUnemploymentSummary(
  rows: readonly YouthUnemploymentPoint[]
): YouthUnemploymentSummary {
  return {
    cn: findLatestYouth(rows, (r) => r.cn),
    us: findLatestYouth(rows, (r) => r.us),
    eu: findLatestYouth(rows, (r) => r.eu),
    uk: findLatestYouth(rows, (r) => r.uk),
    kr: findLatestYouth(rows, (r) => r.kr),
    jp: findLatestYouth(rows, (r) => r.jp),
    cnNewCaliberPeak: findCnNewCaliberPeak(rows),
  };
}
