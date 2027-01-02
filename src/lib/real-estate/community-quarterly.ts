import type { CommunityDealRow } from '@/lib/real-estate/types';

/** 各重点小区主力户型标准面积配置（㎡）。 */
export const COMMUNITY_FLOOR_PLAN_SPECS: Readonly<Record<string, readonly number[]>> = {
  中海天谷时代: [118, 128, 132, 143],
  中海学仕里: [113, 130, 143, 168],
  保利天汇: [128, 141],
  保利云谷天汇: [125, 142],
  中国铁建西派樘樾: [171, 190, 222],
  苏宁云著: [101, 108, 120, 129, 145, 164],
  云水天境: [139, 143, 166, 192],
};

/** 实测面积归类至标准户型的最大允许容差（±3㎡）。 */
export const FLOOR_PLAN_AREA_TOLERANCE_SQM = 3;

/** 季度拆解卡片默认展示的小区名称。 */
export const DEFAULT_QUARTERLY_COMMUNITY = '中海天谷时代';

/** 未命中任何标准户型档时的兜底分组名。 */
export const OTHER_FLOOR_PLAN_LABEL = '其他';

/** 季度对比口径：环比（较上季）或同比（较去年同季）。 */
export type QuarterCompareMode = 'qoq' | 'yoy';

/** 年份筛选值：具体年份字符串（如 '2026'）或 'all'。 */
export type QuarterYearFilter = 'all' | string;

/** 单个户型在基期与当期的成交配对状态。 */
export type FloorPlanMatchStatus =
  | 'matched'
  | 'cur_missing'
  | 'base_missing'
  | 'both_missing';

/** 单期某户型的面积与面积加权均价汇总。 */
interface FloorPlanBucket {
  count: number;
  areaSqm: number;
  weightedAvgPrice: number;
  share: number;
}

/** 单季度面积加权汇总。 */
interface QuarterAggregate {
  quarter: string;
  dealCount: number;
  totalAreaSqm: number;
  avgPriceYuan: number;
  plans: Record<string, FloorPlanBucket>;
}

/** 单个对比口径（环比/同比）的摘要结果。 */
export interface QuarterChangeSummary {
  baseQuarter: string;
  baseDealCount: number;
  baseAvgPrice: number;
  deltaYuan: number;
  deltaPct: number | null;
  priceEffectYuan: number;
  priceEffectPct: number | null;
  structureEffectYuan: number;
  structureEffectPct: number | null;
  matchedPlanCount: number;
}

/** 季度总览表中的单行数据。 */
export interface CommunityQuarterRow {
  quarter: string;
  dealCount: number;
  totalAreaSqm: number;
  avgPriceYuan: number | null;
  qoq: QuarterChangeSummary | null;
  yoy: QuarterChangeSummary | null;
}

/** 小区季度总览结果。 */
export interface CommunityQuarterlyOverview {
  communityName: string;
  totalDealCount: number;
  latestDealDate: string | null;
  availableYears: string[];
  floorPlanLabels: string[];
  rows: CommunityQuarterRow[];
}

/** 下钻明细中的单个户型拆解行。 */
export interface CommunityFloorPlanDecomposition {
  planLabel: string;
  status: FloorPlanMatchStatus;
  baseCount: number;
  curCount: number;
  baseAvgPrice: number | null;
  curAvgPrice: number | null;
  priceDeltaYuan: number | null;
  baseShare: number;
  curShare: number;
  shareDelta: number;
  /** 两期共同成交户型返回具体价格效应；单期无成交或两期均无成交返回 null。 */
  priceEffectYuan: number | null;
  /** 至少一期有成交返回具体结构效应；两期均无成交返回 null。 */
  structureEffectYuan: number | null;
}

