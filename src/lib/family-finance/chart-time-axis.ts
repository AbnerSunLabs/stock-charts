/**
 * 家庭财务日频折线的时间轴：把 YYYY-MM-DD 映成东八区时间戳，供 Recharts 按真实间隔排布。
 */

import { formatMonthDay } from './format';

const MS_PER_DAY = 86_400_000;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const SHANGHAI_ISO_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 将 YYYY-MM-DD 转为东八区当日 00:00 的毫秒时间戳；非法输入返回 NaN。 */
export function isoDateToShanghaiMs(isoDate: string): number {
  if (!ISO_DATE_PATTERN.test(isoDate)) return Number.NaN;
  return Date.parse(`${isoDate}T00:00:00+08:00`);
}

/** 将毫秒时间戳格式化为东八区 YYYY-MM-DD；非法输入返回空串。 */
export function shanghaiMsToIsoDate(timestampMs: number): string {
  if (!Number.isFinite(timestampMs)) return '';
  return SHANGHAI_ISO_FORMATTER.format(new Date(timestampMs));
}

/** 时间轴是否跨越自然年；跨年时刻度需要带上年份。 */
export function timeAxisSpansCalendarYears(
  minMs: number,
  maxMs: number
): boolean {
  const minIso = shanghaiMsToIsoDate(minMs);
  const maxIso = shanghaiMsToIsoDate(maxMs);
  if (!minIso || !maxIso) return false;
  return minIso.slice(0, 4) !== maxIso.slice(0, 4);
}

/** 按实际数据首尾判断是否跨年，不受单日 domain 外扩影响。 */
export function timestampsSpanCalendarYears(
  timestamps: readonly number[]
): boolean {
  const valid = timestamps.filter(Number.isFinite);
  if (valid.length === 0) return false;
  return timeAxisSpansCalendarYears(Math.min(...valid), Math.max(...valid));
}

/** 图表 X 轴刻度：同年 MM/DD，跨年 YYYY/MM/DD。 */
export function formatTimeAxisTick(
  timestampMs: number,
  includeYear: boolean
): string {
  const isoDate = shanghaiMsToIsoDate(timestampMs);
  if (!isoDate) return String(timestampMs);
  const monthDay = formatMonthDay(isoDate);
  return includeYear ? `${isoDate.slice(0, 4)}/${monthDay}` : monthDay;
}

function snapToShanghaiDay(timestampMs: number): number {
  return isoDateToShanghaiMs(shanghaiMsToIsoDate(timestampMs));
}

/**
 * 按真实时间跨度生成均匀日刻度（含首尾）。
 * 刻度数随跨度增加，上限 maxTicks，避免稀疏快照把长间隔挤成等距点。
 */
export function buildTimeAxisTicks(
  timestamps: readonly number[],
  maxTicks = 6
): number[] {
  const valid = timestamps.filter(Number.isFinite).sort((a, b) => a - b);
  if (valid.length === 0) return [];

  const min = valid[0];
  const max = valid[valid.length - 1];
  if (min === max) return [min];

  const spanDays = Math.max(1, Math.round((max - min) / MS_PER_DAY));
  const count = Math.min(maxTicks, Math.max(2, spanDays + 1));
  const ticks: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const snapped = snapToShanghaiDay(min + ((max - min) * i) / (count - 1));
    if (ticks.length === 0 || ticks[ticks.length - 1] !== snapped) {
      ticks.push(snapped);
    }
  }
  if (ticks[0] !== min) ticks.unshift(min);
  if (ticks[ticks.length - 1] !== max) ticks.push(max);
  return ticks;
}

/** 时间轴 domain：多日取首尾；单日向两侧各扩一天，避免数轴塌缩。 */
export function timeAxisDomain(
  timestamps: readonly number[]
): [number, number] {
  const valid = timestamps.filter(Number.isFinite);
  if (valid.length === 0) return [0, MS_PER_DAY];
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  if (min === max) return [min - MS_PER_DAY, max + MS_PER_DAY];
  return [min, max];
}

/** 给带 date 字段的图表行补上东八区时间戳。 */
export function withShanghaiTimestamp<T extends { date: string }>(
  row: T
): T & { timestamp: number } {
  return { ...row, timestamp: isoDateToShanghaiMs(row.date) };
}
