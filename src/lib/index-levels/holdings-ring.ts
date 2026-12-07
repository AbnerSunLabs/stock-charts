import type { IndexTopHoldings } from '@/lib/market/index-top-holdings';

/**
 * 十色按名次固定：第 1 色是站点的靛紫。
 * 在页面底色上相邻两色经配色校验可以分辨，且不含与涨跌同色相的红和绿。
 */
export const HOLDINGS_SLICE_COLORS: readonly string[] = [
  '#4f46e5',
  '#ca8a04',
  '#c026d3',
  '#ea580c',
  '#0369a1',
  '#92400e',
  '#8b5cf6',
  '#ec4899',
  '#7e22ce',
  '#0891b2',
];
export const HOLDINGS_OTHER_COLOR = '#dbe1ea';
/** 「其他」的引导线：扇区的灰色太浅，画成线在页面底色上看不清，单独给一档深一些的灰 */
export const HOLDINGS_OTHER_LEADER_COLOR = '#aeb9c8';
export const HOLDINGS_OTHER_KEY = 'other';
/** 名称不长不短时，环形图一栏至少这么宽才画外侧标签；再窄占比改由图例给出。名称更长时门槛相应抬高 */
export const HOLDINGS_RING_CALLOUT_WIDTH = 560;
/** 三栏排布（图 | 图例 | 结构观察）里，图以外固定要占掉的宽度 */
export const HOLDINGS_COLUMN_GAP = 48;
export const HOLDINGS_CARD_WIDTH = 354;
/** 两栏排布（图 | 结构观察）里，「结构观察」的宽度和它前面的间距 */
export const HOLDINGS_TWO_COLUMN_REST = 340 + 32;
/** 图例一栏里色块加上它和名称之间的间距 */
export const HOLDINGS_LEGEND_CHROME = 24;

/** 环形图里的一个扇区：十只持仓各占一个，其余成分股归成「其他」。 */
export interface HoldingsSlice {
  key: string;
  name: string;
  /** 占整只指数的权重（%） */
  weight: number;
  color: string;
  /** 证券代码，「其他」为空串 */
  code: string;
  industry: string;
}

export interface HoldingsRingSegment {
  slice: HoldingsSlice;
  /** 扇区本身，画在留白之上 */
  path: string;
  /**
   * 垫在扇区下面的留白，比扇区大一圈。留白只占自己的地方、不伸进隔壁，
   * 再窄的扇区也不会被邻居的留白盖住，鼠标点得到
   */
  base: string;
  /** 留白的宽度（一圈各占一半）。窄扇区收窄，免得被留白吃掉 */
  gap: number;
  /** 扇区正中间的一点（图内坐标）：键盘聚焦时提示卡停在这里 */
  anchor: Point;
}

export interface HoldingsCallout {
  key: string;
  name: string;
  weight: number;
  color: string;
  /** 引导线的颜色 */
  leaderColor: string;
  /** 引导线路径 */
  leader: string;
  textX: number;
  /** 名称这一行的基线 */
  nameY: number;
  /** 权重这一行的基线 */
  weightY: number;
  anchor: 'start' | 'end';
}

export interface HoldingsRingLayout {
  width: number;
  height: number;
  /** 圆环外沿的半径 */
  radius: number;
  /** 圆心 */
  center: [number, number];
  segments: HoldingsRingSegment[];
  /** 外侧标签；一栏不够宽时为空 */
  callouts: HoldingsCallout[];
}

type Point = readonly [number, number];
type Side = 1 | -1;

interface RingGeometry {
  cx: number;
  cy: number;
  radius: number;
  inner: number;
}

/** 带起止角的扇区。角度从 12 点起、顺时针为正。 */
interface ArcSlice extends HoldingsSlice {
  start: number;
  end: number;
  mid: number;
}

