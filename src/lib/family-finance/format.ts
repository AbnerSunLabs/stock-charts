/**
 * 家庭财务金额展示格式化。
 */

import { roundMoney } from './aggregates';

/** 金额隐藏时的固定遮罩文案。 */
export const MASKED_AMOUNT = '****';

export type FormatCnyOptions = {
  /** 为 false 时返回 MASKED_AMOUNT；缺省视为显示 */
  visible?: boolean;
};

/** 格式化为人民币金额（两位小数）。负数为「- ¥…」，负号与金额留空。 */
export function formatCny(amount: number, options?: FormatCnyOptions): string {
  if (options?.visible === false) return MASKED_AMOUNT;

  const formatted = new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(roundMoney(amount));

  // zh-CN 默认「-¥…」；兼容 ASCII / Unicode 减号，负号与金额符号留空
  return formatted.replace(/^[-−]¥/, '- ¥');
}

const COMPACT_CNY_FORMATTER = new Intl.NumberFormat('zh-CN', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** 紧凑金额（图表 Y 轴、卡片等）。不足一万时补「元」；隐藏时同样返回 MASKED_AMOUNT。 */
export function formatCompactCny(
  amount: number,
  options?: FormatCnyOptions
): string {
  if (options?.visible === false) return MASKED_AMOUNT;

  const compact = COMPACT_CNY_FORMATTER.format(amount);
  // zh-CN compact 未升到「万/亿」时只输出数字；按结果判断，避免 9999.95 被收成「1万」后再误加「元」
  return /[万亿]/.test(compact) ? compact : `${compact}元`;
}

/**
 * 将 ISO 时间格式化为本地 `YYYY-MM-DD HH:mm`。
 * 非法输入原样返回。
 */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const MONTH_DAY_FORMATTER = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit',
  day: '2-digit',
});

/** 将 YYYY-MM-DD 日期串格式化为图表 X 轴用 MM/DD（固定东八区避免跨时区偏移）。 */
export function formatMonthDay(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00+08:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return MONTH_DAY_FORMATTER.format(date);
}

const SHARE_PERCENT_FORMATTER = new Intl.NumberFormat('zh-CN', {
  style: 'percent',
  maximumFractionDigits: 1,
});

/** 将 [0, 1] 占比格式化为中文百分比（如 32.5%），空值返回占位符。 */
export function formatSharePercent(ratio: number | null): string {
  if (ratio === null || !Number.isFinite(ratio)) return '—';
  return SHARE_PERCENT_FORMATTER.format(ratio);
}
