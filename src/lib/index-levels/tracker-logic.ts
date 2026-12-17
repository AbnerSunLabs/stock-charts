import type { IndexLevelMark, IndexQuote } from '@/lib/index-levels/catalog';
import type { CloseSpan, IndexClosePoint } from '@/lib/index-levels/close-series';
import { isValidPeTtm } from '@/lib/market/market-primitives';
import type { IndexLatestClose } from '@/lib/supabase/index-daily-repository';

/** 至少两根相邻交易日有有效 PE，图上才会出现一段市盈率折线。 */
export function hasPeLine(points: readonly IndexClosePoint[]): boolean {
  return points.some(
    (point, index) =>
      index > 0 &&
      isValidPeTtm(point.peTtm) &&
      isValidPeTtm(points[index - 1]?.peTtm)
  );
}

export type PeChartAvailability = 'none' | 'line' | 'missing';

/**
 * 不画市盈率的品种不占图例。预期有估值、但连不成折线时降级标注，
 * 不把整张收盘图打成错误。
 */
export function peChartAvailability(
  expectsPe: boolean,
  points: readonly IndexClosePoint[]
): PeChartAvailability {
  if (!expectsPe) return 'none';
  return hasPeLine(points) ? 'line' : 'missing';
}

export function defaultLevelId(levels: IndexLevelMark[]): string | null {
  const picked = levels.find(level => level.name === '压力') ?? levels[0];
  return picked ? String(picked.point) : null;
}

export function brackets(
  close: number,
  levels: IndexLevelMark[]
): { below: IndexLevelMark | null; above: IndexLevelMark | null } {
  const sorted = [...levels].sort((a, b) => a.point - b.point);
  return {
    below: [...sorted].reverse().find(level => level.point <= close) ?? null,
    above: sorted.find(level => level.point > close) ?? null,
  };
}

function numbersIn(text: string): number[] {
  const found: number[] = [];
  const pattern = /\d+(?:\.\d+)?/g;
  let match = pattern.exec(text);
  while (match) {
    found.push(Number(match[0]));
    match = pattern.exec(text);
  }
  return found;
}

export function quoteMentions(
  text: string,
  level: IndexLevelMark,
  levels: IndexLevelMark[]
): boolean {
  if (levels.length === 0) return false;
  const numbers = numbersIn(text);
  if (numbers.some(value => value === level.point)) return true;
  const exact = levels.some(item =>
    numbers.some(value => value === item.point)
  );
  if (exact) return false;
  return numbers.some(value => {
    const nearest = levels.reduce((best, item) =>
      Math.abs(item.point - value) < Math.abs(best.point - value) ? item : best
    );
    return nearest.point === level.point && Math.abs(level.point - value) <= 10;
  });
}

export const MISSING_LEVEL_ESSAY_NOTE = '该点位暂无关联原文';

/** 选中了点位但对不上原文时，贴文槽给一句就地说明；没选中不显示。 */
export function missingLevelEssayNote(
  selected: boolean,
  quoteCount: number
): string | null {
  if (!selected || quoteCount > 0) return null;
  return MISSING_LEVEL_ESSAY_NOTE;
}

/** 原文属于哪一档：点位数字对上，差 10 点以内的近邻（如 1403 → 1400）也算。 */
export function quotesForLevel(
  quotes: IndexQuote[],
  level: IndexLevelMark,
  levels: IndexLevelMark[]
): IndexQuote[] {
  return quotes
    .filter(quote => quoteMentions(quote.level, level, levels))
    .sort((a, b) => a.date.localeCompare(b.date) || a.postId - b.postId);
}

/** 按时间区间切分序列，支持对齐到主指数的截止日期。 */
export function sliceSpan(
  points: IndexClosePoint[],
  span: CloseSpan,
  endDate?: string
): IndexClosePoint[] {
  if (span === 'all' || points.length === 0) return points;
  const end = endDate || points[points.length - 1].tradeDate;
  const [year, month, day] = end.split('-');
  const cut = `${Number(year) - Number(span)}-${month}-${day}`;
  return points.filter(
    point => point.tradeDate >= cut && point.tradeDate <= end
  );
}

/** 从按日期正序排列的收盘点位提取最新与前一日收盘。 */
export function latestClose(
  code: string,
  points: IndexClosePoint[]
): IndexLatestClose | null {
  const latest = points[points.length - 1];
  if (!latest) return null;
  return {
    indexCode: code,
    tradeDate: latest.tradeDate,
    close: latest.close,
    previousClose: points[points.length - 2]?.close ?? null,
  };
}
