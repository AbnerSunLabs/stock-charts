import {
  fitsHoldingsColumns,
  fitsHoldingsTwoColumns,
  HOLDINGS_CARD_WIDTH,
  HOLDINGS_COLUMN_GAP,
  HOLDINGS_LEGEND_CHROME,
  HOLDINGS_OTHER_COLOR,
  HOLDINGS_OTHER_KEY,
  HOLDINGS_OTHER_LEADER_COLOR,
  HOLDINGS_RING_CALLOUT_WIDTH,
  HOLDINGS_SLICE_COLORS,
  HOLDINGS_TWO_COLUMN_REST,
  holdingsRingCalloutWidth,
  layoutHoldingsRing,
  toHoldingsSlices,
} from '@/lib/index-levels/holdings-ring';
import type { IndexTopHoldings } from '@/lib/market/index-top-holdings';
import { SAMPLE_HOLDINGS } from './holdings-samples';

const FULL_TURN = Math.PI * 2;
/** 中证500 2026-12-03 的真实十大权重：合计很小，外侧标签会被挤到同一侧。 */
const DIFFUSE_WEIGHTS = [1.26, 1.1, 1.09, 0.99, 0.85, 0.76, 0.72, 0.7, 0.62, 0.62];
/** 中证医疗同一天：合计过半，标签左右两侧都有。 */
const CONCENTRATED_WEIGHTS = [14.04, 11.02, 7, 5.55, 4.96, 3.52, 3.03, 2.92, 2.76, 2.57];

function topHoldings(
  weights: readonly number[],
  top10Sum = weights.reduce((a, b) => a + b, 0),
  names?: readonly string[]
): IndexTopHoldings {
  return {
    indexCode: '000905.SH',
    source: 'csindex',
    asOf: '2026-12-03',
    top10Sum,
    items: weights.map((weight, index) => ({
      rank: index + 1,
      code: `60000${index}`,
      name: names?.[index] ?? `股票${index + 1}`,
      weight,
      industry: '半导体',
    })),
  };
}

/** 同一侧的全部外侧标签：按名称行的基线从上到下。 */
function rowsOnSide(layout: ReturnType<typeof layoutHoldingsRing>, anchor: 'start' | 'end') {
  return [...layout.callouts.filter((callout) => callout.anchor === anchor)].sort(
    (a, b) => a.nameY - b.nameY
  );
}

/** 断言一侧的标签都收在图内、相邻之间留得下一个两行标签的位置。 */
function expectRowsSpread(layout: ReturnType<typeof layoutHoldingsRing>, anchor: 'start' | 'end'): void {
  const rows = rowsOnSide(layout, anchor);
  rows.forEach((callout, index) => {
    expect(callout.nameY).toBeGreaterThanOrEqual(22 - 3 - 1e-6);
    expect(callout.weightY).toBeLessThanOrEqual(layout.height - 22 + 14 + 1e-6);
    if (index > 0) expect(callout.nameY - rows[index - 1].nameY).toBeGreaterThanOrEqual(36 - 1e-6);
  });
}

/**
 * 从扇区路径里读出四个角点：外弧起点、外弧终点、内弧终点、内弧起点。
 * 路径是 M x0 y0 A … x1 y1 L x2 y2 A … x3 y3 Z，四个点依次是第 1、2、8、9、10、11、17、18 个数。
 */
function sliceCorners(path: string): [Point, Point, Point, Point] {
  const numbers = (path.match(/-?[\d.]+/g) ?? []).map(Number);
  const point = (x: number, y: number): Point => [numbers[x], numbers[y]];
  return [point(0, 1), point(7, 8), point(9, 10), point(16, 17)];
}

/** 外弧、内弧各自用不用「大弧」画（自己扫过的角度跨过半圈才用）。 */
function arcIsLarge(path: string): { outer: boolean; inner: boolean } {
  const numbers = path.match(/-?[\d.]+/g) ?? [];
  return { outer: Number(numbers[5]) === 1, inner: Number(numbers[14]) === 1 };
}