/** 某小区某季度环比或同比的完整结构拆解。 */
export interface CommunityQuarterDecomposition {
  communityName: string;
  quarter: string;
  baseQuarter: string;
  mode: QuarterCompareMode;
  altModeAvailable: boolean;
  baseDealCount: number;
  curDealCount: number;
  baseAvgPrice: number;
  curAvgPrice: number;
  totalDeltaYuan: number;
  totalDeltaPct: number | null;
  priceEffectYuan: number;
  priceEffectPct: number | null;
  structureEffectYuan: number;
  structureEffectPct: number | null;
  matchedPlanCount: number;
  items: CommunityFloorPlanDecomposition[];
}

/** 将 YYYY-MM-DD（或 YYYY-MM）转换为自然季度键（如 2026-Q4）。 */
export function toQuarterKey(dateStr: string): string | null {
  const match = /^(\d{4})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  if (!Number.isFinite(year) || month < 1 || month > 12) return null;
  const quarter = Math.floor((month - 1) / 3) + 1;
  return `${String(year).padStart(4, '0')}-Q${quarter}`;
}

/** 根据对比口径计算基期季度键（qoq 取上一季，yoy 取去年同季）。 */
export function getBaseQuarterKey(
  quarter: string,
  mode: QuarterCompareMode
): string | null {
  const match = /^(\d{4})-Q([1-4])$/.exec(quarter);
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const q = Number.parseInt(match[2], 10);
  if (mode === 'yoy') {
    return `${String(year - 1).padStart(4, '0')}-Q${q}`;
  }
  return q === 1
    ? `${String(year - 1).padStart(4, '0')}-Q4`
    : `${String(year).padStart(4, '0')}-Q${q - 1}`;
}

/** 返回小区的主力标准户型标签列表（如 ['118㎡', '128㎡', '132㎡', '143㎡']）。 */
export function getCommunityFloorPlanLabels(communityName: string): string[] {
  const specs = COMMUNITY_FLOOR_PLAN_SPECS[communityName] ?? [];
  return specs.map(area => `${area}㎡`);
}

/** 将单笔成交的实测面积归类到小区标准户型，超出容差时归入「其他」。 */
export function classifyCommunityFloorPlan(
  communityName: string,
  areaSqm: number
): string {
  if (!Number.isFinite(areaSqm) || areaSqm <= 0) return OTHER_FLOOR_PLAN_LABEL;
  const specs = COMMUNITY_FLOOR_PLAN_SPECS[communityName] ?? [];
  let bestArea: number | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const stdArea of specs) {
    const diff = Math.abs(areaSqm - stdArea);
    if (diff <= FLOOR_PLAN_AREA_TOLERANCE_SQM && diff < bestDiff) {
      bestArea = stdArea;
      bestDiff = diff;
    }
  }
  return bestArea !== null ? `${bestArea}㎡` : OTHER_FLOOR_PLAN_LABEL;
}

/** 聚合单季度内的总面积、面积加权均价及各户型占比。 */
function aggregateSingleQuarter(
  communityName: string,
  quarter: string,
  rows: readonly CommunityDealRow[]
): QuarterAggregate | null {
  let totalAreaSqm = 0;
  let totalAmount = 0;
  let validDealCount = 0;
  const accum = new Map<string, { count: number; area: number; amount: number }>();

  for (const row of rows) {
    if (
      !Number.isFinite(row.area_sqm) ||
      row.area_sqm <= 0 ||
      !Number.isFinite(row.unit_price_yuan) ||
      row.unit_price_yuan <= 0
    ) {
      continue;
    }
    validDealCount += 1;
    const dealAmount = row.unit_price_yuan * row.area_sqm;
    totalAreaSqm += row.area_sqm;
    totalAmount += dealAmount;

    const label = classifyCommunityFloorPlan(communityName, row.area_sqm);
    const prev = accum.get(label);
    if (prev) {
      prev.count += 1;
      prev.area += row.area_sqm;
      prev.amount += dealAmount;
    } else {
      accum.set(label, { count: 1, area: row.area_sqm, amount: dealAmount });
    }
  }

  if (totalAreaSqm <= 0) return null;

  const plans: Record<string, FloorPlanBucket> = {};
  Array.from(accum.entries()).forEach(([label, item]) => {
    plans[label] = {
      count: item.count,
      areaSqm: item.area,
      weightedAvgPrice: item.amount / item.area,
      share: item.area / totalAreaSqm,
    };
  });

  return {
    quarter,
    dealCount: validDealCount,
    totalAreaSqm,
    avgPriceYuan: totalAmount / totalAreaSqm,
    plans,
  };
}

