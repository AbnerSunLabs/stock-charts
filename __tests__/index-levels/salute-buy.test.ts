import { INDEX_WATCHES, SALUTE_BUY_LABEL, SALUTE_SELL_LABEL } from '@/lib/index-levels/catalog';
import { buildChartGeom } from '@/lib/index-levels/chart-geometry';

describe('致敬买点', () => {
  it('四只场内基金挂在对应指数上，只有场内的三只不再配场外图', () => {
    const found = INDEX_WATCHES.flatMap(item =>
      item.chartEtf?.saluteBuy == null
        ? []
        : [[
            item.code,
            item.chartEtf.code,
            item.chartEtf.name,
            item.chartEtf.saluteBuy,
            item.chartEtf.saluteDate,
            item.chartFund == null,
          ]]
    );
    expect(found).toEqual([
      ['399989.SZ', '512170', '华宝中证医疗ETF', 0.402, '2023-08-21', false],
      ['000991.SH', '159938', '医药卫生ETF', 0.69, '2022-09-23', true],
      ['000993.SH', '159939', '广发中证全指信息技术ETF', 0.932, '2022-10-10', true],
      ['HSI.HI', '159920', '华夏恒生ETF', 0.979, '2022-03-15', true],
    ]);
    expect(SALUTE_BUY_LABEL).toBe('EB');
    expect(SALUTE_SELL_LABEL).toBe('ES');
    expect(INDEX_WATCHES.find(item => item.code === 'HSI.HI')?.chartEtf?.saluteSells).toEqual([
      { price: 1.193, date: '2023-01-16', portion: 20 },
      { price: 1.456, date: '2025-02-24', portion: 20 },
    ]);
    expect(INDEX_WATCHES.find(item => item.code === '000993.SH')?.chartEtf?.saluteSells).toEqual([
      { price: 0.62, date: '2023-03-23', portion: 30 },
      { price: 0.678, date: '2024-11-13', portion: 50 },
      { price: 0.726, date: '2025-02-21', portion: 20 },
    ]);
  });

  it('徽章落在成交日，价格低于收盘时画在折线下方', () => {
    const rows = [
      { tradeDate: '2024-01-02', close: 1.2 },
      { tradeDate: '2026-01-02', close: 0.98 },
    ];
    const size = { width: 640, height: 240 };
    const options = {
      fromZero: false,
      extras: [] as number[],
      digits: 3,
      level: null,
      showNow: false,
    };
    const geom = buildChartGeom(rows, '159920', [], size, {
      ...options,
      salutePrice: 0.979,
      saluteDate: '2024-01-02',
    });
    expect(geom.salute?.price).toBe(0.979);
    expect(geom.salute?.date).toBe('2024-01-02');
    expect(geom.salute?.x).toBe(geom.xs[0]);
    expect(geom.salute!.y).toBeGreaterThan(geom.ys[1]);
    expect(buildChartGeom(rows, '159920', [], size, {
      ...options,
      salutePrice: 0.979,
      saluteDate: '2023-01-02',
    }).salute).toBeNull();
    expect(buildChartGeom(rows, '159920', [], size, options).salute).toBeNull();
  });

  it('致敬卖出落在自己的成交日，窗口外不画', () => {
    const rows = [
      { tradeDate: '2023-01-16', close: 1.2 },
      { tradeDate: '2025-02-24', close: 1.5 },
    ];
    const geom = buildChartGeom(rows, '159920', [], { width: 640, height: 240 }, {
      fromZero: false,
      extras: [],
      digits: 3,
      level: null,
      showNow: false,
      saluteSells: [
        { price: 1.193, date: '2023-01-16' },
        { price: 1.456, date: '2022-01-01' },
      ],
    });
    expect(geom.saluteSells.map(item => [item.date, item.price, item.x])).toEqual([
      ['2023-01-16', 1.193, geom.xs[0]],
    ]);
  });
});