const RING_MAX_RADIUS = 154;
/** 圆环上下各留的余量：容纳扇区之间的描边 */
const RING_VERTICAL_MARGIN = 8;
/** 一栏刚好达到门槛宽度时，外侧标签里名称能占的宽度 */
const CALLOUT_NAME_BUDGET = 78;
const CJK_CHAR_WIDTH = 13;
const OTHER_CHAR_WIDTH = 7;
const RING_MIN_RADIUS = 40;
const RING_HEIGHT_WITH_CALLOUTS = 420;
const RING_HEIGHT_COMPACT = 360;
const RING_HEIGHT_NARROW = 300;
const RING_NARROW_WIDTH = 400;
/** 画外侧标签时圆环两侧各留出的宽度：引导线的弧、标签环和文字都在里面 */
const CALLOUT_SIDE_ROOM = 154;
const COMPACT_SIDE_MARGIN = 16;
const LABEL_TOP = 22;
const LEADER_STUB = 10;
const LEADER_BASE_GAP = 3;
const LEADER_STEP = 2;
const LABEL_TEXT_GAP = 6;
const LABEL_SLOT = 38;
const LABEL_SLOT_TIGHT = 36;
const FULL_TURN = Math.PI * 2;

function pointAt(geom: Pick<RingGeometry, 'cx' | 'cy'>, distance: number, angle: number): Point {
  return [geom.cx + distance * Math.sin(angle), geom.cy - distance * Math.cos(angle)];
}

const fixed = (value: number): string => value.toFixed(2);
const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** 名称在图上大致占多宽：汉字和全角符号按字号算，其他字符按半个多一点。 */
function estimateNameWidth(name: string): number {
  let width = 0;
  for (const char of name) {
    width += /[\u3400-\u9fff\uff00-\uffef]/.test(char) ? CJK_CHAR_WIDTH : OTHER_CHAR_WIDTH;
  }
  return width;
}

/** 画外侧标签需要的最小一栏宽度：名称越长，留给名称的地方要越多。 */
export function holdingsRingCalloutWidth(slices: readonly HoldingsSlice[]): number {
  const longest = Math.max(0, ...slices.map((slice) => estimateNameWidth(slice.name)));
  return HOLDINGS_RING_CALLOUT_WIDTH + 2 * Math.max(0, longest - CALLOUT_NAME_BUDGET);
}

/**
 * 三栏（图 | 图例 | 结构观察）放得下吗：图那一栏要够画外侧标签。
 * 图例的宽度会随名称长短变化，所以按实际量到的图例宽度算，而不是只看窗口宽度。
 */
export function fitsHoldingsColumns(
  bodyWidth: number,
  legendNameWidth: number,
  calloutWidth: number
): boolean {
  const legend = legendNameWidth + HOLDINGS_LEGEND_CHROME;
  return bodyWidth - HOLDINGS_COLUMN_GAP * 2 - HOLDINGS_CARD_WIDTH - legend >= calloutWidth;
}

/**
 * 两栏（图 | 结构观察）放得下外侧标签吗：放不下就让图占整行，「结构观察」和图例并排在下，
 * 不要让外侧标签因为窗口宽了 1px 反而消失。和三栏一样按实测宽度算；
 * 还没量到宽度时按放得下处理，和样式的默认排布（两栏）一致。
 */
export function fitsHoldingsTwoColumns(bodyWidth: number, calloutWidth: number): boolean {
  return bodyWidth <= 0 || bodyWidth - HOLDINGS_TWO_COLUMN_REST >= calloutWidth;
}

/** 十只持仓各一色，其余成分股归成一段灰色「其他」；前十已经占满时没有「其他」。 */
export function toHoldingsSlices(holdings: IndexTopHoldings): HoldingsSlice[] {
  const items = holdings.items.map((item, index) => ({
    key: String(item.rank),
    name: item.name,
    weight: item.weight,
    color: HOLDINGS_SLICE_COLORS[index] ?? HOLDINGS_OTHER_COLOR,
    code: item.code,
    industry: item.industry,
  }));
  const rest = Math.round((100 - holdings.top10Sum) * 100) / 100;
  if (rest <= 0) return items;
  return [
    ...items,
    { key: HOLDINGS_OTHER_KEY, name: '其他', weight: rest, color: HOLDINGS_OTHER_COLOR, code: '', industry: '' },
  ];
}

/**
 * 环形图从 12 点起顺时针按名次排。
 * 宽度够时给每个扇区画外侧标签，不够时只画圆环，占比由图例给出。
 * 圆环的半径同时受宽度和高度约束，矮图里不会上下被裁。
 */
