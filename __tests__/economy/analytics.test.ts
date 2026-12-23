import {
  buildBondYieldSummary,
  buildFaiSummary,
  buildMoneySupplySummary,
  buildRetailSummary,
  buildSpreadSeries,
  buildSpreadSummary,
  buildTsfSummary,
  filterByDateSpan,
  formatBp,
  formatSignedNumber,
} from '@/lib/economy/analytics';
import {
  BOND_YIELD_DATA,
  ECONOMY_SOURCE_LINKS,
  FIXED_ASSET_INVEST_DATA,
  MONEY_SUPPLY_DATA,
  RETAIL_SALES_DATA,
  TSF_SECTOR_DATA,
} from '@/lib/economy/macro-dataset';

describe('economy macro dataset integrity', () => {
  it('包含完整且时间递增的 6 组官方指标序列', () => {
    expect(BOND_YIELD_DATA.length).toBeGreaterThan(2000);
    expect(TSF_SECTOR_DATA.length).toBeGreaterThanOrEqual(100);
    expect(MONEY_SUPPLY_DATA.length).toBeGreaterThanOrEqual(140);
    expect(RETAIL_SALES_DATA.length).toBeGreaterThanOrEqual(60);
    expect(FIXED_ASSET_INVEST_DATA.length).toBeGreaterThanOrEqual(60);
    expect(ECONOMY_SOURCE_LINKS.length).toBeGreaterThanOrEqual(4);

    // 校验严格时间递增
    for (let i = 1; i < BOND_YIELD_DATA.length; i += 1) {
      expect(BOND_YIELD_DATA[i].date > BOND_YIELD_DATA[i - 1].date).toBe(true);
    }
    for (let i = 1; i < TSF_SECTOR_DATA.length; i += 1) {
      expect(TSF_SECTOR_DATA[i].ym > TSF_SECTOR_DATA[i - 1].ym).toBe(true);
    }
    for (let i = 1; i < MONEY_SUPPLY_DATA.length; i += 1) {
      expect(MONEY_SUPPLY_DATA[i].ym > MONEY_SUPPLY_DATA[i - 1].ym).toBe(true);
      expect(MONEY_SUPPLY_DATA[i].scissors).toBeCloseTo(
        MONEY_SUPPLY_DATA[i].m1Yoy - MONEY_SUPPLY_DATA[i].m2Yoy,
        2
      );
    }
    for (let i = 1; i < RETAIL_SALES_DATA.length; i += 1) {
      expect(RETAIL_SALES_DATA[i].ym > RETAIL_SALES_DATA[i - 1].ym).toBe(true);
    }
    for (let i = 1; i < FIXED_ASSET_INVEST_DATA.length; i += 1) {
      expect(FIXED_ASSET_INVEST_DATA[i].ym > FIXED_ASSET_INVEST_DATA[i - 1].ym).toBe(true);
    }
  });

  it('关键官方核对节点与数据口径一致', () => {
    const dec17 = BOND_YIELD_DATA.find((r) => r.date === '2026-12-17');
    expect(dec17?.cn).toBeCloseTo(1.4908, 3);
    expect(dec17?.us).toBeCloseTo(4.99, 2);

    const tsfNov = TSF_SECTOR_DATA.find((r) => r.ym === '2026-11');
    expect(tsfNov?.household).toBeCloseTo(-1.89, 2);

    const retailNov = RETAIL_SALES_DATA.find((r) => r.ym === '2026-11');
    expect(retailNov?.yoy).toBeCloseTo(0.5, 1);

    const faiNov = FIXED_ASSET_INVEST_DATA.find((r) => r.ym === '2026-11');
    expect(faiNov?.yoy).toBeCloseTo(-8.9, 1);

    const msNov = MONEY_SUPPLY_DATA.find((r) => r.ym === '2026-11');
    expect(msNov?.m1Yoy).toBeCloseTo(4.2, 1);
    expect(msNov?.m2Yoy).toBeCloseTo(7.1, 1);
    expect(msNov?.scissors).toBeCloseTo(-2.9, 1);
  });
});

