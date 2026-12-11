import type { IndexClosePoint } from '@/lib/index-levels/close-series';

/** 份额拆分。除权日之前按前复权折算，当天及之后保持当日成交价。 */
export interface ForwardSplit {
  exDate: string;
  ratio: number;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 只接受日期和大于 1 的倍数，避免把没配好的字段画成半根线。 */
export function usableSplit(
  split: ForwardSplit | null | undefined,
): ForwardSplit | null {
  if (!split || !ISO_DATE.test(split.exDate)) return null;
  if (!Number.isFinite(split.ratio) || split.ratio <= 1) return null;
  return split;
}

/** 除权日之前的价格 ÷ 倍数。除权日当天已经是拆后成交价。 */
export function forwardClose(
  date: string,
  close: number,
  split: ForwardSplit | null | undefined,
): number {
  const usable = usableSplit(split);
  if (!usable || date >= usable.exDate) return close;
  return close / usable.ratio;
}

/** 复制一份前复权收盘。没有拆分时返回原数组，避免无谓的坐标重算。 */
export function applyForwardSplit(
  points: readonly IndexClosePoint[],
  split: ForwardSplit | null | undefined,
): readonly IndexClosePoint[] {
  const usable = usableSplit(split);
  if (!usable) return points;
  let changed = false;
  const next = points.map(point => {
    if (point.tradeDate >= usable.exDate) return point;
    changed = true;
    return { ...point, close: point.close / usable.ratio };
  });
  return changed ? next : points;
}

/** 除权日落在当前窗口时的下标。窗口不含这一天就不画竖线。 */
export function splitAnchorIndex(
  dates: readonly string[],
  split: ForwardSplit | null | undefined,
): number | null {
  const usable = usableSplit(split);
  if (!usable || dates.length === 0) return null;
  const first = dates[0];
  const last = dates[dates.length - 1];
  if (first > usable.exDate || last < usable.exDate) return null;
  const index = dates.findIndex(date => date >= usable.exDate);
  return index < 0 ? null : index;
}

/** 竖线上的短标签，例如 1:2 拆分。 */
export function splitMarkLabel(split: ForwardSplit): string {
  const ratio = Number.isInteger(split.ratio) ? String(split.ratio) : String(split.ratio);
  return `1:${ratio} 拆分`;
}

/** 悬停除权日时补的一句。 */
export function splitHoverText(split: ForwardSplit): string {
  const ratio = Number.isInteger(split.ratio) ? String(split.ratio) : String(split.ratio);
  return `1:${ratio} 拆分（拆前 ÷${ratio}）`;
}
