/**
 * 家庭财务图表统一色板（对齐 focus-colors 设计语言 · 方案 A）。
 * 四笔钱（活钱 / 稳钱 / 长钱 / 负债）在桑基图、结构环图、资产历史折线中保持同色，
 * 避免同一概念跨图换色造成认知冲突。
 */
export const FAMILY_FOUR_POT_COLORS = {
  liquid: '#2f7d8c',
  stable: '#5b5fd6',
  longTerm: '#c26a22',
  insurance: '#94a3b8',
  liability: '#64748b',
} as const;

/** 结构环图与资产历史折线三笔钱顺序（与 STRUCTURE_FOUR_POTS 对应：活钱 / 稳钱 / 长钱） */
export const FAMILY_STRUCTURE_COLORS = [
  FAMILY_FOUR_POT_COLORS.liquid,
  FAMILY_FOUR_POT_COLORS.stable,
  FAMILY_FOUR_POT_COLORS.longTerm,
] as const;

/** 资产负债走势折线配色：总资产（靛紫）、总负债（石板灰）、净资产（翡翠绿） */
export const FAMILY_BALANCE_TREND_COLORS = [
  '#6366f1',
  FAMILY_FOUR_POT_COLORS.liability,
  '#05b169',
] as const;

/** 心理账户目标对比柱配色：目标合计（浅靛紫）、已达成（主靛紫），避免与总负债灰撞色 */
export const FAMILY_MENTAL_GOAL_COLORS = ['#a5b4fc', '#6366f1'] as const;

/** 心理账户水波图主色（主靛紫） */
export const FAMILY_LIQUID_PRIMARY_COLOR = '#6366f1';
