/**
 * 家庭资产负债日序列：范围裁切与折线长表映射。
 */

import type {
  BalanceTrendPoint,
  BalanceTrendRange,
  FamilyBalanceSnapshot,
} from '@/types/family-finance';
import { BALANCE_TREND_TYPES } from '@/types/family-finance';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const TYPE_ORDER = new Map(
  BALANCE_TREND_TYPES.map((type, index) => [type, index] as const)
);

/** Asia/Shanghai 日历今日 YYYY-MM-DD。 */
export function shanghaiTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** 日历日加减（按 UTC 午夜解析 YYYY-MM-DD，避免本地时区偏移）。 */
export function shiftCalendarDate(isoDate: string, deltaDays: number): string {
  const utc = Date.parse(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(utc)) {
    throw new Error(`无效日期: ${isoDate}`);
  }
  return new Date(utc + deltaDays * MS_PER_DAY).toISOString().slice(0, 10);
}

function rangeCutoff(range: BalanceTrendRange, asOfDate: string): string | null {
  if (range === 'all') return null;
  if (range === '90d') return shiftCalendarDate(asOfDate, -90);
  return shiftCalendarDate(asOfDate, -365);
}

/**
 * 按范围过滤快照；始终按日期升序。
 * @param asOfDate 裁切锚点（YYYY-MM-DD），通常为上海日历「今天」
 */
export function filterBalanceSnapshots(
  points: FamilyBalanceSnapshot[],
  range: BalanceTrendRange,
  asOfDate: string
): FamilyBalanceSnapshot[] {
  const cutoff = rangeCutoff(range, asOfDate);
  const filtered = cutoff
    ? points.filter(p => p.date >= cutoff && p.date <= asOfDate)
    : points.filter(p => p.date <= asOfDate);
  return [...filtered].sort((a, b) => a.date.localeCompare(b.date));
}

export interface BalanceTrendWindowResult {
  points: FamilyBalanceSnapshot[];
  /** 最近一次真实快照日期（用于提示是否由前值延续至今日） */
  latestSnapshotDate: string | null;
  /** 本窗口内是否没有新快照，纯由历史前值延续至今 */
  carriedOnly: boolean;
}

/** 总览页实时资产负债合计，用于把趋势图今日点对齐 KPI。 */
export interface BalanceTrendLiveTotals {
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
}

/** 将窗口末日覆写或追加为实时合计，保证 KPI、趋势图与镜像流图口径一致。 */
function applyLiveTotals(
  out: FamilyBalanceSnapshot[],
  effectiveAsOf: string,
  liveTotals?: BalanceTrendLiveTotals
): FamilyBalanceSnapshot[] {
  if (!liveTotals || out.length === 0) return out;
  const last = out[out.length - 1];
  if (last.date === effectiveAsOf) {
    const next = [...out];
    next[next.length - 1] = { date: effectiveAsOf, ...liveTotals };
    return next;
  }
  return [...out, { date: effectiveAsOf, ...liveTotals }];
}

/**
 * 构造用于趋势图渲染的连续时间窗序列（前值结转）：
 * 若用户在「近90天 / 近1年」窗口内未修改账目，资产负债并非归零或无数据，
 * 而是延续窗口起点前的最近一次快照余额至今日，避免图表误呈「暂无数据」。
 */
export function buildBalanceTrendWindow(
  points: FamilyBalanceSnapshot[],
  range: BalanceTrendRange,
  asOfDate: string,
  liveTotals?: BalanceTrendLiveTotals
): BalanceTrendWindowResult {
  if (points.length === 0) {
    return { points: [], latestSnapshotDate: null, carriedOnly: false };
  }

  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const latestSnapshot = sorted[sorted.length - 1];
  // 容错：若本机时钟落后于最新快照日期，以最新快照日作为窗口右端锚点
  const effectiveAsOf =
    latestSnapshot.date > asOfDate ? latestSnapshot.date : asOfDate;

  if (range === 'all') {
    const out = [...sorted];
    if (latestSnapshot.date < effectiveAsOf) {
      out.push({ ...latestSnapshot, date: effectiveAsOf });
    }
    return {
      points: applyLiveTotals(out, effectiveAsOf, liveTotals),
      latestSnapshotDate: latestSnapshot.date,
      carriedOnly: false,
    };
  }

  const cutoff = shiftCalendarDate(effectiveAsOf, range === '90d' ? -90 : -365);
  const inWindow = sorted.filter(
    p => p.date >= cutoff && p.date <= effectiveAsOf
  );

  // 找到窗口起点之前的最后一次快照作为结转前值
  let carryIn: FamilyBalanceSnapshot | null = null;
  for (const p of sorted) {
    if (p.date < cutoff) carryIn = p;
    else break;
  }

  const out: FamilyBalanceSnapshot[] = [];
  if (carryIn && (inWindow.length === 0 || inWindow[0].date > cutoff)) {
    out.push({ ...carryIn, date: cutoff });
  }
  out.push(...inWindow);

  if (out.length > 0) {
    const tail = out[out.length - 1];
    if (tail.date < effectiveAsOf) {
      out.push({ ...tail, date: effectiveAsOf });
    }
  }

  return {
    points: applyLiveTotals(out, effectiveAsOf, liveTotals),
    latestSnapshotDate: latestSnapshot.date,
    carriedOnly: inWindow.length === 0 && out.length > 0,
  };
}

/** 每个快照展开为总资产 / 总负债 / 净资产三条长表点（按类型固定序、再按日期）。 */
export function toBalanceTrendSeries(
  points: FamilyBalanceSnapshot[]
): BalanceTrendPoint[] {
  const series: BalanceTrendPoint[] = [];
  for (const point of points) {
    series.push(
      { date: point.date, type: '总资产', amount: point.totalAssets },
      { date: point.date, type: '总负债', amount: point.totalLiabilities },
      { date: point.date, type: '净资产', amount: point.netWorth }
    );
  }
  return series.sort((a, b) => {
    const typeDiff = (TYPE_ORDER.get(a.type) ?? 0) - (TYPE_ORDER.get(b.type) ?? 0);
    return typeDiff !== 0 ? typeDiff : a.date.localeCompare(b.date);
  });
}