export function layoutHoldingsRing(
  slices: readonly HoldingsSlice[],
  width: number
): HoldingsRingLayout {
  const safeWidth = Math.max(260, Math.floor(width));
  const withCallouts = safeWidth >= holdingsRingCalloutWidth(slices);
  const height = withCallouts
    ? RING_HEIGHT_WITH_CALLOUTS
    : safeWidth < RING_NARROW_WIDTH
      ? RING_HEIGHT_NARROW
      : RING_HEIGHT_COMPACT;
  const sideRoom = withCallouts ? CALLOUT_SIDE_ROOM : COMPACT_SIDE_MARGIN;
  const radius = Math.max(
    RING_MIN_RADIUS,
    Math.min(RING_MAX_RADIUS, safeWidth / 2 - sideRoom, height / 2 - RING_VERTICAL_MARGIN)
  );
  const geom: RingGeometry = {
    cx: safeWidth / 2,
    cy: height / 2,
    radius,
    inner: Math.round(radius * 0.7),
  };
  const arcs = toArcSlices(slices);
  return {
    width: safeWidth,
    height,
    radius,
    center: [geom.cx, geom.cy],
    segments: arcs.map((slice) => toRingSegment(slice, geom)),
    callouts: withCallouts
      ? placeCallouts(arcs, geom, { labelRadius: geom.cy - LABEL_TOP, height })
      : [],
  };
}

function toArcSlices(slices: readonly HoldingsSlice[]): ArcSlice[] {
  const total = slices.reduce((sum, slice) => sum + slice.weight, 0);
  if (total <= 0) return [];
  let angle = 0;
  return slices.map((slice) => {
    const start = angle;
    angle += (slice.weight / total) * FULL_TURN;
    return { ...slice, start, end: angle, mid: (start + angle) / 2 };
  });
}

function toRingSegment(slice: ArcSlice, geom: RingGeometry): HoldingsRingSegment {
  const arc = ((slice.end - slice.start) / FULL_TURN) * Math.PI * (geom.radius + geom.inner);
  const ideal = arc >= 28 ? 2.5 : arc >= 10 ? 1.2 : 0.5;
  const gap = Math.min(ideal, arc * 0.4);
  return {
    slice,
    path: ringSlicePath(slice, geom, geom.radius, geom.inner),
    base: ringSlicePath(slice, geom, geom.radius + gap / 2, geom.inner - gap / 2),
    gap,
    anchor: pointAt(geom, (geom.radius + geom.inner) / 2, slice.mid),
  };
}

/** 以 inner 到 outer 为内外半径画一个扇区：外弧、一条径向边、内弧、另一条径向边。 */
function ringSlicePath(
  slice: ArcSlice,
  geom: Pick<RingGeometry, 'cx' | 'cy'>,
  outer: number,
  inner: number
): string {
  const [x0, y0] = pointAt(geom, outer, slice.start);
  const [x1, y1] = pointAt(geom, outer, slice.end);
  const [x2, y2] = pointAt(geom, inner, slice.end);
  const [x3, y3] = pointAt(geom, inner, slice.start);
  const large = slice.end - slice.start > Math.PI ? 1 : 0;
  return (
    `M${fixed(x0)} ${fixed(y0)}A${fixed(outer)} ${fixed(outer)} 0 ${large} 1 ${fixed(x1)} ${fixed(y1)}` +
    `L${fixed(x2)} ${fixed(y2)}A${fixed(inner)} ${fixed(inner)} 0 ${large} 0 ${fixed(x3)} ${fixed(y3)}Z`
  );
}

interface AnchoredSlice extends ArcSlice {
  /** 引导线离开圆环那一点的高度，标签尽量贴着它放 */
  anchorY: number;
}

/**
 * 外侧标签分左右两侧各自避让。引导线先沿半径出来，贴着圆环外沿走一段弧，
 * 再沿放射线送到标签。每条线走一圈自己的半径：被往上挪的由内向外排，
 * 其余（原位或往下挪的）由外向内排，这样再挤也不会交叉或压到圆环。
 */
