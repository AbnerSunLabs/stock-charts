/**
 * 跨业务域共享的行情基础类型与解析纯函数（供 market / supabase / grid / index-levels 共同依赖）。
 */

/** 统一收盘/净值序列点结构 */
export interface MarketClosePoint {
  tradeDate: string;
  close: number;
  /** 当日滚动市盈率；无估值时不带此字段 */
  peTtm?: number;
}

/** 官网与库内非正数占位不参与估值曲线和统计 */
export function isValidPeTtm(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/**
 * 标的文本提取 6 位数字 ETF / 基金代码。
 */
export function extractEtfCode(symbol: string): string | null {
  const match = symbol.trim().match(/^(\d{6})/);
  return match ? match[1] : null;
}
