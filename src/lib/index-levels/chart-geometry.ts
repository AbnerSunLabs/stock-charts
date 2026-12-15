import type { IndexClosePoint } from '@/lib/index-levels/close-series';
import {
  buyPointNote,
  snapTradeMarksToSeries,
  type BuyPointNote,
  type EtfTradeMark,
} from '@/lib/index-levels/trade-marks';

export const PLOT_TOP = 16;
export const PLOT_BOTTOM = 28;
export const PLOT_RIGHT = 24;

export interface GeomTick {
  value: number;
  y: number;
  label: string;
}

export interface GeomMark {
  x: number;
  y: number;
  side: 'buy' | 'sell';
  price: number;
  date: string;
  index: number;
  note: BuyPointNote | null;
}

export interface ChartGeom {
  width: number;
  height: number;
  left: number;
  top: number;
  innerW: number;
  innerH: number;
  xs: number[];
  ys: number[];
  ticks: GeomTick[];
  years: Array<{ x: number; year: string }>;
  line: string;
  area: string;
  /** 右轴市盈率。没有估值时为空字符串。 */
  peLine: string;
  peTicks: GeomTick[];
  levelY: number | null;
  /** 最新收盘的琥珀线与右侧价格。窗口没落到最新一天时为空。 */
  now: { x: number; y: number; tagY: number; label: string } | null;
  /** 致敬买点。横坐标是成交日，price 是成交价；纵坐标可以是前复权落点。 */
  salute: { x: number; y: number; tagY: number; price: number; date: string } | null;
  /** 致敬卖出。窗口外的成交日不画。 */
  saluteSells: Array<{
    x: number;
    y: number;
    tagY: number;
    price: number;
    date: string;
    portion: number | null;
  }>;
  marks: GeomMark[];
}

export interface SeriesPeak {
  peak: number;
  peakDate: string;
}

/** 一次遍历计算区段最高收盘与日期，供悬停 Tooltip 复用，避免每次移动重扫整列。 */
export function findSeriesPeak(
  points: readonly IndexClosePoint[]
): SeriesPeak | null {
  if (points.length === 0) return null;
  let peak = points[0].close;
  let peakDate = points[0].tradeDate;
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].close > peak) {
      peak = points[i].close;
      peakDate = points[i].tradeDate;
    }
  }
  return { peak, peakDate };
}

/** 统一规整步长（1 / 2 / 2.5 / 5 / 10 倍数），供纵轴上限与刻度共用。 */
function niceStep(rough: number): number {
  const safeRough = Math.max(rough, 1e-6);
  const mag = 10 ** Math.floor(Math.log10(safeRough));
  const err = safeRough / mag;
  const factor =
    err <= 1 ? 1 : err <= 2 ? 2 : err <= 2.5 ? 2.5 : err <= 5 ? 5 : 10;
  return factor * mag;
}

function axisTop(max: number): number {
  const step = niceStep(Math.max(max / 4, 1));
  return Math.max(step, Math.ceil(max / step) * step);
}

function ticksOf(min: number, max: number): number[] {
  const step = niceStep((max - min) / 4);
  const start = Math.ceil((min - 1e-9) / step) * step;
  const ticks: number[] = [];
  for (let value = start; value <= max + step * 0.001; value += step) {
    ticks.push(Number(value.toFixed(6)));
  }
  return ticks;
}

function isIndexLike(code: string, rows: IndexClosePoint[]): boolean {
  if (code.includes('.OTH')) return true;
  const peak = rows.reduce((max, row) => Math.max(max, row.close), 0);
  return peak >= 100;
}

