import { toQuarterKey } from '@/lib/real-estate/community-quarterly';
import type { CommunityDealRow, CommunityRentalRow } from '@/lib/real-estate/types';

/** 参考二手成交均价的匹配优先级类型。 */
export type ReferenceSalePeriodKind = 'same_month' | 'same_quarter' | 'latest_month';

/** 对应小区在指定租赁月份匹配到的参考二手成交均价。 */
export interface ReferenceSalePrice {
  avgUnitPriceYuan: number;
  dealCount: number;
  periodLabel: string;
  kind: ReferenceSalePeriodKind;
}

/** 附带单平月租、议价幅度与折算租售比的单条租赁明细。 */
export interface CommunityRentalEnrichedRow extends CommunityRentalRow {
  unitRentYuanPerSqm: number;
  discountYuan: number | null;
  discountPct: number | null;
  refSalePrice: ReferenceSalePrice | null;
  grossYieldPct: number | null;
  priceToRentYears: number | null;
}

/** 单月小区租赁与租售比聚合点（用于多月走势与主口径对齐）。 */
export interface CommunityRentalMonthPoint {
  ym: string;
  rentalCount: number;
  avgMonthlyRentYuan: number;
  weightedUnitRentYuan: number;
  refSalePrice: ReferenceSalePrice | null;
  grossYieldPct: number | null;
  priceToRentYears: number | null;
}

/** 单小区租赁与租售比完整汇总结果。 */
export interface CommunityRentalSummary {
  communityName: string;
  rentalCount: number;
  latestDealDate: string | null;
  availableMonths: string[];
  headlineYm: string | null;
  avgMonthlyRentYuan: number | null;
  weightedUnitRentYuan: number | null;
  avgDiscountPct: number | null;
  refSalePrice: ReferenceSalePrice | null;
  grossYieldPct: number | null;
  priceToRentYears: number | null;
  monthlyTrend: CommunityRentalMonthPoint[];
  rows: CommunityRentalEnrichedRow[];
}

/** 计算一组二手房成交记录的面积加权单价（元/㎡）。 */
function computeWeightedSaleUnitPrice(rows: readonly CommunityDealRow[]): number | null {
  let totalArea = 0;
  let totalAmount = 0;
  for (const row of rows) {
    if (
      !Number.isFinite(row.area_sqm) ||
      row.area_sqm <= 0 ||
      !Number.isFinite(row.unit_price_yuan) ||
      row.unit_price_yuan <= 0
    ) {
      continue;
    }
    totalArea += row.area_sqm;
    totalAmount += row.unit_price_yuan * row.area_sqm;
  }
  return totalArea > 0 ? Math.round(totalAmount / totalArea) : null;
}

/** 按「同月 → 同季 → 最近有成交月份」优先级匹配参考二手成交均价。 */
export function resolveReferenceSalePrice(
  deals: readonly CommunityDealRow[],
  communityName: string,
  targetYm: string
): ReferenceSalePrice | null {
  const validDeals = deals.filter(
    row =>
      row.community_name === communityName &&
      Number.isFinite(row.area_sqm) &&
      row.area_sqm > 0 &&
      Number.isFinite(row.unit_price_yuan) &&
      row.unit_price_yuan > 0
  );
  if (validDeals.length === 0) return null;

  const sameMonth = validDeals.filter(row => row.ym === targetYm);
  const sameMonthAvg = computeWeightedSaleUnitPrice(sameMonth);
  if (sameMonthAvg !== null) {
    return { avgUnitPriceYuan: sameMonthAvg, dealCount: sameMonth.length, periodLabel: targetYm, kind: 'same_month' };
  }

  const targetQuarter = toQuarterKey(targetYm);
  if (targetQuarter) {
    const sameQuarter = validDeals.filter(row => toQuarterKey(row.ym) === targetQuarter);
    const sameQuarterAvg = computeWeightedSaleUnitPrice(sameQuarter);
    if (sameQuarterAvg !== null) {
      return { avgUnitPriceYuan: sameQuarterAvg, dealCount: sameQuarter.length, periodLabel: targetQuarter, kind: 'same_quarter' };
    }
  }

  const latestYm = validDeals.reduce((max, row) => (row.ym > max ? row.ym : max), validDeals[0].ym);
  const latestRows = validDeals.filter(row => row.ym === latestYm);
  const latestAvg = computeWeightedSaleUnitPrice(latestRows);
  return latestAvg === null
    ? null
    : { avgUnitPriceYuan: latestAvg, dealCount: latestRows.length, periodLabel: latestYm, kind: 'latest_month' };
}