/** 以圆心为原点，把一点换成「从 12 点起、顺时针为正」的角度。 */
function angleAt(center: [number, number], x: number, y: number): number {
  const angle = Math.atan2(x - center[0], -(y - center[1]));
  return angle < -1e-6 ? angle + FULL_TURN : angle;
}

/** 两个角度在「转满一圈算重合」的意义上相等（路径坐标只保留两位小数，角度留一点误差）。 */
function expectSameAngle(actual: number, expected: number): void {
  const delta = Math.abs(((actual - expected) % FULL_TURN + FULL_TURN) % FULL_TURN);
  expect(Math.min(delta, FULL_TURN - delta)).toBeLessThan(1e-3);
}

/** 一段扇区外弧的起止角（从 12 点起、顺时针为正）和它扫过的角度。 */
function outerSpan(layout: ReturnType<typeof layoutHoldingsRing>, path: string) {
  const [outerStart, outerEnd] = sliceCorners(path);
  const start = angleAt(layout.center, outerStart[0], outerStart[1]);
  const end = angleAt(layout.center, outerEnd[0], outerEnd[1]);
  return { start, end, sweep: (end - start + FULL_TURN) % FULL_TURN };
}

/** 一段扇区两条径向边各自离圆心多远（垂直距离）：就是它每侧让出来的那半个缝。 */
function edgeOffsets(layout: ReturnType<typeof layoutHoldingsRing>, path: string): [number, number] {
  const [outerStart, outerEnd, innerEnd, innerStart] = sliceCorners(path);
  const distance = (outer: Point, inner: Point): number => {
    const [ax, ay] = [outer[0] - layout.center[0], outer[1] - layout.center[1]];
    const [bx, by] = [inner[0] - layout.center[0], inner[1] - layout.center[1]];
    return Math.abs(ax * by - ay * bx) / Math.hypot(bx - ax, by - ay);
  };
  return [distance(outerStart, innerStart), distance(outerEnd, innerEnd)];
}

