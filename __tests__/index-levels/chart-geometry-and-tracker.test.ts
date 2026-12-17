import {
  buildChartGeom,
  findSeriesPeak,
  nearestIndex,
} from '@/lib/index-levels/chart-geometry';
import {
  brackets,
  defaultLevelId,
  hasPeLine,
  latestClose,
  missingLevelEssayNote,
  peChartAvailability,
  quotesForLevel,
  sliceSpan,
} from '@/lib/index-levels/tracker-logic';
import { snapTradeMarksToSeries, toTradeMarks } from '@/lib/index-levels/trade-marks';

describe('index-levels chart-geometry & trade-marks', () => {
  it('findSeriesPeak 一次扫描找出最高点及日期', () => {
    expect(findSeriesPeak([])).toBeNull();
    expect(
      findSeriesPeak([
        { tradeDate: '2025-01-01', close: 100 },
        { tradeDate: '2025-02-01', close: 145 },
        { tradeDate: '2025-03-01', close: 130 },
      ])
    ).toEqual({ peak: 145, peakDate: '2025-02-01' });
  });

  it('snapTradeMarksToSeries 休市日吸附至 4 天内最近空位且不覆盖已有成交', () => {
    const points = [
      { tradeDate: '2025-01-02', close: 1.0 },
      { tradeDate: '2025-01-06', close: 1.1 },
    ];
    const marks = toTradeMarks([
      ['2025-01-02', 1.0, 'buy'],
      ['2025-01-04', 1.05, 'sell'],
    ]);
    const placed = snapTradeMarksToSeries(points, marks);
    expect(placed.get('2025-01-02')?.side).toBe('buy');
    expect(placed.get('2025-01-06')?.side).toBe('sell');
  });

  it('buildChartGeom 生成完整坐标、刻度与 PE 曲线，nearestIndex 二分命中最近点', () => {
    const rows = [
      { tradeDate: '2024-01-02', close: 3000, peTtm: 12 },
      { tradeDate: '2025-01-02', close: 3600, peTtm: 15 },
      { tradeDate: '2026-01-02', close: 3300, peTtm: 13.5 },
    ];
    const geom = buildChartGeom(rows, '000300.SH', [], { width: 600, height: 300 }, {
      fromZero: true,
      extras: [3500],
      digits: 2,
      level: 3500,
      showNow: true,
    });
    expect(geom.xs).toHaveLength(3);
    expect(geom.peLine).toContain('M');
    expect(geom.now?.label).toBe('3,300.00');
    expect(nearestIndex(geom.xs, geom.xs[1] + 1)).toBe(1);
  });
});

describe('index-levels tracker-logic', () => {
  it('hasPeLine / defaultLevelId / brackets / quotesForLevel / sliceSpan / latestClose 正确工作', () => {
    expect(
      hasPeLine([
        { tradeDate: '2025-01-01', close: 100, peTtm: 10 },
        { tradeDate: '2025-01-02', close: 102, peTtm: 11 },
      ])
    ).toBe(true);
    expect(
      hasPeLine([{ tradeDate: '2025-01-01', close: 100, peTtm: 10 }])
    ).toBe(false);
    expect(peChartAvailability(false, [{ tradeDate: '2025-01-01', close: 100 }])).toBe(
      'none'
    );
    expect(
      peChartAvailability(true, [
        { tradeDate: '2025-01-01', close: 100 },
        { tradeDate: '2025-01-02', close: 101 },
      ])
    ).toBe('missing');
    expect(
      peChartAvailability(true, [
        { tradeDate: '2025-01-01', close: 100, peTtm: 10 },
        { tradeDate: '2025-01-02', close: 101, peTtm: 11 },
      ])
    ).toBe('line');

    const levels = [
      { name: '支撑', point: 1000, label: '1000' },
      { name: '压力', point: 1400, label: '1400' },
    ];
    expect(defaultLevelId(levels)).toBe('1400');
    expect(brackets(1200, levels)).toEqual({
      below: levels[0],
      above: levels[1],
    });

    const quotes = [
      { postId: 1, date: '2025-01-01', level: '1403 压力位', text: '注意风险' },
    ];
    expect(quotesForLevel(quotes, levels[1], levels)).toHaveLength(1);
    expect(missingLevelEssayNote(true, 0)).toBe('该点位暂无关联原文');
    expect(missingLevelEssayNote(true, 1)).toBeNull();
    expect(missingLevelEssayNote(false, 0)).toBeNull();

    const series = [
      { tradeDate: '2018-01-01', close: 900 },
      { tradeDate: '2024-06-01', close: 1200 },
      { tradeDate: '2025-06-01', close: 1300 },
    ];
    expect(sliceSpan(series, '5').map(p => p.tradeDate)).toEqual([
      '2024-06-01',
      '2025-06-01',
    ]);
    expect(latestClose('000300.SH', series)).toEqual({
      indexCode: '000300.SH',
      tradeDate: '2025-06-01',
      close: 1300,
      previousClose: 1200,
    });
  });
});