/** 计算单平月租与参考售价对应的年化租售比（%）及售租比（年）。 */
function computeYieldMetrics(
  unitRentYuanPerSqm: number,
  refSalePrice: ReferenceSalePrice | null
): { grossYieldPct: number | null; priceToRentYears: number | null } {
  if (!refSalePrice || refSalePrice.avgUnitPriceYuan <= 0 || unitRentYuanPerSqm <= 0) {
    return { grossYieldPct: null, priceToRentYears: null };
  }
  const annualRentPerSqm = unitRentYuanPerSqm * 12;
  return {
    grossYieldPct: Number(((annualRentPerSqm / refSalePrice.avgUnitPriceYuan) * 100).toFixed(2)),
    priceToRentYears: Number((refSalePrice.avgUnitPriceYuan / annualRentPerSqm).toFixed(1)),
  };
}

/** 将参考售价匹配口径转为简洁中文标签。 */
export function formatReferenceSaleKind(kind: ReferenceSalePeriodKind): string {
  if (kind === 'same_month') return '同月成交';
  if (kind === 'same_quarter') return '同季成交';
  return '最近成交月';
}

/** 按自然月聚合租赁记录并计算各月面积加权月租与租售比。 */
function buildMonthlyRentalTrend(
  communityRentals: readonly CommunityRentalRow[],
  getRefPrice: (ym: string) => ReferenceSalePrice | null
): CommunityRentalMonthPoint[] {
  const byYm = new Map<string, CommunityRentalRow[]>();
  for (const row of communityRentals) {
    const list = byYm.get(row.ym);
    if (list) list.push(row);
    else byYm.set(row.ym, [row]);
  }
  return Array.from(byYm.keys())
    .sort()
    .map(ym => {
      const list = byYm.get(ym) ?? [];
      const sumRent = list.reduce((acc, r) => acc + r.deal_rent_yuan, 0);
      const sumArea = list.reduce((acc, r) => acc + r.area_sqm, 0);
      const weightedUnitRentYuan = Number((sumRent / sumArea).toFixed(2));
      const refSalePrice = getRefPrice(ym);
      const { grossYieldPct, priceToRentYears } = computeYieldMetrics(weightedUnitRentYuan, refSalePrice);
      return {
        ym,
        rentalCount: list.length,
        avgMonthlyRentYuan: Math.round(sumRent / list.length),
        weightedUnitRentYuan,
        refSalePrice,
        grossYieldPct,
        priceToRentYears,
      };
    });
}

/** 为单条租赁记录补充单平月租、议价幅度与折算租售比。 */
function enrichRentalRow(
  row: CommunityRentalRow,
  refSalePrice: ReferenceSalePrice | null
): CommunityRentalEnrichedRow {
  const unitRentYuanPerSqm = Number((row.deal_rent_yuan / row.area_sqm).toFixed(2));
  const hasList = row.list_rent_yuan != null && row.list_rent_yuan > 0;
  const discountYuan = hasList ? (row.list_rent_yuan as number) - row.deal_rent_yuan : null;
  const discountPct =
    hasList && discountYuan !== null
      ? Number(((discountYuan / (row.list_rent_yuan as number)) * 100).toFixed(1))
      : null;
  const { grossYieldPct, priceToRentYears } = computeYieldMetrics(unitRentYuanPerSqm, refSalePrice);
  return {
    ...row,
    unitRentYuanPerSqm,
    discountYuan,
    discountPct,
    refSalePrice,
    grossYieldPct,
    priceToRentYears,
  };
}

