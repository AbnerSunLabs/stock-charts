import { TSF_SECTOR_DATA } from '@/lib/economy/macro-dataset';
import {
  buildDevInvestSummary,
  buildDsrSummary,
  buildLeverageSummary,
  buildSameMonthLoanSummary,
  filterDevInvestBySpan,
  filterLeverageBySpan,
} from '@/lib/real-estate/macro-analytics';
import {
  BIS_HOUSEHOLD_LEVERAGE_DATA,
  BIS_PRIVATE_DSR_ALIGNED_DATA,
  PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA,
  REAL_ESTATE_DEV_INVEST_DATA,
} from '@/lib/real-estate/macro-real-estate-dataset';

describe('real-estate macro dataset integrity', () => {
  it('包含完整且时间递增的 4 组官方宏观楼市序列', () => {
    // 1. 房地产开发投资累计同比：2014-02 至 2026-11（每年 2–12 月共 11 期）
    expect(REAL_ESTATE_DEV_INVEST_DATA).toHaveLength(142);
    expect(REAL_ESTATE_DEV_INVEST_DATA[0].ym).toBe('2014-02');
    expect(REAL_ESTATE_DEV_INVEST_DATA[REAL_ESTATE_DEV_INVEST_DATA.length - 1].ym).toBe('2026-11');
    for (let i = 1; i < REAL_ESTATE_DEV_INVEST_DATA.length; i += 1) {
      expect(REAL_ESTATE_DEV_INVEST_DATA[i].ym > REAL_ESTATE_DEV_INVEST_DATA[i - 1].ym).toBe(true);
    }

    // 2. BIS 居民杠杆率：2000-Q1 至 2026-Q2（106 个连续季度）
    expect(BIS_HOUSEHOLD_LEVERAGE_DATA).toHaveLength(106);
    expect(BIS_HOUSEHOLD_LEVERAGE_DATA[0].quarter).toBe('2000-Q1');
    expect(BIS_HOUSEHOLD_LEVERAGE_DATA[BIS_HOUSEHOLD_LEVERAGE_DATA.length - 1].quarter).toBe('2026-Q2');
    for (let i = 1; i < BIS_HOUSEHOLD_LEVERAGE_DATA.length; i += 1) {
      expect(BIS_HOUSEHOLD_LEVERAGE_DATA[i].quarter > BIS_HOUSEHOLD_LEVERAGE_DATA[i - 1].quarter).toBe(true);
    }

    // 3. 中美私营非金融部门 DSR 对齐序列：-24 至 +24 共 49 个季度偏移
    expect(BIS_PRIVATE_DSR_ALIGNED_DATA).toHaveLength(49);
    expect(BIS_PRIVATE_DSR_ALIGNED_DATA[0].offset).toBe(-24);
    expect(BIS_PRIVATE_DSR_ALIGNED_DATA[24].offset).toBe(0);
    expect(BIS_PRIVATE_DSR_ALIGNED_DATA[48].offset).toBe(24);
    for (let i = 1; i < BIS_PRIVATE_DSR_ALIGNED_DATA.length; i += 1) {
      expect(BIS_PRIVATE_DSR_ALIGNED_DATA[i].offset).toBe(
        BIS_PRIVATE_DSR_ALIGNED_DATA[i - 1].offset + 1
      );
    }

    // 4. 央行住户部门月度新增贷款：2015-02 至 2026-11 共 142 个连续自然月
    expect(PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA).toHaveLength(142);
    expect(PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA[0].ym).toBe('2015-02');
    expect(
      PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA[PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA.length - 1].ym
    ).toBe('2026-11');
    for (let i = 1; i < PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA.length; i += 1) {
      const prev = PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA[i - 1].ym;
      const [py, pm] = prev.split('-').map(Number);
      const expected =
        pm === 12 ? `${py + 1}-01` : `${py}-${String(pm + 1).padStart(2, '0')}`;
      expect(PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA[i].ym).toBe(expected);
    }
  });

  it('关键官方核对节点与发布数据一致', () => {
    const dev202006 = REAL_ESTATE_DEV_INVEST_DATA.find((r) => r.ym === '2020-06');
    const dev202608 = REAL_ESTATE_DEV_INVEST_DATA.find((r) => r.ym === '2026-08');
    const dev202611 = REAL_ESTATE_DEV_INVEST_DATA.find((r) => r.ym === '2026-11');
    expect(dev202006?.yoy).toBeCloseTo(1.9, 1);
    expect(dev202608?.yoy).toBeCloseTo(-19.9, 1);
    expect(dev202611?.yoy).toBeCloseTo(-22.1, 1);

    const levLatest = BIS_HOUSEHOLD_LEVERAGE_DATA[BIS_HOUSEHOLD_LEVERAGE_DATA.length - 1];
    expect(levLatest.cn).toBeCloseTo(56.2, 1);
    expect(levLatest.developed).toBeGreaterThan(60);

    const dsrOrigin = BIS_PRIVATE_DSR_ALIGNED_DATA.find((r) => r.offset === 0);
    expect(dsrOrigin?.cnQuarter).toBe('2020-Q3');
    expect(dsrOrigin?.usQuarter).toBe('2007-Q4');
    expect(dsrOrigin?.cn).toBeCloseTo(18.1, 1);
    expect(dsrOrigin?.us).toBeCloseTo(18.5, 1);

    const loan202608 = PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA.find((r) => r.ym === '2026-08');
    expect(loan202608?.incYi).toBeCloseTo(-2007.7, 1);
  });
});