describe('前十大持仓的扇区', () => {
  it('十只持仓按名次各占一色，其余成分股归成「其他」', () => {
    // 官网给的合计是 8.72，比十条公布的权重直接相加多 0.01
    const slices = toHoldingsSlices(topHoldings(DIFFUSE_WEIGHTS, 8.72));

    expect(slices).toHaveLength(11);
    expect(slices.slice(0, 10).map((slice) => slice.color)).toEqual(HOLDINGS_SLICE_COLORS);
    expect(slices.slice(0, 10).map((slice) => slice.key)).toEqual(
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']
    );
    expect(slices[10]).toMatchObject({
      key: HOLDINGS_OTHER_KEY,
      name: '其他',
      weight: 91.28,
      color: HOLDINGS_OTHER_COLOR,
    });
  });

  it('前十已经占满整只指数时没有「其他」', () => {
    const slices = toHoldingsSlices(topHoldings(Array(10).fill(10), 100));

    expect(slices).toHaveLength(10);
    expect(slices.some((slice) => slice.key === HOLDINGS_OTHER_KEY)).toBe(false);
  });

  it.each([
    ['集中的', CONCENTRATED_WEIGHTS],
    ['分散的', DIFFUSE_WEIGHTS],
  ])('%s指数：扇区从 12 点起按权重排满一圈，相邻之间隔着一条等宽的缝', (_label, weights) => {
    const total = 100;
    const layout = layoutHoldingsRing(toHoldingsSlices(topHoldings(weights)), 640);
    const radius = layout.radius;
    const inner = Math.round(radius * 0.7);

    let previousGridEnd = 0;
    let previousOuterEnd = 0;
    let previousInnerEnd = 0;
    let previousPad = 0;
    let covered = 0;
    layout.segments.forEach((segment, index) => {
      const pad = segment.gap / 2;
      const [outerStart, outerEnd, innerEnd, innerStart] = sliceCorners(segment.path);
      const { start, end, sweep } = outerSpan(layout, segment.path);
      // 两侧各让出半个缝之后原来的位置：起点和前一段原来的终点相接
      const gridStart = start - Math.asin(pad / radius);
      const gridEnd = end + Math.asin(pad / radius);
      if (index === 0) expect(Math.abs(gridStart)).toBeLessThan(1e-4);
      else expectSameAngle(gridStart, previousGridEnd);
      const gridSweep = (gridEnd - gridStart + FULL_TURN) % FULL_TURN;
      expect(gridSweep).toBeCloseTo((segment.slice.weight / total) * FULL_TURN, 3);
      const innerSweep =
        (angleAt(layout.center, innerEnd[0], innerEnd[1]) -
          angleAt(layout.center, innerStart[0], innerStart[1]) +
          FULL_TURN) %
        FULL_TURN;
      const flags = arcIsLarge(segment.path);
      // 对的是画出来的那一段，不是让缝之前的角度：半圈附近让缝之后可能已经不到半圈
      expect(flags.outer).toBe(sweep > Math.PI);
      expect(flags.inner).toBe(innerSweep > Math.PI);

      // 和前一段之间的缝：外沿、内沿一样宽，等于两段各让出的半个缝相加
      const outerSeam = (start - previousOuterEnd + FULL_TURN) % FULL_TURN;
      const innerSeam =
        (angleAt(layout.center, innerStart[0], innerStart[1]) - previousInnerEnd + FULL_TURN) % FULL_TURN;
      if (index > 0) {
        expect(radius * Math.sin(outerSeam)).toBeCloseTo(previousPad + pad, 1);
        expect(inner * Math.sin(innerSeam)).toBeCloseTo(previousPad + pad, 1);
      }
      // 让缝的时候角平分线没动：引导线从扇区的正中间出来
      expect(Math.abs(start + end - (gridStart + gridEnd))).toBeLessThan(1e-9);

      covered += gridSweep;
      previousGridEnd = gridEnd;
      previousOuterEnd = end;
      previousInnerEnd = angleAt(layout.center, innerEnd[0], innerEnd[1]);
      previousPad = pad;
    });
    // 一圈排满：最后一段让出半个缝之后，原来的终点回到 12 点，和第一段之间同样隔着一条缝
    expect(covered).toBeCloseTo(FULL_TURN, 2);
    expect(Math.abs(previousGridEnd - FULL_TURN)).toBeLessThan(1e-3);
  });

  it.each([
    ['外弧仍跨过半圈、内弧已经不到', 50.3, true, false],
    ['让缝之后外弧也不再跨过半圈', 50.1, false, false],
  ])(
    '「其他」占一半出头（%s）时，内外弧各自按自己扫过的角度决定大弧',
    (_label, otherWeight, outerLarge, innerLarge) => {
      const share = (100 - otherWeight) / 10;
      const layout = layoutHoldingsRing(
        toHoldingsSlices(topHoldings(Array(10).fill(share), 100 - otherWeight)),
        640
      );
      const other = layout.segments.find((segment) => segment.slice.key === HOLDINGS_OTHER_KEY);
      expect(other).toBeDefined();
      const flags = arcIsLarge(other?.path ?? '');
      expect(flags.outer).toBe(outerLarge);
      expect(flags.inner).toBe(innerLarge);
      const [, , innerEnd, innerStart] = sliceCorners(other?.path ?? '');
      const innerSweep =
        (angleAt(layout.center, innerEnd[0], innerEnd[1]) -
          angleAt(layout.center, innerStart[0], innerStart[1]) +
          FULL_TURN) %
        FULL_TURN;
      expect(flags.outer).toBe(outerSpan(layout, other?.path ?? '').sweep > Math.PI);
      expect(flags.inner).toBe(innerSweep > Math.PI);
    }
  );

  it('窄扇区之间的缝跟着收窄，每一段自己至少留得下六成的弧长', () => {
    const slices = toHoldingsSlices(topHoldings(DIFFUSE_WEIGHTS));
    const layout = layoutHoldingsRing(slices, 640);
    const midRadius = (layout.radius + Math.round(layout.radius * 0.7)) / 2;

    layout.segments.forEach((segment, index) => {
      const arc = (slices[index].weight / 100) * FULL_TURN * midRadius;
      expect(segment.gap).toBeLessThanOrEqual(2.5);
      expect(segment.gap).toBeLessThanOrEqual(arc * 0.4 + 1e-9);
      // 让缝的是一条和原来的径向边平行的线，离它正好半个缝：所以从内沿到外沿，缝一样宽
      //（路径坐标只保留两位小数，量出来有一点误差）
      expect(edgeOffsets(layout, segment.path)).toEqual([
        expect.closeTo(segment.gap / 2, 1),
        expect.closeTo(segment.gap / 2, 1),
      ]);
      // 画出来的那一段（量外沿）：原来的弧长减去两侧让出去的缝
      const outerArcLength = (slices[index].weight / 100) * FULL_TURN * layout.radius;
      expect(outerSpan(layout, segment.path).sweep * layout.radius).toBeCloseTo(
        outerArcLength - segment.gap,
        1
      );
    });
    // 「其他」占九成以上，用最宽的缝；中证500 自己那十段每段不到 11px
    expect(layout.segments[10].gap).toBe(2.5);
    expect(Math.max(...layout.segments.slice(0, 10).map((segment) => segment.gap))).toBe(1.2);
  });

  it('权重只有 0.1% 的扇区也留得下能点的那一条：缝跟着收到 0.3px，自己还剩六成', () => {
    const layout = layoutHoldingsRing(
      toHoldingsSlices(topHoldings([20, 20, 20, 20, 19.5, 0.1, 0.1, 0.1, 0.1, 0.1])),
      378
    );
    const radius = layout.radius;
    const midRadius = (radius + Math.round(radius * 0.7)) / 2;

    layout.segments.slice(5, 10).forEach((segment) => {
      const arc = (0.1 / 100) * FULL_TURN * midRadius;
      expect(segment.gap).toBeCloseTo(arc * 0.4, 6);
      expect(edgeOffsets(layout, segment.path)).toEqual([
        expect.closeTo(segment.gap / 2, 1),
        expect.closeTo(segment.gap / 2, 1),
      ]);
      // 外沿上这一段还剩：原来的弧长减去缝，比原来的一半还多
      const visible = outerSpan(layout, segment.path).sweep * radius;
      expect(visible).toBeCloseTo((0.1 / 100) * FULL_TURN * radius - segment.gap, 2);
      expect(visible).toBeGreaterThan(0.15);
    });
  });
});

