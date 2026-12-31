import type { FamilyMortgagePlanPayload } from '@/types/family-mortgage';
import {
  allocatePrepayBudget,
  buildCombinedMonthlyRows,
  createDefaultMortgagePlanPayload,
  getPortfolioSnapshot,
  runMortgagePortfolio,
  solveReverseEarlyPayoff,
  solveReverseReduceMonthly,
  validateMortgagePlanPayload,
} from '@/lib/family-finance/mortgage-engine';
import {
  getTrackSnapshotAt,
  simulateTrack,
} from '@/lib/family-finance/mortgage-track-engine';

/** 构造用于测试的单轨或组合方案。 */
function makePlan(
  overrides: Partial<FamilyMortgagePlanPayload>
): FamilyMortgagePlanPayload {
  return {
    ...createDefaultMortgagePlanPayload(),
    rateChanges: [],
    prepayments: [],
    ...overrides,
  };
}

describe('mortgage-engine 核心算法与 PRD §6.1 确定性账单核验', () => {
  it('用例 1：万户楼台公开案例逐分对齐（正向减供、缩期与反向倒算误差 0.00 元）', () => {
    // 2026-11-01 扣款后余额 1,048,195.67 元、剩余 290 期（290/12 年，用 290 期构造等价余额）
    const baseTrack = {
      principalYuan: 1_048_195.67,
      years: 290 / 12,
      initialRatePct: 3.2,
      method: 'equal_payment' as const,
      firstPaymentDate: '2026-12-01',
    };

    const baseSim = simulateTrack(baseTrack, [], [], '2026-11-20');
    expect(baseSim.rows[0].payment).toBe(5195.02);
    expect(baseSim.payoffYM).toBe('2051-01');

    // 2026-11-20 提前还 20 万（减少月供）
    const reduce20 = simulateTrack(
      baseTrack,
      [],
      [{ id: 'p20', date: '2026-11-20', amountYuan: 200_000, strategy: 'reduce_payment' }],
      '2026-11-20'
    );
    const decPay = reduce20.rows.find(r => r.type === 'payment' && r.date === '2026-12-01')!;
    const janPay = reduce20.rows.find(r => r.type === 'payment' && r.date === '2027-01-01')!;
    expect(decPay.payment).toBe(4205.46);
    expect(decPay.interest).toBe(2599.63);
    expect(decPay.principal).toBe(1605.83);
    expect(decPay.remainingPrincipal).toBe(846589.84);
    expect(janPay.payment).toBe(4205.46);

    // 提前还 24 万 / 25 万（减少月供）
    const reduce24 = simulateTrack(
      baseTrack,
      [],
      [{ id: 'p24', date: '2026-11-20', amountYuan: 240_000, strategy: 'reduce_payment' }],
      '2026-11-20'
    );
    const reduce25 = simulateTrack(
      baseTrack,
      [],
      [{ id: 'p25', date: '2026-11-20', amountYuan: 250_000, strategy: 'reduce_payment' }],
      '2026-11-20'
    );
    expect(reduce24.rows.find(r => r.type === 'payment')?.payment).toBe(4007.54);
    expect(reduce25.rows.find(r => r.type === 'payment')?.payment).toBe(3958.07);

    // 提前还 20 万（缩短期限）→ 少还 75 期，2044-10 还清
    const shorten20 = simulateTrack(
      baseTrack,
      [],
      [{ id: 's20', date: '2026-11-20', amountYuan: 200_000, strategy: 'shorten_term' }],
      '2026-11-20'
    );
    const basePeriods = baseSim.rows.filter(r => r.type === 'payment').length;
    const shortPeriods = shorten20.rows.filter(r => r.type === 'payment').length;
    expect(basePeriods - shortPeriods).toBe(75);
    expect(shorten20.payoffYM).toBe('2044-10');

    // 反向倒算月供降至 4,500 / 4,000 / 3,500 元
    const plan = makePlan({
      loanMode: 'commercial',
      commercialConfig: {
        principalWan: 104.819567,
        years: 290 / 12,
        ratePct: 3.2,
        method: 'equal_payment',
        firstPaymentDate: '2026-12-01',
      },
    });
    const basePort = runMortgagePortfolio(plan, [], '2026-11-20');
    const r4500 = solveReverseReduceMonthly(plan, basePort, '2026-11-20', 4500, 'high_rate_first');
    const r4000 = solveReverseReduceMonthly(plan, basePort, '2026-11-20', 4000, 'high_rate_first');
    const r3500 = solveReverseReduceMonthly(plan, basePort, '2026-11-20', 3500, 'high_rate_first');
    expect(r4500.error).toBeUndefined();
    expect(r4500.totalExactYuan).toBe(140468.67);
    expect(r4000.totalExactYuan).toBe(241523.73);
    expect(r3500.totalExactYuan).toBe(342578.79);
  });

  it('用例 2：扣款日同日结清 + 同日冗余记录（先常规扣款再提前还，结清利息 0，冗余记录回显 0）', () => {
    const sim = simulateTrack(
      {
        principalYuan: 1_000_000,
        years: 20,
        initialRatePct: 3.6,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      [],
      [
        { id: 'pp1', date: '2026-04-15', amountYuan: 991_420.96, strategy: 'reduce_payment' },
        { id: 'pp2', date: '2026-04-15', amountYuan: 10_000, strategy: 'reduce_payment' },
      ],
      '2026-04-15'
    );

    const p3 = sim.rows.find(r => r.type === 'payment' && r.period === 3)!;
    expect(p3.payment).toBe(5851.12);
    expect(p3.principal).toBe(2868.25);
    expect(p3.interest).toBe(2982.87);
    expect(p3.remainingPrincipal).toBe(991420.96);

    const exec1 = sim.prepayExecutionMap.get('pp1')!;
    const exec2 = sim.prepayExecutionMap.get('pp2')!;
    expect(exec1.actualPrincipalYuan).toBe(991420.96);
    expect(exec1.settleInterestYuan).toBe(0);
    expect(exec1.isPayoff).toBe(true);
    expect(exec2.actualPrincipalYuan).toBe(0);
    expect(exec2.settleInterestYuan).toBe(0);
    expect(sim.rows[sim.rows.length - 1].remainingPrincipal).toBe(0);
  });

  it('用例 3：期中大额缩期过渡扣款（首期严格保持原月供，次期结清尾款）', () => {
    const sim = simulateTrack(
      {
        principalYuan: 1_000_000,
        years: 20,
        initialRatePct: 3.6,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      [],
      [{ id: 's1', date: '2026-02-14', amountYuan: 994_200, strategy: 'shorten_term' }],
      '2026-02-14'
    );

    const payments = sim.rows.filter(r => r.type === 'payment');
    expect(payments).toHaveLength(2);
    expect(payments[0]).toMatchObject({
      date: '2026-02-15',
      payment: 5851.12,
      interest: 3000.58,
      principal: 2850.54,
      remainingPrincipal: 2949.46,
    });
    expect(payments[1]).toMatchObject({
      date: '2026-03-15',
      payment: 2958.31,
      principal: 2949.46,
      interest: 8.85,
      remainingPrincipal: 0,
    });
  });

  it('用例 4：缩期后再调息防回弹（到期年月保持 2036-08，不拉回 2046-01）', () => {
    const baseTrack = {
      principalYuan: 1_000_000,
      years: 20,
      initialRatePct: 3.6,
      method: 'equal_payment' as const,
      firstPaymentDate: '2026-02-15',
    };
    const shortened = simulateTrack(
      baseTrack,
      [],
      [{ id: 's40', date: '2027-01-20', amountYuan: 400_000, strategy: 'shorten_term' }]
    );
    expect(shortened.payoffYM).toBe('2036-08');

    const shortenedWithCut = simulateTrack(
      baseTrack,
      [{ id: 'rc1', track: 'commercial', date: '2028-01-01', ratePct: 3.5 }],
      [{ id: 's40', date: '2027-01-20', amountYuan: 400_000, strategy: 'shorten_term' }]
    );
    expect(shortenedWithCut.payoffYM).toBe('2036-08');
    expect(shortenedWithCut.totalInterest).toBe(137192.9);
  });

  it('用例 5：未放款日边界拦截与已放款未首扣月份总览月供为 0', () => {
    const plan = makePlan({
      loanMode: 'commercial',
      commercialConfig: {
        principalWan: 50,
        years: 20,
        ratePct: 3.2,
        method: 'equal_payment',
        firstPaymentDate: '2027-07-01',
      },
    });
    const port = runMortgagePortfolio(plan, [], '2027-06-15');
    expect(port.commSim?.disburseDate).toBe('2027-06-01');

    // 放款前 2027-05-01 正反向试算全部拦截
    const alloc = allocatePrepayBudget('commercial', port, '2027-05-01', 100_000, 'high_rate_first', 0);
    expect(alloc.error).toContain('早于贷款放款日');

    const revReduce = solveReverseReduceMonthly(plan, port, '2027-05-01', 2000, 'high_rate_first');
    expect(revReduce.error).toContain('尚未放款');

    const revPayoff = solveReverseEarlyPayoff(plan, port, '2027-05-01', '2035-01', 'all');
    expect(revPayoff.error).toContain('尚未放款');

    // 已放款未首扣月份 2027-06-15：当月合计月供严格为 0，并标注下次扣款 2027-07-01
    const snap = getPortfolioSnapshot(port, '2027-06-15');
    expect(snap.totalMonthly).toBe(0);
    expect(snap.comm?.nextPaymentDate).toBe('2027-07-01');
    expect(snap.comm?.remainingPrincipal).toBe(500000);
  });

  it('用例 6：组合贷跨月 + 混合等额本金 + 未来利率反转 + 正反双模式', () => {
    const plan = makePlan({
      loanMode: 'combo',
      commercialConfig: {
        principalWan: 100,
        years: 20,
        ratePct: 3.5,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      providentConfig: {
        principalWan: 60,
        years: 15,
        ratePct: 3.0,
        method: 'equal_principal',
        firstPaymentDate: '2026-02-20',
      },
      rateChanges: [
        { id: 'rc_flip', track: 'commercial', date: '2028-01-01', ratePct: 2.4 },
      ],
    });

    const basePort = runMortgagePortfolio(plan, [], '2028-02-10');

    // 2028-02-10 公积金 3.00% > 商贷 2.40%，优先还该日利率较高的一笔 → 全部投向公积金
    const alloc = allocatePrepayBudget('combo', basePort, '2028-02-10', 50_000, 'high_rate_first', 0);
    expect(alloc.error).toBeUndefined();
    expect(alloc.commYuan).toBe(0);
    expect(alloc.fundYuan).toBe(50000);

    // 倒算降低 2028-03 参考月供至 8,000.00 元
    const revB = solveReverseReduceMonthly(plan, basePort, '2028-02-10', 8000, 'high_rate_first');
    expect(revB.error).toBeUndefined();
    expect(revB.refYM).toBe('2028-03');
    expect(revB.baseTotalInRef).toBe(9923.74);
    expect(revB.commYuan).toBe(0);
    expect(revB.fundYuan).toBe(216290.71);
    expect(revB.exactMonthly).toBe(8000);

    // 倒算全部房贷于 2038-12 前还清
    const revC = solveReverseEarlyPayoff(plan, basePort, '2028-02-10', '2038-12', 'all');
    expect(revC.error).toBeUndefined();
    expect(revC.commYuan).toBe(319106.89);
    expect(revC.fundYuan).toBe(83333.83);
    expect(revC.scopeResultPayoffYM <= '2038-12').toBe(true);
    expect(revC.roundedScopePayoffYM <= '2038-12').toBe(true);

    // 合并明细表末期余额严格归零
    const combined = buildCombinedMonthlyRows(basePort);
    expect(combined[combined.length - 1].remainingPrincipal).toBe(0);
  });

  it('用例 7：月中全额结清应计利息拆解（10 天精确 1,000.00 元）', () => {
    const sim = simulateTrack(
      {
        principalYuan: 1_000_000,
        years: 20,
        initialRatePct: 3.6,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      [],
      [{ id: 'payoff', date: '2026-01-25', amountYuan: 1_000_000, strategy: 'reduce_payment' }],
      '2026-01-25'
    );

    const exec = sim.prepayExecutionMap.get('payoff')!;
    expect(exec.actualPrincipalYuan).toBe(1_000_000);
    expect(exec.settleInterestYuan).toBe(1000);
    expect(exec.isPayoff).toBe(true);
    expect(sim.rows).toHaveLength(1);
    expect(sim.rows[0].payment).toBe(1_001_000);
    expect(getTrackSnapshotAt(sim, '2026-01-25').isPaidOff).toBe(true);
  });

  it('单贷模式优先于组合贷筛选选项，且校验函数拦截非法参数', () => {
    const plan = makePlan({
      loanMode: 'provident',
      providentConfig: {
        principalWan: 60,
        years: 20,
        ratePct: 2.85,
        method: 'equal_payment',
        firstPaymentDate: '2022-01-20',
      },
    });
    const basePort = runMortgagePortfolio(plan, [], '2026-06-01');
    // 即使传入组合贷残留的 commercial_only / commercial，单公积金模式下仍正确按公积金求解
    const revB = solveReverseReduceMonthly(plan, basePort, '2026-06-01', 2500, 'commercial_only');
    expect(revB.error).toBeUndefined();
    expect(revB.commYuan).toBe(0);
    expect(revB.fundYuan).toBeGreaterThan(0);

    const revC = solveReverseEarlyPayoff(plan, basePort, '2026-06-01', '2035-01', 'commercial');
    expect(revC.error).toBeUndefined();
    expect(revC.scopeTracks).toEqual(['provident']);
    expect(revC.fundYuan).toBeGreaterThan(0);

    // 校验函数拦截 0 本金、非法日期等
    const invalid = makePlan({
      loanMode: 'combo',
      commercialConfig: {
        principalWan: 0,
        years: 31,
        ratePct: 0,
        method: 'equal_payment',
        firstPaymentDate: '',
      },
    });
    expect(validateMortgagePlanPayload(invalid)).toHaveLength(4);
  });
});