/** 计算包含挂牌价记录的总体平均议价幅度（%）。 */
function computeAvgDiscountPct(rows: readonly CommunityRentalEnrichedRow[]): number | null {
  let sumList = 0;
  let sumDeal = 0;
  for (const row of rows) {
    if (row.list_rent_yuan != null && row.list_rent_yuan > 0) {
      sumList += row.list_rent_yuan;
      sumDeal += row.deal_rent_yuan;
    }
  }
  return sumList > 0 ? Number((((sumList - sumDeal) / sumList) * 100).toFixed(1)) : null;
}

/** 构建单个小区的租赁成交汇总、月度走势与租售比指标。 */
export function buildCommunityRentalSummary(
  rentals: readonly CommunityRentalRow[],
  deals: readonly CommunityDealRow[],
  communityName: string,
  monthFilter: string
): CommunityRentalSummary {
  const communityRentals = rentals.filter(
    row =>
      row.community_name === communityName &&
      Number.isFinite(row.area_sqm) &&
      row.area_sqm > 0 &&
      Number.isFinite(row.deal_rent_yuan) &&
      row.deal_rent_yuan > 0
  );
  const availableMonths = Array.from(new Set(communityRentals.map(r => r.ym))).sort().reverse();
  const refCache = new Map<string, ReferenceSalePrice | null>();
  const getRefPrice = (ym: string): ReferenceSalePrice | null => {
    if (!refCache.has(ym)) refCache.set(ym, resolveReferenceSalePrice(deals, communityName, ym));
    return refCache.get(ym) ?? null;
  };
  const monthlyTrend = buildMonthlyRentalTrend(communityRentals, getRefPrice);
  const filtered = (monthFilter ? communityRentals.filter(r => r.ym === monthFilter) : communityRentals)
    .sort((a, b) => b.deal_date.localeCompare(a.deal_date) || a.id - b.id);
  const enrichedRows = filtered.map(row => enrichRentalRow(row, getRefPrice(row.ym)));

  if (enrichedRows.length === 0) {
    return {
      communityName,
      rentalCount: 0,
      latestDealDate: null,
      availableMonths,
      headlineYm: null,
      avgMonthlyRentYuan: null,
      weightedUnitRentYuan: null,
      avgDiscountPct: null,
      refSalePrice: null,
      grossYieldPct: null,
      priceToRentYears: null,
      monthlyTrend,
      rows: [],
    };
  }

  const sumRent = enrichedRows.reduce((acc, r) => acc + r.deal_rent_yuan, 0);
  const sumArea = enrichedRows.reduce((acc, r) => acc + r.area_sqm, 0);
  // 主口径租售比按当前筛选范围内的最新月份对齐同月/同季售价，避免跨期错配。
  const headlineYm = enrichedRows[0].ym;
  const headlinePoint = monthlyTrend.find(p => p.ym === headlineYm) ?? null;

  return {
    communityName,
    rentalCount: enrichedRows.length,
    latestDealDate: enrichedRows[0].deal_date,
    availableMonths,
    headlineYm,
    avgMonthlyRentYuan: Math.round(sumRent / enrichedRows.length),
    weightedUnitRentYuan: Number((sumRent / sumArea).toFixed(2)),
    avgDiscountPct: computeAvgDiscountPct(enrichedRows),
    refSalePrice: headlinePoint?.refSalePrice ?? null,
    grossYieldPct: headlinePoint?.grossYieldPct ?? null,
    priceToRentYears: headlinePoint?.priceToRentYears ?? null,
    monthlyTrend,
    rows: enrichedRows,
  };
}
