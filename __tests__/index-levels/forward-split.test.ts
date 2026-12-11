import { INDEX_WATCHES } from '@/lib/index-levels/catalog';
import { buildChartGeom } from '@/lib/index-levels/chart-geometry';
import {
  applyForwardSplit,
  forwardClose,
  splitAnchorIndex,
  splitHoverText,
  splitMarkLabel,
} from '@/lib/index-levels/forward-split';

const SPLIT = { exDate: '2023-02-16', ratio: 2 };

describe('159939 前复权', () => {
  it('只有信息技术 ETF 登记这次 1:2 拆分', () => {
    const found = INDEX_WATCHES.flatMap(item =>
      item.chartEtf?.forwardSplit
        ? [[item.chartEtf.code, item.chartEtf.forwardSplit]]
        : [],
    );
    expect(found).toEqual([['159939', SPLIT]]);
  });

  it('除权日之前的收盘 ÷2，当天及之后保持当日成交价', () => {
    const rows = [
      { tradeDate: '2023-02-15', close: 1.184 },
      { tradeDate: '2023-02-16', close: 0.592 },
      { tradeDate: '2023-03-23', close: 0.62 },
    ];
    const plotted = applyForwardSplit(rows, SPLIT);
    expect(plotted.map(row => row.close)).toEqual([0.592, 0.592, 0.62]);
    expect(rows[0].close).toBe(1.184);
    expect(applyForwardSplit(rows, null)).toBe(rows);
    expect(forwardClose('2022-10-10', 0.932, SPLIT)).toBeCloseTo(0.466);
    expect(forwardClose('2023-02-16', 0.592, SPLIT)).toBe(0.592);
  });

  it('除权日不在窗口里时不给竖线留位置', () => {
    expect(splitAnchorIndex(['2023-02-15', '2023-02-16', '2023-02-17'], SPLIT)).toBe(1);
    expect(splitAnchorIndex(['2023-02-17', '2023-03-01'], SPLIT)).toBeNull();
    expect(splitAnchorIndex(['2023-01-01', '2023-02-15'], SPLIT)).toBeNull();
    expect(splitMarkLabel(SPLIT)).toBe('1:2 拆分');
    expect(splitHoverText(SPLIT)).toBe('1:2 拆分（拆前 ÷2）');
  });

  it('买点徽章仍记成交价，落点用拆后价格，不把 0.932 撑进纵轴', () => {
    const rows = applyForwardSplit(
      [
        { tradeDate: '2022-10-10', close: 0.932 },
        { tradeDate: '2023-02-16', close: 0.592 },
        { tradeDate: '2023-03-23', close: 0.62 },
      ],
      SPLIT,
    );
    const geom = buildChartGeom([...rows], '159939', [], { width: 640, height: 240 }, {
      fromZero: false,
      extras: [],
      digits: 3,
      level: null,
      showNow: false,
      salutePrice: 0.932,
      salutePlotPrice: 0.466,
      saluteDate: '2022-10-10',
      saluteSells: [{ price: 0.62, date: '2023-03-23', portion: 30 }],
    });
    expect(geom.salute?.price).toBe(0.932);
    expect(geom.salute?.y).toBeGreaterThan(geom.saluteSells[0].y);
    expect(Math.max(...geom.ticks.map(tick => tick.value))).toBeLessThan(0.9);
  });
});