/** 纵轴范围。美元兑人民币从 6 起，避免汇率被压在从 0 起的指数轴顶端。 */
export function domainOf(
  rows: IndexClosePoint[],
  code: string
): [number, number] {
  const max = rows.reduce((peak, row) => Math.max(peak, row.close), 0);
  if (code === 'USDCNH.OTH') return [6, Math.max(axisTop(max), 7)];
  if (isIndexLike(code, rows)) return [0, axisTop(max)];
  const min = rows.reduce((floor, row) => Math.min(floor, row.close), max);
  const pad = Math.max((max - min) * 0.08, max * 0.01);
  return [Math.max(0, min - pad), max + pad];
}

/** 纵轴刻度文字。汇率保留两位小数，指数仍取整。 */
export function labelOf(
  value: number,
  code: string,
  rows: IndexClosePoint[]
): string {
  if (code === 'USDCNH.OTH' || !isIndexLike(code, rows)) {
    return value.toFixed(2);
  }
  if (value === 0) return '0';
  if (value >= 1000 && value % 1000 === 0) return `${value / 1000}K`;
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(Math.round(value));
}

function plotDomain(
  rows: IndexClosePoint[],
  code: string,
  fromZero: boolean,
  extras: number[]
): [number, number] {
  if (code === 'USDCNH.OTH') return domainOf(rows, code);
  const values = [...rows.map(row => row.close), ...extras];
  const max = Math.max(...values);
  const min = Math.min(...values);
  if (fromZero) return [0, axisTop(max)];
  const pad = Math.max((max - min) * 0.1, max * 0.02);
  return [Math.max(0, min - pad), max + pad];
}

function axisLabel(
  value: number,
  code: string,
  rows: IndexClosePoint[],
  digits: number,
  fromZero: boolean,
  max: number
): string {
  if (code === 'USDCNH.OTH') return labelOf(value, code, rows);
  if (digits > 2) return value.toFixed(2);
  if (fromZero && max >= 3000) return labelOf(value, code, rows);
  return Math.round(value).toLocaleString('zh-CN');
}