describe('前十大持仓的外侧标签', () => {
  it('一栏够宽时每个扇区都有标签，左右两侧各自排开且互不重叠', () => {
    for (const weights of [CONCENTRATED_WEIGHTS, DIFFUSE_WEIGHTS]) {
      const layout = layoutHoldingsRing(toHoldingsSlices(topHoldings(weights)), 640);

      expect(layout.callouts).toHaveLength(11);
      const right = layout.callouts.filter((callout) => callout.anchor === 'start');
      const left = layout.callouts.filter((callout) => callout.anchor === 'end');
      expect(right.length + left.length).toBe(11);
      for (const anchor of ['start', 'end'] as const) expectRowsSpread(layout, anchor);
      right.forEach((callout) => expect(callout.textX).toBeGreaterThan(layout.center[0]));
      left.forEach((callout) => expect(callout.textX).toBeLessThan(layout.center[0]));
    }
  });

  it('扇区落在哪半边，标签就排在哪半边（右下方的扇区不会被排到左边）', () => {
    const slices = toHoldingsSlices(topHoldings(CONCENTRATED_WEIGHTS));
    const total = slices.reduce((sum, slice) => sum + slice.weight, 0);
    const layout = layoutHoldingsRing(slices, 640);
    let cumulative = 0;

    slices.forEach((slice) => {
      const mid = ((cumulative + slice.weight / 2) / total) * FULL_TURN;
      cumulative += slice.weight;
      const callout = layout.callouts.find((item) => item.key === slice.key);
      // 用余弦判断会把右下方（90° 到 180°）的扇区错排到左边，引导线横穿圆环
      expect(callout?.anchor).toBe(Math.sin(mid) >= 0 ? 'start' : 'end');
    });
  });

  it('引导线贴着圆环外沿走，弧线的半径始终大于圆环', () => {
    const layout = layoutHoldingsRing(toHoldingsSlices(topHoldings(DIFFUSE_WEIGHTS)), 640);

    layout.callouts.forEach((callout) => {
      const match = /A([\d.]+) ([\d.]+) 0 0 [01] /.exec(callout.leader);
      expect(match).not.toBeNull();
      expect(Number(match?.[1])).toBeGreaterThan(layout.radius);
    });
  });

  it('引导线用自己的扇区颜色；「其他」的扇区灰太浅，引导线用深一档的灰', () => {
    const layout = layoutHoldingsRing(toHoldingsSlices(topHoldings(DIFFUSE_WEIGHTS)), 640);

    layout.callouts.forEach((callout) => {
      expect(callout.leaderColor).toBe(
        callout.key === HOLDINGS_OTHER_KEY ? HOLDINGS_OTHER_LEADER_COLOR : callout.color
      );
    });
    expect(layout.callouts.find((callout) => callout.key === HOLDINGS_OTHER_KEY)?.leaderColor).not.toBe(
      HOLDINGS_OTHER_COLOR
    );
  });

  it('引导线各自一圈半径，同侧的任意两条不会叠在一起', () => {
    const layout = layoutHoldingsRing(toHoldingsSlices(topHoldings(DIFFUSE_WEIGHTS)), 640);
    // 中证500 的十只都在右上方：右侧要排下十个标签
    const right = layout.callouts.filter((callout) => callout.anchor === 'start');
    const rings = right.map((callout) => Number(/A([\d.]+) /.exec(callout.leader)?.[1]));

    expect(right).toHaveLength(10);
    expect(new Set(rings).size).toBe(rings.length);
  });

  it.each([
    [HOLDINGS_RING_CALLOUT_WIDTH - 1, 0],
    [HOLDINGS_RING_CALLOUT_WIDTH, 11],
    [1280, 11],
  ])('一栏宽 %ipx 时画 %i 个外侧标签', (width, expected) => {
    const layout = layoutHoldingsRing(toHoldingsSlices(topHoldings(DIFFUSE_WEIGHTS)), width);

    expect(layout.callouts).toHaveLength(expected);
  });

  it('画不了外侧标签时圆环相应缩小、不出界', () => {
    const layout = layoutHoldingsRing(toHoldingsSlices(topHoldings(DIFFUSE_WEIGHTS)), 320);

    expect(layout.callouts).toHaveLength(0);
    expect(layout.radius * 2).toBeLessThanOrEqual(layout.width);
    expect(layout.height).toBe(300);
  });
});

