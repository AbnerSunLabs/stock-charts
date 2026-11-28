/**
 * 交易日展示格式统一为 YYYY/MM/DD。
 *
 * 数据层（收盘序列、catalog 贴文日期）一律存 ISO 连字符日期（YYYY-MM-DD），
 * 展示前集中走这里转斜杠，避免页头斜杠、图表连字符同屏混用。
 * 入参不是 YYYY-MM-DD 时原样返回，坏数据不加工、不抛错。
 */
export function formatTradeDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return value.replaceAll('-', '/');
}
