import { A500_ETF_TRADES } from '@/lib/index-levels/a500-etf-trades';
import { A500_LINK_TRADES } from '@/lib/index-levels/a500-link-trades';
import { INDEX_WATCHES } from '@/lib/index-levels/catalog';
import { buildChartGeom } from '@/lib/index-levels/chart-geometry';
import { journalTradesToMarks, resolveEtfChartMarks } from '@/lib/index-levels/etf-journal-marks';
import { snapTradeMarksToSeries } from '@/lib/index-levels/trade-marks';

describe('中证A500', () => {
  it('跟踪 000510，场内 563360，场外 022424', () => {
    const watch = INDEX_WATCHES.find(item => item.code === '000510.SH');
    expect(watch?.name).toBe('中证A500');
    expect(watch?.chartEtf).toMatchObject({ code: '563360', name: '华泰柏瑞中证A500ETF' });
    expect(watch?.chartFund).toMatchObject({
      code: '022424',
      name: '广发中证A500ETF联接A',
      href: 'https://qieman.com/longwin/funds/022424?prodCode=LONG_WIN',
    });
    expect(watch?.levels).toEqual([]);
  });

  it('已登录时 563360 只用标的对得上的流水，同一天后一笔排在后面', () => {
    const marks = journalTradesToMarks(
      [
        { id: 'a500', symbol: '563360' },
        { id: 'media', symbol: '512980' },
      ],
      [
        { strategyId: 'media', tradeDate: '2026-01-01', price: 0.8, side: 'buy', createdAt: '1' },
        { strategyId: 'a500', tradeDate: '2026-10-15', price: 1.146, side: 'buy', createdAt: '2' },
        { strategyId: 'a500', tradeDate: '2026-09-29', price: 1.1, side: 'buy', createdAt: '1' },
        { strategyId: 'a500', tradeDate: '2026-09-29', price: 1.207, side: 'buy', createdAt: '2' },
      ],
      '563360'
    );
    expect(marks).toEqual([
      { tradeDate: '2026-09-29', price: 1.1, side: 'buy' },
      { tradeDate: '2026-09-29', price: 1.207, side: 'buy' },
      { tradeDate: '2026-10-15', price: 1.146, side: 'buy' },
    ]);
    expect(resolveEtfChartMarks('563360', { status: 'live', marks }, A500_ETF_TRADES)).toEqual(marks);
    expect(resolveEtfChartMarks('563360', { status: 'signed-out' }, A500_ETF_TRADES)).toEqual(A500_ETF_TRADES);
    expect(resolveEtfChartMarks('512980', { status: 'live', marks: [] }, [{ tradeDate: '2020-12-16', price: 0.86, side: 'buy' }])).toEqual([
      { tradeDate: '2020-12-16', price: 0.86, side: 'buy' },
    ]);
  });

  it('场内两笔都是买入，未登录时用这份快照', () => {
    expect(A500_ETF_TRADES).toEqual([
      { tradeDate: '2026-09-29', price: 1.207, side: 'buy' },
      { tradeDate: '2026-10-15', price: 1.146, side: 'buy' },
    ]);
  });

  it('场外五笔都是买入，净值与发车记录一致', () => {
    expect(A500_LINK_TRADES).toEqual([
      { tradeDate: '2026-07-29', price: 1.1920, side: 'buy' },
      { tradeDate: '2026-09-28', price: 1.1380, side: 'buy' },
      { tradeDate: '2026-10-22', price: 1.0505, side: 'buy' },
      { tradeDate: '2026-11-16', price: 1.0241, side: 'buy' },
      { tradeDate: '2026-12-14', price: 1.0349, side: 'buy' },
    ]);
  });

  it('022424 买点先按完整净值序列落点：12 月 14 日可见时显示，窗口截在 12 月 11 日时消失且不吸附到 12 月 11 日', () => {
    const fullNav = [
      { tradeDate: '2026-11-16', close: 1.0241 },
      { tradeDate: '2026-12-10', close: 1.0406 },
      { tradeDate: '2026-12-11', close: 1.0319 },
      { tradeDate: '2026-12-14', close: 1.0349 },
    ];
    const placedMarks = snapTradeMarksToSeries(fullNav, A500_LINK_TRADES);
    const size = { width: 640, height: 240 };
    const options = {
      fromZero: false,
      extras: [] as number[],
      digits: 4,
      level: null,
      showNow: false,
      placedMarks,
    };

    const fullGeom = buildChartGeom(fullNav, '022424', A500_LINK_TRADES, size, options);
    expect(fullGeom.marks.map(mark => [mark.date, mark.price])).toEqual([
      ['2026-11-16', 1.0241],
      ['2026-12-14', 1.0349],
    ]);

    const truncatedGeom = buildChartGeom(
      fullNav.slice(0, 3),
      '022424',
      A500_LINK_TRADES,
      size,
      options
    );
    expect(truncatedGeom.marks.map(mark => [mark.date, mark.price])).toEqual([
      ['2026-11-16', 1.0241],
    ]);
  });
});
