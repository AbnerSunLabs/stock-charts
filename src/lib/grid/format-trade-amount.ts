/**
 * 成交额展示：记账弹窗与流水页共用，恒两位小数，
 * 保证提交前预览与提交后展示逐字一致。无效或非正数显示「—」。
 */
export function formatTradeAmount(
  price: number | undefined,
  qty: number | undefined
): string {
  const amount = Number(price) * Number(qty);
  if (!Number.isFinite(amount) || amount <= 0) return '—';
  return amount.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