/** 按小区汇总所有有效季度的面积加权数据。 */
function buildQuarterAggregateMap(
  deals: readonly CommunityDealRow[],
  communityName: string
): { map: Map<string, QuarterAggregate>; communityRows: CommunityDealRow[] } {
  const communityRows = deals.filter(row => row.community_name === communityName);
  const grouped = new Map<string, CommunityDealRow[]>();

  for (const row of communityRows) {
    const qKey = toQuarterKey(row.deal_date) ?? toQuarterKey(row.ym);
    if (!qKey) continue;
    const list = grouped.get(qKey);
    if (list) list.push(row);
    else grouped.set(qKey, [row]);
  }

  const map = new Map<string, QuarterAggregate>();
  Array.from(grouped.entries()).forEach(([qKey, list]) => {
    const agg = aggregateSingleQuarter(communityName, qKey, list);
    if (agg) map.set(qKey, agg);
  });
  return { map, communityRows };
}

/** 计算单个户型在两期之间的价格效应与结构效应。 */
function buildFloorPlanItem(
  planLabel: string,
  base: FloorPlanBucket | undefined,
  cur: FloorPlanBucket | undefined
): CommunityFloorPlanDecomposition {
  const baseShare = base?.share ?? 0;
  const curShare = cur?.share ?? 0;
  const baseAvgPrice = base?.weightedAvgPrice ?? null;
  const curAvgPrice = cur?.weightedAvgPrice ?? null;

  if (base && cur) {
    const priceDeltaYuan = cur.weightedAvgPrice - base.weightedAvgPrice;
    return {
      planLabel,
      status: 'matched',
      baseCount: base.count,
      curCount: cur.count,
      baseAvgPrice,
      curAvgPrice,
      priceDeltaYuan,
      baseShare,
      curShare,
      shareDelta: curShare - baseShare,
      priceEffectYuan: baseShare * priceDeltaYuan,
      structureEffectYuan: cur.weightedAvgPrice * (curShare - baseShare),
    };
  }

  if (base && !cur) {
    return {
      planLabel,
      status: 'cur_missing',
      baseCount: base.count,
      curCount: 0,
      baseAvgPrice,
      curAvgPrice: null,
      priceDeltaYuan: null,
      baseShare,
      curShare: 0,
      shareDelta: -baseShare,
      priceEffectYuan: null,
      structureEffectYuan: base.weightedAvgPrice * (0 - baseShare),
    };
  }

  if (!base && cur) {
    return {
      planLabel,
      status: 'base_missing',
      baseCount: 0,
      curCount: cur.count,
      baseAvgPrice: null,
      curAvgPrice,
      priceDeltaYuan: null,
      baseShare: 0,
      curShare,
      shareDelta: curShare,
      priceEffectYuan: null,
      structureEffectYuan: cur.weightedAvgPrice * curShare,
    };
  }

  return {
    planLabel,
    status: 'both_missing',
    baseCount: 0,
    curCount: 0,
    baseAvgPrice: null,
    curAvgPrice: null,
    priceDeltaYuan: null,
    baseShare: 0,
    curShare: 0,
    shareDelta: 0,
    priceEffectYuan: null,
    structureEffectYuan: null,
  };
}

/** 构造两期对比的有序户型列表（主力户型在前，兜底在后，两期均无成交置底）。 */
function buildOrderedPlanKeys(
  communityName: string,
  baseAgg: QuarterAggregate,
  curAgg: QuarterAggregate
): string[] {
  const ordered = getCommunityFloorPlanLabels(communityName);
  const extraKeys = new Set([
    ...Object.keys(baseAgg.plans),
    ...Object.keys(curAgg.plans),
  ]);
  Array.from(extraKeys).forEach(key => {
    if (!ordered.includes(key)) ordered.push(key);
  });
  return ordered;
}

