/**
 * 网格收益口径的共享标签与说明文案。
 *
 * 「总盈亏（按收盘估值）」（看板卡片 / 看板汇总行）与「已实现盈亏」（成交流水页）
 * 是两个不同口径的数字：前者含未平仓按最新收盘盯市的浮动盈亏，
 * 后者仅统计卖出部分 FIFO 已落袋盈亏。行情缺失时看板数字退化为仅已实现部分，
 * 标签同步降级为「已实现盈亏（缺行情）」，让口径写在数字脸上而不是藏在提示里。
 * 相关表面必须引用本文件常量，防止同一概念的名称与口径说明再次漂移。
 */

/** 看板口径的收益标签：已实现盈亏 + 未平仓盯市浮动盈亏 */
export const GRID_LATEST_PROFIT_LABEL = '总盈亏（按收盘估值）';

/** 行情缺失时的降级标签：数值仅为已实现部分 */
export const GRID_LATEST_PROFIT_LABEL_DEGRADED = '已实现盈亏（缺行情）';

/** 「总盈亏（按收盘估值）」的口径说明（HelpTooltip 文案） */
export const GRID_LATEST_PROFIT_TOOLTIP =
  '已实现盈亏；取得最新收盘价时，另加未平仓股数按收盘盯市的浮动盈亏（无行情时仅为已实现部分）';

/** 流水页盈亏列标签：仅统计卖出部分 FIFO 已实现盈亏 */
export const GRID_REALIZED_PROFIT_COLUMN_LABEL = '已实现盈亏';

/** 「已实现盈亏」的口径说明（HelpTooltip 文案） */
export const GRID_REALIZED_PROFIT_COLUMN_TOOLTIP =
  '仅统计卖出部分按 FIFO 计算的已落袋盈亏';

/** 「已实现盈亏」术语：删除确认等叙述性文案复用 */
export const GRID_REALIZED_PNL_TERM = '已实现盈亏';

/** 「预计最大亏损」的推演口径说明：看板卡片与汇总行共用 */
export const GRID_MAX_LOSS_TOOLTIP =
  '压力推演值：假设所有档位按计划全部买入后，股价跌至配置的最低价时的浮亏，非当前实际亏损';