describe('审查退回的问题不再复发', () => {
  it('矮图里圆环的半径同时受高度约束，上下不会被裁（图宽 340 到 399 的高只有 300）', () => {
    for (const width of [340, 350, 399]) {
      const layout = layoutHoldingsRing(toHoldingsSlices(topHoldings(DIFFUSE_WEIGHTS)), width);
      // 键盘聚焦时描边露在扇区外侧，直径加上它也要收在图内
      expect(layout.height).toBe(300);
      expect(layout.radius * 2 + 2.5).toBeLessThanOrEqual(layout.height);
      expect(layout.radius * 2 + 2.5).toBeLessThanOrEqual(layout.width);
    }
    const tall = layoutHoldingsRing(toHoldingsSlices(topHoldings(DIFFUSE_WEIGHTS)), 420);
    expect(tall.radius).toBe(154);
  });

  it('出发点挤在上方、后面跟着一长串小扇区时，标签仍然上下排开，不会有两个叠到顶边同一点', () => {
    // 前三各 12%，其余七只各 0.5%：十个小扇区的出发点都挤在圆环右下角
    const layout = layoutHoldingsRing(
      toHoldingsSlices(topHoldings([12, 12, 12, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5])),
      640
    );

    expect(layout.callouts).toHaveLength(11);
    expectRowsSpread(layout, 'start');
    expectRowsSpread(layout, 'end');
    const right = rowsOnSide(layout, 'start');
    expect(right).toHaveLength(10);
    const spots = new Set(right.map((callout) => `${callout.textX},${callout.nameY}`));
    expect(spots.size).toBe(10);
  });

  it('名称很长时，画外侧标签需要的宽度相应抬高，名称不会伸出图外', () => {
    const short = toHoldingsSlices(topHoldings(DIFFUSE_WEIGHTS));
    const longNames = DIFFUSE_WEIGHTS.map((_weight, index) => (index === 0 ? '中国国际航空股份' : `股票${index + 1}`));
    const long = toHoldingsSlices(topHoldings(DIFFUSE_WEIGHTS, 8.72, longNames));

    expect(holdingsRingCalloutWidth(short)).toBe(HOLDINGS_RING_CALLOUT_WIDTH);
    // 八个汉字比留出的名称位置多 26px，左右两侧各让出这么多
    expect(holdingsRingCalloutWidth(long)).toBe(HOLDINGS_RING_CALLOUT_WIDTH + 52);
    expect(layoutHoldingsRing(long, HOLDINGS_RING_CALLOUT_WIDTH).callouts).toHaveLength(0);
    expect(layoutHoldingsRing(long, HOLDINGS_RING_CALLOUT_WIDTH + 51).callouts).toHaveLength(0);
    expect(layoutHoldingsRing(long, HOLDINGS_RING_CALLOUT_WIDTH + 52).callouts).toHaveLength(11);
  });

  it('三栏放不放得下按实测宽度判断：图那一栏要够画外侧标签', () => {
    const calloutWidth = HOLDINGS_RING_CALLOUT_WIDTH;
    const besideChart = HOLDINGS_COLUMN_GAP * 2 + HOLDINGS_CARD_WIDTH + HOLDINGS_LEGEND_CHROME;
    // 名称占 80px：区块内容宽度正好等于「图 + 其余各部分」，算放得下；再窄 1px 就放不下
    expect(fitsHoldingsColumns(calloutWidth + besideChart + 80, 80, calloutWidth)).toBe(true);
    expect(fitsHoldingsColumns(calloutWidth + besideChart + 80 - 1, 80, calloutWidth)).toBe(false);
    // 同样的宽度，名称短两个字就放得下
    expect(fitsHoldingsColumns(calloutWidth + besideChart + 80 - 1, 78, calloutWidth)).toBe(true);
    // 还没量到宽度时按放不下处理
    expect(fitsHoldingsColumns(0, 0, calloutWidth)).toBe(false);
  });

  it('两栏放不放得下也按实测宽度判断：图那一栏不够画外侧标签就让图占整行', () => {
    // 名称不长不短时门槛是 560：两栏里图正好这么宽，算放得下；再窄 1px 就放不下
    expect(fitsHoldingsTwoColumns(HOLDINGS_TWO_COLUMN_REST + 560, 560)).toBe(true);
    expect(fitsHoldingsTwoColumns(HOLDINGS_TWO_COLUMN_REST + 559, 560)).toBe(false);
    // 同样的宽度，名称长三个汉字（门槛抬到 586）就放不下
    expect(fitsHoldingsTwoColumns(HOLDINGS_TWO_COLUMN_REST + 560, 586)).toBe(false);
    // 还没量到宽度时按放得下处理，和样式的默认排布（两栏）一致
    expect(fitsHoldingsTwoColumns(0, 700)).toBe(true);
  });
});