/** 对已聚合的两个季度执行价格效应与结构效应拆解。 */
function decomposeAggregates(
  communityName: string,
  mode: QuarterCompareMode,
  curAgg: QuarterAggregate,
  baseAgg: QuarterAggregate,
  altModeAvailable: boolean
): CommunityQuarterDecomposition {
  const planKeys = buildOrderedPlanKeys(communityName, baseAgg, curAgg);
  const items = planKeys.map(key =>
    buildFloorPlanItem(key, baseAgg.plans[key], curAgg.plans[key])
  );

  // 两期均无成交的户型排到末尾，保留主力户型全貌而不干扰核心行
  items.sort((a, b) => {
    const aEmpty = a.status === 'both_missing' ? 1 : 0;
    const bEmpty = b.status === 'both_missing' ? 1 : 0;
    return aEmpty - bEmpty;
  });

  let priceEffectYuan = 0;
  let structureEffectYuan = 0;
  let matchedPlanCount = 0;
  for (const item of items) {
    if (item.status === 'matched') {
      matchedPlanCount += 1;
      priceEffectYuan += item.priceEffectYuan ?? 0;
    }
    structureEffectYuan += item.structureEffectYuan ?? 0;
  }

  const totalDeltaYuan = curAgg.avgPriceYuan - baseAgg.avgPriceYuan;
  const totalDeltaPct =
    baseAgg.avgPriceYuan > 0 ? (totalDeltaYuan / baseAgg.avgPriceYuan) * 100 : null;
  const priceEffectPct =
    baseAgg.avgPriceYuan > 0 ? (priceEffectYuan / baseAgg.avgPriceYuan) * 100 : null;
  const structureEffectPct =
    baseAgg.avgPriceYuan > 0 ? (structureEffectYuan / baseAgg.avgPriceYuan) * 100 : null;

  return {
    communityName,
    quarter: curAgg.quarter,
    baseQuarter: baseAgg.quarter,
    mode,
    altModeAvailable,
    baseDealCount: baseAgg.dealCount,
    curDealCount: curAgg.dealCount,
    baseAvgPrice: baseAgg.avgPriceYuan,
    curAvgPrice: curAgg.avgPriceYuan,
    totalDeltaYuan,
    totalDeltaPct,
    priceEffectYuan,
    priceEffectPct,
    structureEffectYuan,
    structureEffectPct,
    matchedPlanCount,
    items,
  };
}

/** 将拆解结果提炼为季度总览表所需的环比/同比摘要。 */
function toChangeSummary(
  decomposition: CommunityQuarterDecomposition | null
): QuarterChangeSummary | null {
  if (!decomposition) return null;
  return {
    baseQuarter: decomposition.baseQuarter,
    baseDealCount: decomposition.baseDealCount,
    baseAvgPrice: decomposition.baseAvgPrice,
    deltaYuan: decomposition.totalDeltaYuan,
    deltaPct: decomposition.totalDeltaPct,
    priceEffectYuan: decomposition.priceEffectYuan,
    priceEffectPct: decomposition.priceEffectPct,
    structureEffectYuan: decomposition.structureEffectYuan,
    structureEffectPct: decomposition.structureEffectPct,
    matchedPlanCount: decomposition.matchedPlanCount,
  };
}

