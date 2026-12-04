import {
  fitsHoldingsColumns,
  HOLDINGS_CARD_WIDTH,
  HOLDINGS_COLUMN_GAP,
  HOLDINGS_LEGEND_CHROME,
  HOLDINGS_OTHER_COLOR,
  HOLDINGS_OTHER_KEY,
  HOLDINGS_OTHER_LEADER_COLOR,
  HOLDINGS_RING_CALLOUT_WIDTH,
  HOLDINGS_SLICE_COLORS,
  holdingsRingCalloutWidth,
  layoutHoldingsRing,
  toHoldingsSlices,
} from '@/lib/index-levels/holdings-ring';
import type { IndexTopHoldings } from '@/lib/market/index-top-holdings';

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

/** 从扇区路径里读出外弧的起点、终点。 */
function outerArc(path: string) {
  const match = /^M(-?[\d.]+) (-?[\d.]+)A[\d.]+ [\d.]+ 0 ([01]) 1 (-?[\d.]+) (-?[\d.]+)L/.exec(path);
  if (!match) throw new Error(`无法识别的扇区路径：${path}`);
  return {
    x0: Number(match[1]),
    y0: Number(match[2]),
    large: Number(match[3]),
    x1: Number(match[4]),
    y1: Number(match[5]),
  };
}

/** 以圆心为原点，把一点换成「从 12 点起、顺时针为正」的角度。 */
function angleAt(center: [number, number], x: number, y: number): number {
  const angle = Math.atan2(x - center[0], -(y - center[1]));
  return angle < -1e-6 ? angle + FULL_TURN : angle;
}

/** 两个角度在「转满一圈算重合」的意义上相等。 */
function expectSameAngle(actual: number, expected: number): void {
  const delta = Math.abs(((actual - expected) % FULL_TURN + FULL_TURN) % FULL_TURN);
  expect(Math.min(delta, FULL_TURN - delta)).toBeLessThan(1e-9);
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
  ])('%s指数：扇区从 12 点起首尾相接铺满一整圈，每段弧长与权重成正比', (_label, weights) => {
    const total = 100;
    const layout = layoutHoldingsRing(toHoldingsSlices(topHoldings(weights)), 640);
    const arcs = layout.segments.map((segment) => outerArc(segment.path));

    let previousEnd = 0;
    let covered = 0;
    layout.segments.forEach((segment, index) => {
      const start = angleAt(layout.center, arcs[index].x0, arcs[index].y0);
      const end = angleAt(layout.center, arcs[index].x1, arcs[index].y1);
      if (index === 0) expect(start).toBeLessThan(1e-9);
      else expectSameAngle(start, previousEnd);
      const sweep = (end - start + FULL_TURN) % FULL_TURN;
      expect(sweep).toBeCloseTo((segment.slice.weight / total) * FULL_TURN, 3);
      expect(arcs[index].large).toBe(sweep > Math.PI ? 1 : 0);
      covered += sweep;
      previousEnd = end;
    });
    expect(covered).toBeCloseTo(FULL_TURN, 2);
  });

  it('窄扇区之间的留白跟着收窄，每一段至少留得出六成的弧长', () => {
    const slices = toHoldingsSlices(topHoldings(DIFFUSE_WEIGHTS));
    const layout = layoutHoldingsRing(slices, 640);
    const midRadius = (layout.radius + Math.round(layout.radius * 0.7)) / 2;

    layout.segments.forEach((segment, index) => {
      const arc = (slices[index].weight / 100) * FULL_TURN * midRadius;
      expect(segment.gap).toBeLessThanOrEqual(2.5);
      expect(segment.gap).toBeLessThanOrEqual(arc * 0.4 + 1e-9);
    });
    // 「其他」占九成以上，用最宽的留白；中证500 自己那十段每段不到 11px
    expect(layout.segments[10].gap).toBe(2.5);
    expect(Math.max(...layout.segments.slice(0, 10).map((segment) => segment.gap))).toBe(1.2);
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
      // 扇区之间有描边，直径加上描边也要收在图内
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
});