type Point = [number, number];

/** 把一条引导线读成折线：从圆环出来的径向段、沿圆环外沿的弧（按小段逼近）、送到标签的径向段。 */
function leaderPolyline(leader: string, center: [number, number]): Point[] {
  const match =
    /^M([\d.-]+) ([\d.-]+)L([\d.-]+) ([\d.-]+)A([\d.]+) [\d.]+ 0 0 ([01]) ([\d.-]+) ([\d.-]+)L([\d.-]+) ([\d.-]+)$/.exec(
      leader
    );
  if (!match) throw new Error(`无法识别的引导线：${leader}`);
  const start: Point = [Number(match[1]), Number(match[2])];
  const arcStart: Point = [Number(match[3]), Number(match[4])];
  const ring = Number(match[5]);
  const clockwise = match[6] === '1';
  const arcEnd: Point = [Number(match[7]), Number(match[8])];
  const end: Point = [Number(match[9]), Number(match[10])];
  const from = angleAt(center, arcStart[0], arcStart[1]);
  const to = angleAt(center, arcEnd[0], arcEnd[1]);
  // 图里 sweep 为 1 是顺时针，和「从 12 点起、顺时针为正」是同一个方向。
  // 弧的起点和终点是同一个点（标签就落在出发的角度上）时这条弧不用画：
  // 不能去算两个角度的差，坐标只保留两位小数，差出来的正负可能是反的，会被当成绕了将近一整圈
  const full = samePoint(arcStart, arcEnd)
    ? 0
    : clockwise
      ? (to - from + FULL_TURN) % FULL_TURN
      : -(((from - to) % FULL_TURN) + FULL_TURN) % FULL_TURN;
  const steps = Math.max(1, Math.ceil((Math.abs(full) * ring) / 2));
  const points: Point[] = [start, arcStart];
  for (let step = 1; step < steps; step += 1) {
    const angle = from + (full * step) / steps;
    points.push([center[0] + ring * Math.sin(angle), center[1] - ring * Math.cos(angle)]);
  }
  return [...points, arcEnd, end];
}