describe('economy analytics pure functions', () => {
  it('filterByDateSpan 正确截取 1 年 / 3 年 / 5 年 / 全部窗口', () => {
    const all = filterByDateSpan(TSF_SECTOR_DATA, (r) => r.ym, 'all');
    const y5 = filterByDateSpan(TSF_SECTOR_DATA, (r) => r.ym, '5y');
    const y3 = filterByDateSpan(TSF_SECTOR_DATA, (r) => r.ym, '3y');
    const y1 = filterByDateSpan(TSF_SECTOR_DATA, (r) => r.ym, '1y');

    expect(all.length).toBe(TSF_SECTOR_DATA.length);
    expect(y5.length).toBeLessThan(all.length);
    expect(y3.length).toBeLessThan(y5.length);
    expect(y1.length).toBeLessThan(y3.length);
    expect(y1[0].ym).toBe('2025-11');
    expect(filterByDateSpan([], (r: { ym: string }) => r.ym, '1y')).toEqual([]);
  });

  it('buildBondYieldSummary 与 buildSpreadSummary 准确提取最新值与极值', () => {
    const bondSummary = buildBondYieldSummary(BOND_YIELD_DATA);
    expect(bondSummary.cn.value).toBeLessThan(2);
    expect(bondSummary.us.value).toBeGreaterThan(4.5);
    expect(bondSummary.jp.value).toBeGreaterThan(2);
    expect(bondSummary.usMinusCnBp).toBeGreaterThan(300);
    expect(bondSummary.cnLow.value).toBeLessThan(1.5);

    const spreadSeries = buildSpreadSeries(BOND_YIELD_DATA, 'all');
    expect(spreadSeries.every((r) => Number.isFinite(r.spread))).toBe(true);

    const spreadSummary = buildSpreadSummary(BOND_YIELD_DATA);
    expect(spreadSummary).not.toBeNull();
    expect(spreadSummary!.peak.spread).toBeGreaterThan(3.5);
    expect(spreadSummary!.trough.spread).toBeLessThan(-2);
    expect(buildSpreadSummary([])).toBeNull();
  });

  it('buildTsfSummary / buildRetailSummary / buildFaiSummary 准确计算峰值与环比变化', () => {
    const tsf = buildTsfSummary(TSF_SECTOR_DATA);
    expect(tsf).not.toBeNull();
    expect(tsf!.corpPeak.ym).toBe('2023-04');
    expect(tsf!.govPeak.ym).toBe('2025-07');
    expect(tsf!.householdPeak.ym).toBe('2021-03');
    expect(buildTsfSummary([])).toBeNull();

    const retail = buildRetailSummary(RETAIL_SALES_DATA);
    expect(retail).not.toBeNull();
    expect(retail!.latest.ym).toBe('2026-11');
    expect(retail!.previous?.ym).toBe('2026-10');
    expect(retail!.deltaPp).toBeCloseTo(0.1, 2);

    const fai = buildFaiSummary(FIXED_ASSET_INVEST_DATA);
    expect(fai).not.toBeNull();
    expect(fai!.latest.yoy).toBeCloseTo(-8.9, 1);
    expect(fai!.previous?.yoy).toBeCloseTo(-8.1, 1);
    expect(fai!.deltaPp).toBeCloseTo(-0.8, 2);

    const money = buildMoneySupplySummary(MONEY_SUPPLY_DATA);
    expect(money).not.toBeNull();
    expect(money!.latest.ym).toBe('2026-11');
    expect(money!.latest.scissors).toBeCloseTo(-2.9, 1);
    expect(money!.scissorsDeltaPp).toBeCloseTo(-0.2, 2);
    expect(money!.peak.ym).toBe('2016-07');
    expect(money!.trough.ym).toBe('2024-09');
    expect(buildMoneySupplySummary([])).toBeNull();
  });

  it('formatSignedNumber 与 formatBp 正确处理正负号、零值与空值', () => {
    expect(formatSignedNumber(0.5, 1, '%')).toBe('+0.5%');
    expect(formatSignedNumber(-8.9, 1, '%')).toBe('-8.9%');
    expect(formatSignedNumber(-0.001, 2, '%')).toBe('0.00%');
    expect(formatSignedNumber(null, 2, '%')).toBe('—');
    expect(formatBp(3.512)).toBe('+351 BP');
    expect(formatBp(-1.2)).toBe('-120 BP');
    expect(formatBp(0)).toBe('0 BP');
    expect(formatBp(undefined)).toBe('—');
  });
});