describe('real-estate macro analytics pure functions', () => {
  it('filterDevInvestBySpan 与 buildDevInvestSummary 正确计算严格自然月窗口与极值', () => {
    const y3 = filterDevInvestBySpan(REAL_ESTATE_DEV_INVEST_DATA, '3y');
    const y5 = filterDevInvestBySpan(REAL_ESTATE_DEV_INVEST_DATA, '5y');
    expect(y3.length).toBeLessThan(y5.length);
    expect(y3[0].ym).toBe('2023-12');
    expect(filterDevInvestBySpan([], '3y')).toEqual([]);

    const summary = buildDevInvestSummary(REAL_ESTATE_DEV_INVEST_DATA);
    expect(summary).not.toBeNull();
    expect(summary!.latest.ym).toBe('2026-11');
    expect(summary!.peak.ym).toBe('2021-02');
    expect(summary!.peak.yoy).toBeCloseTo(38.3, 1);
    expect(buildDevInvestSummary([])).toBeNull();
  });

  it('filterLeverageBySpan 与 buildLeverageSummary 正确计算严格 20/40 季度窗口与历史峰值', () => {
    const y5 = filterLeverageBySpan(BIS_HOUSEHOLD_LEVERAGE_DATA, '5y');
    const y10 = filterLeverageBySpan(BIS_HOUSEHOLD_LEVERAGE_DATA, '10y');
    expect(y5).toHaveLength(20);
    expect(y10).toHaveLength(40);
    expect(y5[0].quarter).toBe('2021-Q3');

    const summary = buildLeverageSummary(BIS_HOUSEHOLD_LEVERAGE_DATA);
    expect(summary).not.toBeNull();
    expect(summary!.latestQuarter).toBe('2026-Q2');
    expect(summary!.cnPeakQuarter).toBe('2024-Q1');
    expect(summary!.cnPeakVal).toBeCloseTo(60.9, 1);
    expect(buildLeverageSummary([])).toBeNull();

    // 缺失数值保持 null，绝不伪造 0%
    const missingLev = buildLeverageSummary([
      { quarter: '2026-Q2', cn: null, euro: null, developed: null, emerging: null },
    ]);
    expect(missingLev?.cn).toBeNull();
    expect(missingLev?.euro).toBeNull();
    expect(missingLev?.cnPeakVal).toBeNull();
    expect(missingLev?.cnPeakQuarter).toBeNull();
  });

  it('buildDsrSummary 与 buildSameMonthLoanSummary 准确计算对比摘要与同月极值', () => {
    const dsr = buildDsrSummary(BIS_PRIVATE_DSR_ALIGNED_DATA);
    expect(dsr).not.toBeNull();
    expect(dsr!.latestCnQuarter).toBe('2026-Q2');
    expect(dsr!.latestCnOffset).toBe(23);
    expect(dsr!.latestCnVal).toBeCloseTo(19.0, 1);
    expect(dsr!.cnDeltaFromOriginPp).toBeCloseTo(0.9, 1);
    expect(dsr!.usPostOriginTrough).toBeCloseTo(14.3, 1);
    expect(dsr!.usAtEndVal).toBeCloseTo(14.5, 1);
    expect(buildDsrSummary([])).toBeNull();

    const aug = buildSameMonthLoanSummary(PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA, 8);
    expect(aug).not.toBeNull();
    expect(aug!.rows.every((r) => r.ym.endsWith('-08'))).toBe(true);
    expect(aug!.latest.ym).toBe('2026-08');
    expect(aug!.trough.ym).toBe('2026-08');
    expect(aug!.peak.incYi).toBeGreaterThan(8000);
    expect(buildSameMonthLoanSummary([], 8)).toBeNull();
  });

  it('跨看板蜕变核验：央行月度住户新增贷款 12 月滚动和与经济观察社融居民部门高度一致', () => {
    const byYm = new Map(PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA.map((r) => [r.ym, r.incYi]));
    const yms = PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA.map((r) => r.ym);
    const rolling12WanYi = new Map<string, number>();
    for (let i = 11; i < yms.length; i += 1) {
      let sum = 0;
      for (let j = i - 11; j <= i; j += 1) {
        sum += byYm.get(yms[j]) ?? 0;
      }
      rolling12WanYi.set(yms[i], sum / 10000);
    }
    let matched = 0;
    for (const row of TSF_SECTOR_DATA) {
      const calc = rolling12WanYi.get(row.ym);
      if (calc == null) continue;
      matched += 1;
      expect(Math.abs(calc - row.household)).toBeLessThanOrEqual(0.01);
    }
    expect(matched).toBeGreaterThanOrEqual(100);
  });
});