/** 两个点是不是重合在一起（路径坐标只保留两位小数，留一点误差）。 */
const samePoint = (a: Point, b: Point): boolean =>
  Math.abs(a[0] - b[0]) < 0.02 && Math.abs(a[1] - b[1]) < 0.02;

/** 点 p 是不是落在线段 ab 上（含端点；离线不到 0.05px 也算落在上面）。 */
function pointOnSegment(p: Point, a: Point, b: Point): boolean {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 1e-9) return samePoint(p, a);
  const offset = ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / length;
  if (Math.abs(offset) > 0.05) return false;
  const along = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / length;
  return along >= -0.05 && along <= length + 0.05;
}

const turn = (p: Point, q: Point, r: Point): number =>
  (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);

/** 两段线段有没有碰到一起：穿过、端点相触、叠在同一条线上，都算。 */
function segmentsTouch(a: Point, b: Point, c: Point, d: Point): boolean {
  const crosses = turn(c, d, a) * turn(c, d, b) < 0 && turn(a, b, c) * turn(a, b, d) < 0;
  return (
    crosses ||
    pointOnSegment(a, c, d) ||
    pointOnSegment(b, c, d) ||
    pointOnSegment(c, a, b) ||
    pointOnSegment(d, a, b)
  );
}

function polylinesTouch(left: Point[], right: Point[]): boolean {
  for (let i = 1; i < left.length; i += 1) {
    for (let j = 1; j < right.length; j += 1) {
      if (segmentsTouch(left[i - 1], left[i], right[j - 1], right[j])) return true;
    }
  }
  return false;
}

/**
 * 引导线的毛病的清单，没有毛病就是空数组：
 * - 任意两条（不分左右）碰到了一起，记成「名次×名次」；
 * - 右侧的线跑到了圆心左边，或者左侧的跑到了右边，记成「越线 名次」。
 *   两侧各走各的半边，才不会在 12 点或 6 点方向挤成一条
 */
