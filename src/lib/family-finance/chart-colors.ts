import { SHARP_PALETTE } from '@/lib/charts/sharp-chart-theme';
import type { MentalAccountPriority } from '@/types/family-finance';

/**
 * 家庭财务图表统一色板（全面对齐「楼市观察」刊物白纸风 SHARP_PALETTE）。
 * 四笔钱（活钱 / 稳钱 / 长钱 / 负债）在桑基图、结构环图、资产历史折线中保持同色，
 * 避免同一概念跨图换色造成认知冲突。
 */
export const FAMILY_FOUR_POT_COLORS = {
  liquid: SHARP_PALETTE.teal,
  stable: SHARP_PALETTE.cobalt,
  longTerm: SHARP_PALETTE.amber,
  insurance: SHARP_PALETTE.sky,
  liability: SHARP_PALETTE.slate,
} as const;

/** 结构环图与资产历史折线三笔钱顺序（与 STRUCTURE_FOUR_POTS 对应：活钱 / 稳钱 / 长钱） */
export const FAMILY_STRUCTURE_COLORS = [
  FAMILY_FOUR_POT_COLORS.liquid,
  FAMILY_FOUR_POT_COLORS.stable,
  FAMILY_FOUR_POT_COLORS.longTerm,
] as const;

/** 资产负债走势折线配色：总资产（深钴蓝）、总负债（炭灰）、净资产（建筑松青） */
export const FAMILY_BALANCE_TREND_COLORS = [
  SHARP_PALETTE.cobalt,
  SHARP_PALETTE.slate,
  SHARP_PALETTE.teal,
] as const;

/** 心理账户同心防线环配色（与家庭财务页 focus-colors 语义色同源：P0 暖琥珀 / P1 靛紫主色 / P2 翠绿） */
export const FAMILY_MENTAL_RING_COLORS: Record<MentalAccountPriority, string> = {
  P0: '#f59e0b',
  P1: '#6366f1',
  P2: '#10b981',
};

/** 心理账户水波图主色（深钴蓝） */
export const FAMILY_LIQUID_PRIMARY_COLOR = SHARP_PALETTE.cobalt;