function peTickLabel(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** 右轴市盈率。缺值的日子断开，避免把空档连成斜线。 */
function peOverlay(
  rows: IndexClosePoint[],
  xAt: (index: number) => number,
  top: number,
  innerH: number
): { line: string; ticks: GeomTick[] } {
  const values = rows.flatMap(row => (row.peTtm == null ? [] : [row.peTtm]));
  if (values.length === 0) return { line: '', ticks: [] };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max((max - min) * 0.08, 0.4);
  const y0 = Math.max(0, min - pad);
  const y1 = max + pad;
  const yAt = (value: number) =>
    top + (1 - (value - y0) / (y1 - y0 || 1)) * innerH;
  let line = '';
  let drawing = false;
  rows.forEach((row, index) => {
    if (row.peTtm == null) {
      drawing = false;
      return;
    }
    line += `${drawing ? 'L' : 'M'}${xAt(index).toFixed(2)} ${yAt(row.peTtm).toFixed(2)} `;
    drawing = true;
  });
  const ticks = ticksOf(y0, y1).map(value => ({
    value,
    y: yAt(value),
    label: peTickLabel(value),
  }));
  return { line: line.trim(), ticks };
}

/** 构建折线图全量 SVG 几何数据（坐标、刻度、年份、面积、PE 曲线与买卖点位置）。 */
export function buildChartGeom(
  rows: IndexClosePoint[],
  code: string,
  marks: EtfTradeMark[],
  size: { width: number; height: number },
  options: {
    fromZero: boolean;
    extras: number[];
    digits: number;
    level: number | null;
    showNow: boolean;
    /** 纳入纵轴，避免价格落在可见收盘之外时画到图外。 */
    salutePrice?: number | null;
    /** 成交日。不在当前窗口内就不画。 */
    saluteDate?: string | null;
    /** 致敬卖出。只画落在当前窗口里的成交日。 */
    saluteSells?: ReadonlyArray<{ price: number; date: string; portion?: number }> | null;
    /** 纵轴和落点用的价格。缺省时与成交价相同。 */
    salutePlotPrice?: number | null;
    /** 已在全历史序列上确定落点的买卖点映射；传入后只按当前窗口裁剪，不向窗口边缘二次吸附。 */
    placedMarks?: ReadonlyMap<string, EtfTradeMark>;
  }
): ChartGeom {
  const empty: ChartGeom = {
    width: size.width,
    height: size.height,
    left: 0,
    top: 0,
    innerW: 0,
    innerH: 0,
    xs: [],
    ys: [],
    ticks: [],
    years: [],
    line: '',
    area: '',
    peLine: '',
    peTicks: [],
    levelY: null,
    now: null,
    salute: null,
    saluteSells: [],
    marks: [],
  };
  if (size.width < 40 || size.height < 40 || rows.length === 0) return empty;

  const hasPe = rows.some(row => row.peTtm != null);
  const left = options.digits > 2 ? 48 : 52;
  // 右轴留白只看数据有没有市盈率：开关图例不改变绘图区宽度，杜绝整图横向跳位。
  const right = hasPe ? 56 : PLOT_RIGHT;
  const top = PLOT_TOP;
  const bottom = PLOT_BOTTOM;
  const innerW = size.width - left - right;
  const innerH = size.height - top - bottom;
  const saluteAt = saluteIndex(rows, options.saluteDate);
  const salutePrice = saluteAt == null ? null : finitePrice(options.salutePrice);
  const salutePlot = saluteAt == null
    ? null
    : finitePrice(options.salutePlotPrice ?? options.salutePrice);
  const visibleSells = visibleSaluteSells(rows, options.saluteSells);
  const domainExtras = [
    ...options.extras,
    ...(salutePlot == null ? [] : [salutePlot]),
    ...visibleSells.map(item => item.price),
  ];
  const [y0, y1] = plotDomain(rows, code, options.fromZero, domainExtras);
  const t0 = Date.parse(rows[0].tradeDate);
  const t1 = Date.parse(rows[rows.length - 1].tradeDate);
  const xAt = (index: number) =>
    left +
    ((Date.parse(rows[index].tradeDate) - t0) / (t1 - t0 || 1)) * innerW;
  const yAt = (value: number) =>
    top + (1 - (value - y0) / (y1 - y0 || 1)) * innerH;

  const ticks = ticksOf(y0, y1).map(value => ({
    value,
    y: yAt(value),
    label: axisLabel(value, code, rows, options.digits, options.fromZero, y1),
  }));

  const years: Array<{ x: number; year: string }> = [];
  let lastX = -999;
  let lastYear = '';
  const xs: number[] = [];
  const ys: number[] = [];
  const indexByDate = new Map<string, number>();
  let line = '';

  rows.forEach((row, index) => {
    const x = xAt(index);
    const y = yAt(row.close);
    xs.push(x);
    ys.push(y);
    indexByDate.set(row.tradeDate, index);
    line += `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)} `;

    const year = row.tradeDate.slice(0, 4);
    if (year !== lastYear) {
      // 年初挤在上一年旁边时，继续往后找，直到留出 46px 再落字。
      if (index === 0 || x - lastX >= 46 || index === rows.length - 1) {
        lastYear = year;
        lastX = x;
        years.push({ x, year });
      }
    }
  });

  const baseY = (top + innerH).toFixed(2);
  const area = `${line.trim()} L${(xs[xs.length - 1] ?? left).toFixed(2)} ${baseY} L${(xs[0] ?? left).toFixed(2)} ${baseY} Z`;

  const placed = options.placedMarks ?? snapTradeMarksToSeries(rows, marks);
  const places: GeomMark[] = [];
  placed.forEach((mark, date) => {
    const index = indexByDate.get(date);
    if (index === undefined) return;
    places.push({
      x: xs[index],
      y: ys[index],
      side: mark.side,
      price: mark.price,
      date,
      index,
      note: buyPointNote(marks, mark.tradeDate),
    });
  });

  const levelY = options.level == null ? null : yAt(options.level);
  // 市盈率几何始终计算（有数据时），图例开关只影响渲染层 opacity。
  const pe = peOverlay(rows, xAt, top, innerH);
  const lastRow = rows[rows.length - 1];
  const nowY = yAt(lastRow.close);
  const now = options.showNow
    ? {
        x: xs[rows.length - 1],
        y: nowY,
        tagY: Math.max(top + 10, Math.min(top + innerH - 10, nowY)),
        label: lastRow.close.toLocaleString('zh-CN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
      }
    : null;

  return {
    width: size.width,
    height: size.height,
    left,
    top,
    innerW,
    innerH,
    xs,
    ys,
    ticks,
    years,
    line,
    area,
    peLine: pe.line,
    peTicks: pe.ticks,
    levelY,
    now,
    salute: placeSalute(salutePrice, saluteAt, rows, xs, yAt, top, innerH, salutePlot),
    saluteSells: visibleSells.flatMap(item => {
      const placed = placeSalute(item.price, item.index, rows, xs, yAt, top, innerH);
      return placed ? [{ ...placed, portion: item.portion }] : [];
    }),
    marks: places,
  };
}

function finitePrice(price: number | null | undefined): number | null {
  return price != null && Number.isFinite(price) ? price : null;
}

/** 落在当前窗口里的致敬卖出，供纵轴和落点共用。 */
function visibleSaluteSells(
  rows: IndexClosePoint[],
  sells: ReadonlyArray<{ price: number; date: string; portion?: number }> | null | undefined
): Array<{ price: number; index: number; portion: number | null }> {
  return (sells ?? []).flatMap(sell => {
    const price = finitePrice(sell.price);
    const index = saluteIndex(rows, sell.date);
    const portion = sell.portion != null && Number.isFinite(sell.portion) ? sell.portion : null;
    return price == null || index == null ? [] : [{ price, index, portion }];
  });
}

/** 成交日在当前窗口里的下标。窗口外返回空，避免贴到可见区间的端点。 */
function saluteIndex(
  rows: IndexClosePoint[],
  date: string | null | undefined
): number | null {
  if (!date || rows.length === 0) return null;
  const target = Date.parse(date);
  if (!Number.isFinite(target)) return null;
  const first = Date.parse(rows[0].tradeDate);
  const last = Date.parse(rows[rows.length - 1].tradeDate);
  if (target < first || target > last) return null;
  let lo = 0;
  let hi = rows.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (Date.parse(rows[mid].tradeDate) < target) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return 0;
  const prev = Math.abs(Date.parse(rows[lo - 1].tradeDate) - target);
  const next = Math.abs(Date.parse(rows[lo].tradeDate) - target);
  return prev <= next ? lo - 1 : lo;
}

/** 横轴用成交日。纵轴默认用成交价；前复权时落点用拆后价格，price 仍记成交价。 */
function placeSalute(
  price: number | null,
  index: number | null,
  rows: IndexClosePoint[],
  xs: number[],
  yAt: (value: number) => number,
  top: number,
  innerH: number,
  plotPrice?: number | null,
): ChartGeom['salute'] {
  const yPrice = plotPrice ?? price;
  if (price == null || yPrice == null || index == null) return null;
  const y = yAt(yPrice);
  return {
    x: xs[index],
    y,
    tagY: Math.max(top + 10, Math.min(top + innerH - 10, y)),
    price,
    date: rows[index].tradeDate,
  };
}

/** 二分查找离给定横坐标 x 最近的数据点索引。 */
export function nearestIndex(xs: number[], x: number): number {
  let lo = 0;
  let hi = xs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(xs[lo - 1] - x) < Math.abs(xs[lo] - x)) return lo - 1;
  return lo;
}

export function fmtClose(value: number, digits: number): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function slashDate(value: string): string {
  return value.replaceAll('-', '/');
}