function placeCallouts(
  slices: readonly ArcSlice[],
  geom: RingGeometry,
  box: { labelRadius: number; height: number }
): HoldingsCallout[] {
  const sides: readonly Side[] = [1, -1];
  return sides.flatMap((dir) => {
    const list = slices
      .filter((slice) => (dir > 0 ? Math.sin(slice.mid) >= 0 : Math.sin(slice.mid) < 0))
      .map((slice): AnchoredSlice => ({ ...slice, anchorY: pointAt(geom, geom.radius + LEADER_STUB, slice.mid)[1] }))
      .sort((left, right) => left.anchorY - right.anchorY);
    return layoutSide(list, dir, geom, box);
  });
}

function layoutSide(
  list: readonly AnchoredSlice[],
  dir: Side,
  geom: RingGeometry,
  box: { labelRadius: number; height: number }
): HoldingsCallout[] {
  const count = list.length;
  if (count === 0) return [];
  const bottom = box.height - LABEL_TOP;
  const ideal = count >= 10 ? LABEL_SLOT_TIGHT : LABEL_SLOT;
  // 标签多到按正常间距放不下时，间距收到「刚好放得下」，上下边界始终成立
  const slot = Math.min(ideal, (bottom - LABEL_TOP) / (count - 1));
  const rows = spreadRows(list.map((slice) => slice.anchorY), slot, LABEL_TOP, bottom);
  // 被往上挪的（标签落在出发点上方）走内侧的几圈。
  // 起止角换算到同一半径上比：标签所在位置的余弦比扇区自己的大，就是往上走。
  // 不能拿「圆环外 10px 处的出发点高度」直接和标签行比：两处半径不同，
  // 靠近顶部的标签会被判反，弧线的圈数分错，引导线交叉
  const raised = rows.map((y, index) => {
    const cosine = clamp((geom.cy - y) / box.labelRadius, -1, 1);
    return cosine > Math.cos(list[index].mid);
  });
  const upCount = raised.filter(Boolean).length;
  return list.map((slice, index) => {
    const cosine = clamp((geom.cy - rows[index]) / box.labelRadius, -1, 1);
    const phi = dir > 0 ? Math.acos(cosine) : FULL_TURN - Math.acos(cosine);
    const above = raised.slice(0, index).filter(Boolean).length;
    const below = index - above;
    const ring = raised[index]
      ? geom.radius + LEADER_BASE_GAP + LEADER_STEP * above
      : geom.radius + LEADER_BASE_GAP + LEADER_STEP * (upCount + (count - upCount - 1 - below));
    const [sx, sy] = pointAt(geom, geom.radius, slice.mid);
    const [ax, ay] = pointAt(geom, ring, slice.mid);
    const [bx, by] = pointAt(geom, ring, phi);
    const [lx, ly] = pointAt(geom, box.labelRadius, phi);
    return {
      key: slice.key,
      name: slice.name,
      weight: slice.weight,
      color: slice.color,
      leaderColor: slice.key === HOLDINGS_OTHER_KEY ? HOLDINGS_OTHER_LEADER_COLOR : slice.color,
      leader:
        `M${fixed(sx)} ${fixed(sy)}L${fixed(ax)} ${fixed(ay)}` +
        `A${fixed(ring)} ${fixed(ring)} 0 0 ${phi > slice.mid ? 1 : 0} ${fixed(bx)} ${fixed(by)}` +
        `L${fixed(lx)} ${fixed(ly)}`,
      textX: lx + dir * LABEL_TEXT_GAP,
      nameY: ly - 3,
      weightY: ly + 14,
      anchor: dir > 0 ? 'start' : 'end',
    };
  });
}

/**
 * 标签高度先贴着各自的出发点，自上而下推开；最后一个超出下边界时，
 * 把它按回下边界再自下而上往回推。两侧都收在边界内、相邻保持间距。
 * （不能整体上移：那会把顶上的几个标签挤出上边界，被角度钳位后叠到同一点。）
 * 步长由调用方按标签数量给定，保证边界内放得下。
 */
function spreadRows(anchors: readonly number[], slot: number, top: number, bottom: number): number[] {
  const rows = anchors.map((y) => clamp(y, top, bottom));
  for (let index = 1; index < rows.length; index += 1) {
    rows[index] = Math.max(rows[index], rows[index - 1] + slot);
  }
  rows[rows.length - 1] = Math.min(rows[rows.length - 1], bottom);
  for (let index = rows.length - 2; index >= 0; index -= 1) {
    rows[index] = Math.min(rows[index], rows[index + 1] - slot);
  }
  return rows;
}
