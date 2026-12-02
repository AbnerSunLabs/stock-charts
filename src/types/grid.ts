import {
  DEFAULT_TRADE_COST,
  type AggregatedGridRow,
  type GridLayerLabel,
  type GridLeg,
  type GridStrategyParamsV2,
  type GridStrategyState,
  type StrategyWarning,
  type StressTestV2,
} from '@/types/grid-v2';

/** 网格层展示名（与 GridLayerLabel 同源） */
export type GridType = GridLayerLabel;

/** 页面与计算引擎统一使用的网格参数（与 GridStrategyParamsV2 同源，避免双份维护） */
export type GridParams = GridStrategyParamsV2;

export interface GridRunOptions {
  dynamicGridEnabled: boolean;
  dynamicGridMode: 'stable' | 'aggressive';
  currentPrice?: number;
}

export interface GridRunResult {
  gridData: GridRow[];
  stressTest: StressTest | null;
  legs: GridLeg[];
  aggregatedRows: AggregatedGridRow[];
  amountPerGrid: number;
  warnings: StrategyWarning[];
  state: GridStrategyState | null;
  /** 计算后硬错误（如 E13 无有效档位） */
  calculationErrors: string[];
}

export interface GridRow {
  position: number;
  buyTriggerPrice: number;
  buyPrice: number;
  buyAmount: number;
  buyShares: number;
  sellTriggerPrice: number;
  sellPrice: number;
  sellShares: number;
  sellAmount: number;
  priceDropRate: number;
  gridType: GridType;
}

export interface StressTest {
  totalBuyAmount: number;
  totalBuyShares: number;
  totalSellAmount: number;
  totalSellShares: number;
  remainingShares: number;
  profit: number;
  profitRate: number;
  /** Phase 1 扩展指标（可选） */
  v2?: StressTestV2;
}

export const DEFAULT_GRID_PARAMS: GridParams = {
  minTradeUnit: 100,
  priceUnit: 0.001,
  basePrice: 1,
  minPrice: 0.5,
  totalBudget: 100000,
  budgetMode: 'manual',
  amountPerGrid: 10000,
  smallGridStep: 5,
  mediumGridStep: 15,
  largeGridStep: 30,
  amountMultiplier: 1,
  profitReserveMultiplier: 1,
  alignLastGridToStep: false,
  ...DEFAULT_TRADE_COST,
};
