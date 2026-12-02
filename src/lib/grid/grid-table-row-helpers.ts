import { legsToGridRowEntries } from '@/lib/grid/legacy-adapter';
import type { GridRow } from '@/types/grid';
import type { GridLayerLabel, GridLeg } from '@/types/grid-v2';

/**
 * 将 legs 转为 legId -> GridRow 映射（与 legacy-adapter 共用唯一转换实现）。
 */
export function buildLegGridRowMap(
  legs: GridLeg[],
  basePrice: number
): Map<string, GridRow> {
  const map = new Map<string, GridRow>();
  for (const { legId, row } of legsToGridRowEntries(legs, basePrice)) {
    map.set(legId, row);
  }
  return map;
}

/**
 * 计算每层首档 position，用于跌幅展示。
 */
export function buildFirstPositionByType(
  legs: GridLeg[]
): Map<GridLayerLabel, number> {
  const firstByType = new Map<GridLayerLabel, number>();
  const sorted = [...legs].sort((a, b) => b.positionRatio - a.positionRatio);
  sorted.forEach(leg => {
    if (!firstByType.has(leg.gridLabel)) {
      firstByType.set(leg.gridLabel, parseFloat(leg.positionRatio.toFixed(2)));
    }
  });
  return firstByType;
}

/**
 * 计算跌幅展示值。
 */
export function getDisplayDropRate(
  row: GridRow,
  firstPositionByType: Map<string, number>
): number {
  const isFirstPosition =
    (row.gridType === '中网' || row.gridType === '大网') &&
    firstPositionByType.get(row.gridType) === row.position;

  if (isFirstPosition && row.priceDropRate > 0) {
    return -row.priceDropRate;
  }
  return row.priceDropRate;
}

/** 组合行卖出股数 / 卖出金额：子档合计（与明细行同一 `sellAmount` 口径）。 */
export function sumChildSellStats(
  childLegIds: string[],
  legRowMap: Map<string, GridRow>
): { sellShares: number; sellAmount: number } {
  return childLegIds.reduce(
    (acc, id) => {
      const row = legRowMap.get(id);
      if (!row) return acc;
      return {
        sellShares: acc.sellShares + row.sellShares,
        sellAmount: acc.sellAmount + row.sellAmount,
      };
    },
    { sellShares: 0, sellAmount: 0 }
  );
}