/** 根据年份筛选条件确定季度总览需要展示的连续季度顺序（全部模式下补全首尾之间的无成交空季）。 */
function resolveVisibleQuarters(
  map: Map<string, QuarterAggregate>,
  yearFilter: QuarterYearFilter
): string[] {
  if (yearFilter !== 'all') {
    return [`${yearFilter}-Q1`, `${yearFilter}-Q2`, `${yearFilter}-Q3`, `${yearFilter}-Q4`];
  }
  const sorted = Array.from(map.keys()).sort();
  if (sorted.length <= 1) return sorted;
  const startMatch = /^(\d{4})-Q([1-4])$/.exec(sorted[0]);
  const endMatch = /^(\d{4})-Q([1-4])$/.exec(sorted[sorted.length - 1]);
  if (!startMatch || !endMatch) return sorted;

  const startIdx = Number(startMatch[1]) * 4 + (Number(startMatch[2]) - 1);
  const endIdx = Number(endMatch[1]) * 4 + (Number(endMatch[2]) - 1);
  const full: string[] = [];
  for (let idx = startIdx; idx <= endIdx; idx += 1) {
    const year = Math.floor(idx / 4);
    const q = (idx % 4) + 1;
    full.push(`${year}-Q${q}`);
  }
  return full;
}

/** 构建单个小区的季度均价与环比/同比总览数据。 */
export function buildCommunityQuarterlyOverview(
  deals: readonly CommunityDealRow[],
  communityName: string,
  yearFilter: QuarterYearFilter
): CommunityQuarterlyOverview {
  const { map, communityRows } = buildQuarterAggregateMap(deals, communityName);
  const availableYears = Array.from(
    new Set(Array.from(map.keys()).map(q => q.slice(0, 4)))
  ).sort((a, b) => b.localeCompare(a));

  let latestDealDate: string | null = null;
  for (const row of communityRows) {
    if (!latestDealDate || row.deal_date > latestDealDate) {
      latestDealDate = row.deal_date;
    }
  }

  const visibleQuarters = resolveVisibleQuarters(map, yearFilter);
  const rows: CommunityQuarterRow[] = visibleQuarters.map(quarter => {
    const curAgg = map.get(quarter);
    if (!curAgg) {
      return {
        quarter,
        dealCount: 0,
        totalAreaSqm: 0,
        avgPriceYuan: null,
        qoq: null,
        yoy: null,
      };
    }
    const qoqKey = getBaseQuarterKey(quarter, 'qoq');
    const yoyKey = getBaseQuarterKey(quarter, 'yoy');
    const qoqBase = qoqKey ? map.get(qoqKey) : undefined;
    const yoyBase = yoyKey ? map.get(yoyKey) : undefined;
    const qoq = qoqBase
      ? toChangeSummary(
          decomposeAggregates(communityName, 'qoq', curAgg, qoqBase, Boolean(yoyBase))
        )
      : null;
    const yoy = yoyBase
      ? toChangeSummary(
          decomposeAggregates(communityName, 'yoy', curAgg, yoyBase, Boolean(qoqBase))
        )
      : null;
    return {
      quarter,
      dealCount: curAgg.dealCount,
      totalAreaSqm: curAgg.totalAreaSqm,
      avgPriceYuan: curAgg.avgPriceYuan,
      qoq,
      yoy,
    };
  });

  return {
    communityName,
    totalDealCount: communityRows.length,
    latestDealDate,
    availableYears,
    floorPlanLabels: getCommunityFloorPlanLabels(communityName),
    rows,
  };
}

/** 下钻计算某小区指定季度在环比或同比口径下的户型价格效应与结构效应。 */
export function decomposeCommunityQuarterPair(
  deals: readonly CommunityDealRow[],
  communityName: string,
  quarter: string,
  mode: QuarterCompareMode
): CommunityQuarterDecomposition | null {
  const { map } = buildQuarterAggregateMap(deals, communityName);
  const curAgg = map.get(quarter);
  const baseKey = getBaseQuarterKey(quarter, mode);
  const baseAgg = baseKey ? map.get(baseKey) : undefined;
  if (!curAgg || !baseAgg) return null;

  const altMode: QuarterCompareMode = mode === 'qoq' ? 'yoy' : 'qoq';
  const altKey = getBaseQuarterKey(quarter, altMode);
  const altModeAvailable = Boolean(altKey && map.get(altKey));
  return decomposeAggregates(communityName, mode, curAgg, baseAgg, altModeAvailable);
}
