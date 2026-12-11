import { getPriceDecimals } from '@/lib/grid/grid-validate-params';

/**
 * 网格金额展示：最多两位小数，整数不补 .00。
 */
export function formatGridAmount(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return rounded.toLocaleString('zh-CN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });
}

/**
 * 带正负号的网格金额（正数前加 +）。
 */
export function formatSignedGridAmount(value: number): string {
  const body = formatGridAmount(value);
  return value > 0 ? `+${body}` : body;
}

/**
 * 表格列固定两位小数金额展示，确保纵向小数点对齐。
 */
export function formatGridTableAmount(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100 || 0;
  return rounded.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * 带正负号的表格列固定两位小数金额展示。
 */
export function formatSignedGridTableAmount(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100 || 0;
  const body = formatGridTableAmount(rounded);
  return rounded > 0 ? `+${body}` : body;
}

/**
 * 网格报价展示：按最小报价单位保留位数，不截成金额两位。
 */
export function formatGridPrice(price: number, priceUnit: number): string {
  if (!Number.isFinite(price)) return '—';
  return price.toFixed(getPriceDecimals(priceUnit));
}

/**
 * 记账弹窗成交额展示（固定两位小数，非正数返回占位符）。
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