function leaderProblems(layout: ReturnType<typeof layoutHoldingsRing>): string[] {
  const [cx] = layout.center;
  const lines = layout.callouts.map((callout) => leaderPolyline(callout.leader, layout.center));
  const problems: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    for (let j = i + 1; j < lines.length; j += 1) {
      if (polylinesTouch(lines[i], lines[j])) {
        problems.push(`${layout.callouts[i].key}×${layout.callouts[j].key}`);
      }
    }
    const xs = lines[i].map(([x]) => x);
    const rightSide = layout.callouts[i].anchor === 'start';
    if (rightSide ? Math.min(...xs) < cx - 0.05 : Math.max(...xs) > cx + 0.05) {
      problems.push(`越线 ${layout.callouts[i].key}`);
    }
  }
  return problems;
}

/** 固定种子的伪随机数：每次跑出来的分布都一样，失败了能照着复现。 */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('引导线不交叉', () => {
  const calloutWidths = [HOLDINGS_RING_CALLOUT_WIDTH, 580, 640, 760, 1100];

  it.each(calloutWidths)('图宽 %ipx：样稿里 16 只指数的真实权重，任意两条引导线不碰到一起', (width) => {
    SAMPLE_HOLDINGS.forEach((holdings) => {
      const layout = layoutHoldingsRing(toHoldingsSlices(holdings), width);

      expect({ code: holdings.indexCode, problems: leaderProblems(layout) }).toEqual({
        code: holdings.indexCode,
        problems: [],
      });
    });
  });

  it.each([
    ['第一名 19%、其余九只各 0.15%', [19, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15]],
    ['前三各 12%、其余七只各 0.5%', [12, 12, 12, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]],
    // 下面两组左右两侧靠近 6 点方向都挤着好几个小扇区，两侧最后一条引导线会被推到同一条底边上
    ['两侧都挤到 6 点方向的（一）', [20, 12, 8, 6, 2, 2, 2, 2, 1, 1]],
    ['两侧都挤到 6 点方向的（二）', [35, 6, 5, 4, 3.5, 3, 2.5, 2, 1.5, 1.5]],
  ])('%s：引导线不碰到一起，左右两侧各走各的半边', (_label, weights) => {
    const layout = layoutHoldingsRing(toHoldingsSlices(topHoldings(weights)), 640);

    expect(layout.callouts).toHaveLength(11);
    expect(leaderProblems(layout)).toEqual([]);
    for (const anchor of ['start', 'end'] as const) expectRowsSpread(layout, anchor);
  });

  it('随机的两百种权重分布、各种图宽下，引导线都不碰到一起，左右各走各的半边，标签也都收在图内', () => {
    const random = seededRandom(20261207);
    for (let round = 0; round < 200; round += 1) {
      // 权重越集中，指数越大：十个数各自取随机数的 shape 次方，再整体缩放到随机的「前十合计」。
      // 最小收到 0.1%：真实数据里最小的是 0.35%，再小的相邻两个扇区本来就不到 1px 宽，线挨在一起是正常的
      const shape = 0.3 + random() * 6;
      const top10Sum = 3 + random() * 93;
      const raw = Array.from({ length: 10 }, () => Math.pow(random(), shape));
      const rawTotal = raw.reduce((sum, value) => sum + value, 0);
      const weights = raw
        .map((value) => (value / rawTotal) * top10Sum)
        .sort((left, right) => right - left)
        .map((value) => Math.max(0.1, Math.round(value * 100) / 100));
      const width = 560 + Math.floor(random() * 601);
      const layout = layoutHoldingsRing(toHoldingsSlices(topHoldings(weights)), width);

      const context = { round, width, weights };
      expect({ ...context, problems: leaderProblems(layout) }).toEqual({ ...context, problems: [] });
      for (const anchor of ['start', 'end'] as const) expectRowsSpread(layout, anchor);
    }
  });
});
