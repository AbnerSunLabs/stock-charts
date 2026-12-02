import type { IndexClosePoint } from '@/lib/index-levels/close-series';

export interface EtfTradeMark {
  tradeDate: string;
  side: 'buy' | 'sell';
  price: number;
  /** 买入当日跟踪指数的滚动市盈率。卖出和未核对的买点没有。 */
  peTtm?: number;
}

export interface BuyPointNote {
  peTtm: number;
  gapLabel: string;
}

export type TradeTupleRow = readonly [
  tradeDate: string,
  price: number,
  side: 'buy' | 'sell',
];

export interface CloseWithTrade extends IndexClosePoint {
  tradeSide?: 'buy' | 'sell';
  tradePrice?: number;
}

const MATCH_DAYS = 4;

/** 将静态元组表统一映射为标准买卖点数组，消除各标的交易文件的重复样板。 */
export function toTradeMarks(
  rows: readonly TradeTupleRow[],
  peByDate?: Readonly<Record<string, number>>
): EtfTradeMark[] {
  return rows.map(([tradeDate, price, side]) => ({
    tradeDate,
    price,
    side,
    ...(side === 'buy' && peByDate?.[tradeDate] != null
      ? { peTtm: peByDate[tradeDate] }
      : {}),
  }));
}

function daysBetween(earlier: string, later: string): number {
  const ms =
    Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** 买入色条。间隔只数上一笔买入，中间的卖出跳过。第一笔没有间隔。 */
export function buyPointNote(
  marks: EtfTradeMark[],
  tradeDate: string
): BuyPointNote | null {
  const buys = marks.filter(mark => mark.side === 'buy');
  const index = buys.findIndex(mark => mark.tradeDate === tradeDate);
  const current = buys[index];
  if (!current || current.peTtm == null) return null;
  const prev = buys[index - 1];
  return {
    peTtm: current.peTtm,
    gapLabel: prev
      ? `${daysBetween(prev.tradeDate, current.tradeDate)} 天`
      : '首笔',
  };
}

function nearestFreeDate(
  dates: string[],
  target: string,
  taken: Map<string, EtfTradeMark>
): string | null {
  const targetMs = Date.parse(`${target}T00:00:00Z`);
  let best: string | null = null;
  let bestGap = MATCH_DAYS + 1;
  for (const date of dates) {
    if (taken.has(date)) continue;
    const gap =
      Math.abs(Date.parse(`${date}T00:00:00Z`) - targetMs) / 86_400_000;
    if (gap < bestGap) {
      best = date;
      bestGap = gap;
    }
  }
  return bestGap <= MATCH_DAYS ? best : null;
}

/**
 * 成交日对到收盘日映射（休市日落到前后 4 天内最近空位，不盖住已有成交）。
 * 图表渲染与数据拼接共用唯一实现。
 */
export function snapTradeMarksToSeries(
  points: readonly IndexClosePoint[],
  marks: readonly EtfTradeMark[]
): Map<string, EtfTradeMark> {
  const dates = points.map(point => point.tradeDate);
  const dateSet = new Set(dates);
  const placed = new Map<string, EtfTradeMark>();
  const pending: EtfTradeMark[] = [];

  for (const mark of marks) {
    if (dateSet.has(mark.tradeDate)) placed.set(mark.tradeDate, mark);
    else pending.push(mark);
  }
  for (const mark of pending) {
    const date = nearestFreeDate(dates, mark.tradeDate, placed);
    if (date) placed.set(date, mark);
  }
  return placed;
}

/** 成交日对到收盘日，返回带 tradeSide / tradePrice 字段的序列。 */
export function withTradeMarks<T extends IndexClosePoint>(
  points: T[],
  marks: EtfTradeMark[]
): Array<T & CloseWithTrade> {
  const placed = snapTradeMarksToSeries(points, marks);
  return points.map(point => {
    const mark = placed.get(point.tradeDate);
    if (!mark) return point;
    return { ...point, tradeSide: mark.side, tradePrice: mark.price };
  });
}
