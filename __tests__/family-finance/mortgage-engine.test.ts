import type { FamilyMortgagePlanPayload } from '@/types/family-mortgage';
import {
  allocatePrepayBudget,
  buildCombinedMonthlyRows,
  buildComparisonMonthLookup,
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
import {
  formatRatePct,
  msUntilNextLocalMidnight,
  round2,
} from '@/lib/family-finance/mortgage-date';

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

describe('纯期中调息的 30 天分段计息', () => {
  it('组合贷跨年调息时，公积金从扣款日倒推，商贷从上次扣款日顺算', () => {
    const config = {
      principalWan: 36,
      years: 20,
      ratePct: 3.6,
      method: 'equal_payment' as const,
      firstPaymentDate: '2026-01-04',
    };
    const plan = makePlan({
      loanMode: 'combo',
      commercialConfig: config,
      providentConfig: config,
      rateChanges: [
        { id: 'c', track: 'commercial', date: '2026-01-01', ratePct: 2.6 },
        { id: 'p', track: 'provident', date: '2026-01-01', ratePct: 2.6 },
      ],
    });
    const { commSim, fundSim } = runMortgagePortfolio(plan);
    // 旧利率每天 36 元，新利率每天 26 元。
    expect(commSim?.rows[0].interest).toBe(28 * 36 + 2 * 26);
    expect(fundSim?.rows[0].interest).toBe(27 * 36 + 3 * 26);
  });

  it('公积金跨短月多次调息，中间按实际天数计息，首段补足 30 天', () => {
    const sim = simulateTrack(
      {
        principalYuan: 360_000,
        years: 20,
        initialRatePct: 3.6,
        method: 'equal_principal',
        firstPaymentDate: '2026-03-10',
      },
      [
        { id: 'p1', track: 'provident', date: '2026-02-20', ratePct: 3.1 },
        { id: 'p2', track: 'provident', date: '2026-03-01', ratePct: 2.6 },
      ],
      []
    );
    expect(sim.rows[0].interest).toBe(12 * 36 + 9 * 31 + 9 * 26);
  });
});

describe('mortgage-engine 核心算法与 PRD §6.1 确定性账单核验', () => {
  it('用例 1：中国银行「还款当日结清利息」多事件全链路确定性核验（含当日结息、减供重算与纯期中调息）', () => {
    // 虚构 120 万 / 30 年 / 4.00% / 等额本息 / 首次扣款 2024-02-08（放款 2024-01-08）
    const sim = simulateTrack(
      {
        principalYuan: 1_200_000,
        years: 30,
        initialRatePct: 4.0,
        method: 'equal_payment',
        firstPaymentDate: '2024-02-08',
      },
      [
        // 纯期中调息：2024-03-25（3 月 8 日至 25 日共 17 天按 4.00%，剩余 13 天按 3.80%，30 天月基）
        { id: 'rc_mid', track: 'commercial', date: '2024-03-25', ratePct: 3.8 },
      ],
      [
        // 2024-02-29（距 2024-02-08 共 21 天）提前还 5 万（减少月供），当日同步结清 21 天应计利息
        { id: 'pp_mid', date: '2024-02-29', amountYuan: 50_000, strategy: 'reduce_payment' },
      ],
      '2024-05-01'
    );

    // 首期整月：120万 × 4% / 12 = 4,000.00，月供 round2 = 5,728.98
    expect(sim.rows[0]).toMatchObject({
      date: '2024-02-08',
      payment: 5728.98,
      interest: 4000,
      principal: 1728.98,
      remainingPrincipal: 1198271.02,
    });

    // 2024-02-29 提前还本 5 万 + 当日结息 21 天（1,198,271.02 × 4%/360 × 21 = 2,795.97）
    const prepayRow = sim.rows.find(r => r.type === 'prepayment')!;
    expect(prepayRow).toMatchObject({
      date: '2024-02-29',
      principal: 50000,
      interest: 2795.97,
      payment: 52795.97,
      remainingPrincipal: 1148271.02,
    });
    expect(sim.prepayExecutionMap.get('pp_mid')?.settleInterestYuan).toBe(2795.97);

    // 当月常规月供本息不含提前还款当日结清的本金与利息
    const febSnap = getTrackSnapshotAt(sim, '2024-02-29');
    expect(febSnap.displayMonthly).toBe(5728.98);
    expect(febSnap.displayMonthlyPrincipal).toBe(1728.98);
    expect(febSnap.displayMonthlyInterest).toBe(4000);

    // 2024-03-08 仅收剩余 8 天利息（1,148,271.02 × 4%/360 × 8 = 1,020.69），月供按扣后余本与剩余 359 期重算
    const marPay = sim.rows.find(r => r.type === 'payment' && r.date === '2024-03-08')!;
    expect(marPay.interest).toBe(1020.69);
    expect(marPay.payment).toBe(5489.93);
    expect(marPay.principal).toBe(4469.24);

    // 2024-04-08 纯期中调息（3 月 25 日起 3.80%）：17 天 @ 4.00% + 13 天 @ 3.80%（30 天月基）
    const aprPay = sim.rows.find(r => r.type === 'payment' && r.date === '2024-04-08')!;
    const pBeforeApr = marPay.remainingPrincipal;
    const expectedAprInt = round2(pBeforeApr * (0.04 * 17 + 0.038 * 13) / 360);
    expect(aprPay.interest).toBe(expectedAprInt);
    expect(aprPay.hasRateChange).toBe(true);

    // 末期余额严格归零
    expect(sim.rows[sim.rows.length - 1].remainingPrincipal).toBe(0);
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
        { id: 'pp1', date: '2026-04-15', amountYuan: 991_420.99, strategy: 'reduce_payment' },
        { id: 'pp2', date: '2026-04-15', amountYuan: 10_000, strategy: 'reduce_payment' },
      ],
      '2026-04-15'
    );

    const p3 = sim.rows.find(r => r.type === 'payment' && r.period === 3)!;
    expect(p3.payment).toBe(5851.11);
    expect(p3.principal).toBe(2868.24);
    expect(p3.interest).toBe(2982.87);
    expect(p3.remainingPrincipal).toBe(991420.99);

    const exec1 = sim.prepayExecutionMap.get('pp1')!;
    const exec2 = sim.prepayExecutionMap.get('pp2')!;
    expect(exec1.actualPrincipalYuan).toBe(991420.99);
    expect(exec1.settleInterestYuan).toBe(0);
    expect(exec1.isPayoff).toBe(true);
    expect(exec2.actualPrincipalYuan).toBe(0);
    expect(exec2.settleInterestYuan).toBe(0);
    expect(sim.rows[sim.rows.length - 1].remainingPrincipal).toBe(0);
  });

  it('用例 3：期中大额缩期过渡扣款（当日结息 3,000 元，首期保持原月供，次期结清尾款）', () => {
    const sim = simulateTrack(
      {
        principalYuan: 1_000_000,
        years: 20,
        initialRatePct: 3.6,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      [],
      [{ id: 's1', date: '2026-02-14', amountYuan: 990_000, strategy: 'shorten_term' }],
      '2026-02-14'
    );

    const prepayRow = sim.rows.find(r => r.type === 'prepayment')!;
    expect(prepayRow).toMatchObject({
      date: '2026-02-14',
      principal: 990000,
      interest: 3000,
      payment: 993000,
      remainingPrincipal: 10000,
    });

    const payments = sim.rows.filter(r => r.type === 'payment');
    expect(payments).toHaveLength(2);
    expect(payments[0]).toMatchObject({
      date: '2026-02-15',
      payment: 5851.11,
      interest: 1,
      principal: 5850.11,
      remainingPrincipal: 4149.89,
    });
    expect(payments[1]).toMatchObject({
      date: '2026-03-15',
      payment: 4162.34,
      principal: 4149.89,
      interest: 12.45,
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
    expect(shortenedWithCut.totalInterest).toBe(137044.67);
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

    const alloc = allocatePrepayBudget('commercial', port, '2027-05-01', 100_000, 'high_rate', 0);
    expect(alloc.error).toContain('早于贷款放款日');

    const revReduce = solveReverseReduceMonthly(plan, port, '2027-05-01', 2000, 'high_rate');
    expect(revReduce.error).toContain('尚未放款');

    const revPayoff = solveReverseEarlyPayoff(plan, port, '2027-05-01', '2035-01', 'all');
    expect(revPayoff.error).toContain('尚未放款');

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

    const alloc = allocatePrepayBudget('combo', basePort, '2028-02-10', 50_000, 'high_rate', 0);
    expect(alloc.error).toBeUndefined();
    expect(alloc.commYuan).toBe(0);
    expect(alloc.fundYuan).toBe(50000);

    const revB = solveReverseReduceMonthly(plan, basePort, '2028-02-10', 8000, 'high_rate');
    expect(revB.error).toBeUndefined();
    expect(revB.refYM).toBe('2028-03');
    expect(revB.baseTotalInRef).toBe(9920.64);
    expect(revB.commYuan).toBe(0);
    expect(revB.fundYuan).toBe(215941.27);
    expect(revB.settleInterest).toBe(910);
    expect(revB.exactMonthly).toBe(8000);

    const revC = solveReverseEarlyPayoff(plan, basePort, '2028-02-10', '2038-12', 'all');
    expect(revC.error).toBeUndefined();
    expect(revC.commYuan).toBe(317796.34);
    expect(revC.fundYuan).toBe(83333.83);
    expect(revC.settleInterest).toBe(2519.53);
    expect(revC.scopeResultPayoffYM <= '2038-12').toBe(true);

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
});

describe('mortgage-engine 首轮审查边界回归测试', () => {
  it('回归（阻断 1）：降至 0 月供时仍二分求最小值，已有后续计划还款时不虚高建议全额结清', () => {
    const plan = makePlan({
      loanMode: 'commercial',
      commercialConfig: {
        principalWan: 12,
        years: 1,
        ratePct: 3.6,
        method: 'equal_principal',
        firstPaymentDate: '2026-02-15',
      },
      prepayments: [
        {
          id: 'pp_future',
          track: 'commercial',
          date: '2026-02-10',
          amountWan: 11.9,
          strategy: 'reduce_payment',
          source: 'planned',
        },
      ],
    });
    const basePort = runMortgagePortfolio(plan, [], '2026-02-01');
    const res = solveReverseReduceMonthly(plan, basePort, '2026-02-01', 0, 'high_rate');
    expect(res.error).toBeUndefined();
    expect(res.totalExactYuan).toBe(999.97);
    expect(res.totalExactYuan).toBeLessThanOrEqual(1000);
    expect(res.exactMonthly).toBe(0);
  });

  it('回归（阻断 2）：同一期升息叠加缩期不会产生巨额尾款，扣款日调息与期中缩期相遇按新利率排期', () => {
    const sim = simulateTrack(
      {
        principalYuan: 1_000_000,
        years: 30,
        initialRatePct: 3.0,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      [{ id: 'rc_up', track: 'commercial', date: '2026-02-01', ratePct: 4.5 }],
      [{ id: 'pp_s', date: '2026-02-10', amountYuan: 10_000, strategy: 'shorten_term' }]
    );
    const payments = sim.rows.filter(r => r.type === 'payment');
    const lastPay = payments[payments.length - 1];
    expect(lastPay.payment).toBeLessThan(6000);
    expect(lastPay.remainingPrincipal).toBe(0);

    // 扣款日当天升息 + 期中缩期：新利率下同样绝不出现巨额尾款
    const simPayDayRate = simulateTrack(
      {
        principalYuan: 1_000_000,
        years: 30,
        initialRatePct: 3.0,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      [{ id: 'rc_pd', track: 'commercial', date: '2026-02-15', ratePct: 4.5 }],
      [{ id: 'pp_s2', date: '2026-02-10', amountYuan: 10_000, strategy: 'shorten_term' }]
    );
    const payDayPayments = simPayDayRate.rows.filter(r => r.type === 'payment');
    expect(payDayPayments[payDayPayments.length - 1].payment).toBeLessThan(6000);
    expect(payDayPayments[payDayPayments.length - 1].remainingPrincipal).toBe(0);
  });

  it('回归（重要 6）：同一计息期多笔混合策略按顺序生效（先减供后缩期 & 先缩期后减供）', () => {
    const baseTrack = {
      principalYuan: 120_000,
      years: 1,
      initialRatePct: 3.6,
      method: 'equal_payment' as const,
      firstPaymentDate: '2026-02-15',
    };
    const origPay = simulateTrack(baseTrack, [], []).rows[0].payment;
    // 先减供 2 万，再缩期 1 万：首期保持减供后的月供（远低于原月供 10,196.08）并缩短期限
    const reduceThenShorten = simulateTrack(baseTrack, [], [
      { id: 'p1', date: '2026-02-01', amountYuan: 20_000, strategy: 'reduce_payment' },
      { id: 'p2', date: '2026-02-10', amountYuan: 10_000, strategy: 'shorten_term' },
    ]);
    const rtsPayments = reduceThenShorten.rows.filter(r => r.type === 'payment');
    expect(rtsPayments[0].payment).toBeLessThan(origPay - 1000);
    expect(rtsPayments.length).toBeLessThan(12);
    expect(rtsPayments[rtsPayments.length - 1].remainingPrincipal).toBe(0);

    // 反顺序：先缩期 1 万，再减供 2 万：保留缩期后的较短期限并降低月供
    const shortenThenReduce = simulateTrack(baseTrack, [], [
      { id: 'p3', date: '2026-02-01', amountYuan: 10_000, strategy: 'shorten_term' },
      { id: 'p4', date: '2026-02-10', amountYuan: 20_000, strategy: 'reduce_payment' },
    ]);
    const strPayments = shortenThenReduce.rows.filter(r => r.type === 'payment');
    expect(strPayments.length).toBeLessThan(12);
    expect(strPayments[strPayments.length - 1].remainingPrincipal).toBe(0);
  });

  it('回归（重要 7）：大额期中减供当日结清应计利息后，首期正常还本且到期日维持原合同期', () => {
    const sim = simulateTrack(
      {
        principalYuan: 1_000_000,
        years: 30,
        initialRatePct: 3.6,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      [],
      [{ id: 'big_red', date: '2026-02-04', amountYuan: 990_000, strategy: 'reduce_payment' }]
    );
    const prepayRow = sim.rows.find(r => r.type === 'prepayment')!;
    expect(prepayRow.interest).toBe(2000);
    const payments = sim.rows.filter(r => r.type === 'payment');
    expect(payments[0].payment).toBe(45.46);
    expect(payments[0].interest).toBe(11);
    expect(payments[0].principal).toBe(34.46);
    expect(payments[1].payment).toBe(45.46);
    // 首期因当日已结息多抵扣了本金，实际结清不晚于原合同到期 2056-01
    expect(sim.payoffYM).toBe('2055-12');
    expect(payments[payments.length - 1].remainingPrincipal).toBe(0);
  });

  it('回归（重要 8）：31 天大月小额提前还款导致总利息增加时，保留负省息差额而不截为 0', () => {
    const plan = makePlan({
      loanMode: 'commercial',
      commercialConfig: {
        principalWan: 12,
        years: 1,
        ratePct: 3.6,
        method: 'equal_principal',
        firstPaymentDate: '2026-02-15',
      },
    });
    const basePort = runMortgagePortfolio(plan, [], '2026-02-14');
    const prepPort = runMortgagePortfolio(
      plan,
      [
        {
          id: '__sim_test',
          track: 'commercial',
          date: '2026-02-14',
          amountWan: 0.01,
          strategy: 'reduce_payment',
          source: 'planned',
        },
      ],
      '2026-02-14'
    );
    const diff = round2(
      (basePort.commSim?.totalInterest ?? 0) - (prepPort.commSim?.totalInterest ?? 0)
    );
    expect(diff).toBeLessThan(0);
    expect(diff).toBe(-10.31);
  });

  it('回归（重要 12）：「全部房贷」含未放款且晚到期的轨道时，明确报错而非误报原预计已还清', () => {
    const plan = makePlan({
      loanMode: 'combo',
      commercialConfig: {
        principalWan: 20,
        years: 1,
        ratePct: 3.5,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      providentConfig: {
        principalWan: 50,
        years: 15,
        ratePct: 3.0,
        method: 'equal_payment',
        firstPaymentDate: '2028-02-20',
      },
    });
    const basePort = runMortgagePortfolio(plan, [], '2026-02-10');
    const res = solveReverseEarlyPayoff(plan, basePort, '2026-02-10', '2027-06', 'all');
    expect(res.error).toContain('尚未放款');
  });

  it('回归（重要 15 + 极小余本 + 0.01 元降幅）：半分进位、三位利率展示、等额本金极小余本与 0.01 元降幅', () => {
    // 200 元、12.090% 整月利息理论为 2.015 元，严格四舍五入为 2.02 元
    const halfSim = simulateTrack(
      {
        principalYuan: 200,
        years: 1,
        initialRatePct: 12.09,
        method: 'equal_principal',
        firstPaymentDate: '2026-02-15',
      },
      [],
      []
    );
    expect(halfSim.rows[0].interest).toBe(2.02);

    // 三位有效利率在明细与格式化中保留 3 位小数
    const rate3Sim = simulateTrack(
      {
        principalYuan: 100_000,
        years: 1,
        initialRatePct: 3.124,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      [],
      []
    );
    expect(rate3Sim.rows[0].ratePct).toBe(3.124);
    expect(formatRatePct(3.124)).toBe('3.124%');
    expect(formatRatePct(3.15)).toBe('3.15%');

    // 等额本金极小余本 1 元 / 25 年：不生成连续零本金期次
    const tinySim = simulateTrack(
      {
        principalYuan: 1,
        years: 25,
        initialRatePct: 3.0,
        method: 'equal_principal',
        firstPaymentDate: '2026-02-15',
      },
      [],
      []
    );
    expect(tinySim.rows.every(r => r.principal >= 0.01)).toBe(true);
    expect(tinySim.rows[tinySim.rows.length - 1].remainingPrincipal).toBe(0);

    // 0.01 元降幅同样合法求解
    const plan = makePlan({
      loanMode: 'commercial',
      commercialConfig: {
        principalWan: 100,
        years: 20,
        ratePct: 3.6,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
    });
    const basePort = runMortgagePortfolio(plan, [], '2026-02-15');
    const tinyTarget = round2(basePort.commSim!.rows[1].payment - 0.01);
    const tinyRev = solveReverseReduceMonthly(plan, basePort, '2026-02-15', tinyTarget, 'high_rate');
    expect(tinyRev.error).toBeUndefined();
    expect(tinyRev.exactMonthly).toBeLessThanOrEqual(tinyTarget + 0.01);
  });

  it('校验函数拦截非法合同、非法调息、非法预还及重复 ID', () => {
    const invalid = makePlan({
      loanMode: 'combo',
      commercialConfig: {
        principalWan: -1,
        years: 31,
        ratePct: 0,
        method: 'equal_payment',
        firstPaymentDate: '',
      },
      rateChanges: [
        { id: 'dup', track: 'commercial', date: '2025-01-01', ratePct: 3.1 },
        { id: 'dup', track: 'provident', date: '2025-01-02', ratePct: 2.8 },
      ],
      prepayments: [
        {
          id: 'pp1',
          track: 'commercial',
          date: '2025-06-01',
          amountWan: 9999,
          strategy: 'reduce_payment',
          source: 'history',
        },
      ],
    });
    const errs = validateMortgagePlanPayload(invalid);
    expect(errs.length).toBeGreaterThanOrEqual(6);
  });

  it('允许单轨或双轨贷款金额为 0，拒绝负数本金', () => {
    const singleZero = makePlan({
      commercialConfig: {
        ...makePlan({}).commercialConfig,
        principalWan: 0,
      },
    });
    expect(validateMortgagePlanPayload(singleZero)).toEqual([]);

    const bothZero = makePlan({
      commercialConfig: {
        ...makePlan({}).commercialConfig,
        principalWan: 0,
      },
      providentConfig: {
        ...makePlan({}).providentConfig,
        principalWan: 0,
      },
    });
    expect(validateMortgagePlanPayload(bothZero)).toEqual([]);

    const negative = makePlan({
      commercialConfig: {
        ...makePlan({}).commercialConfig,
        principalWan: -0.01,
      },
    });
    expect(validateMortgagePlanPayload(negative).some(msg => msg.includes('贷款金额'))).toBe(
      true
    );
  });

  it('单轨或双轨本金为 0 时快照结清且不产生 NaN，未来首次扣款日也不判未放款', () => {
    const assertFiniteSnapshot = (
      snap: ReturnType<typeof getPortfolioSnapshot>
    ): void => {
      const nums = [
        snap.totalRemaining,
        snap.totalMonthly,
        snap.paidPrincipal,
        snap.paidInterest,
        snap.remainingInterest,
        snap.totalInterest,
        snap.comm?.remainingPrincipal,
        snap.comm?.displayMonthly,
        snap.fund?.remainingPrincipal,
        snap.fund?.displayMonthly,
      ];
      nums.forEach(n => {
        if (n !== undefined) expect(Number.isFinite(n)).toBe(true);
      });
    };

    const singleZeroFuture = makePlan({
      loanMode: 'commercial',
      commercialConfig: {
        principalWan: 0,
        years: 30,
        ratePct: 3.2,
        method: 'equal_payment',
        firstPaymentDate: '2028-06-15',
      },
    });
    const singlePort = runMortgagePortfolio(singleZeroFuture, [], '2026-03-01');
    expect(singlePort.commSim?.rows).toHaveLength(0);
    const singleSnap = getPortfolioSnapshot(singlePort, '2026-03-01');
    expect(singleSnap.comm?.notDisbursed).toBe(false);
    expect(singleSnap.comm?.remainingPrincipal).toBe(0);
    expect(singleSnap.comm?.displayMonthly).toBe(0);
    expect(singleSnap.comm?.displayMonthlyPrincipal).toBe(0);
    expect(singleSnap.comm?.displayMonthlyInterest).toBe(0);
    expect(singleSnap.totalMonthlyPrincipal).toBe(0);
    expect(singleSnap.totalMonthlyInterest).toBe(0);
    expect(singleSnap.comm?.isPaidOff).toBe(true);
    expect(singleSnap.isPaidOff).toBe(true);
    assertFiniteSnapshot(singleSnap);

    const comboOneZero = makePlan({
      commercialConfig: {
        ...makePlan({}).commercialConfig,
        principalWan: 0,
        firstPaymentDate: '2028-06-15',
      },
    });
    const comboPort = runMortgagePortfolio(comboOneZero, [], '2026-03-01');
    const comboSnap = getPortfolioSnapshot(comboPort, '2026-03-01');
    expect(comboSnap.comm?.notDisbursed).toBe(false);
    expect(comboSnap.comm?.remainingPrincipal).toBe(0);
    expect(comboSnap.comm?.displayMonthly).toBe(0);
    expect(comboSnap.comm?.isPaidOff).toBe(true);
    expect(comboSnap.fund?.isPaidOff).toBe(false);
    expect(comboSnap.isPaidOff).toBe(false);
    assertFiniteSnapshot(comboSnap);

    const bothZero = makePlan({
      commercialConfig: {
        ...makePlan({}).commercialConfig,
        principalWan: 0,
      },
      providentConfig: {
        ...makePlan({}).providentConfig,
        principalWan: 0,
      },
    });
    const bothPort = runMortgagePortfolio(bothZero, [], '2026-03-01');
    const bothSnap = getPortfolioSnapshot(bothPort, '2026-03-01');
    expect(bothSnap.comm?.notDisbursed).toBe(false);
    expect(bothSnap.fund?.notDisbursed).toBe(false);
    expect(bothSnap.totalRemaining).toBe(0);
    expect(bothSnap.totalMonthly).toBe(0);
    expect(bothSnap.isPaidOff).toBe(true);
    assertFiniteSnapshot(bothSnap);
  });
});

describe('mortgage-engine 第 2 轮复审边界回归测试', () => {
  it('回归（R2 阻断 2）：等额本金期中缩期遇扣款日升息，后续每期本金保持原 10,000 元不被改写', () => {
    const sim = simulateTrack(
      {
        principalYuan: 120_000,
        years: 1,
        initialRatePct: 6.0,
        method: 'equal_principal',
        firstPaymentDate: '2026-02-15',
      },
      [{ id: 'rc_up', track: 'commercial', date: '2026-02-15', ratePct: 7.0 }],
      [{ id: 'pp_s', date: '2026-02-01', amountYuan: 15_000, strategy: 'shorten_term' }]
    );
    const payments = sim.rows.filter(r => r.type === 'payment');
    expect(payments[0].principal).toBe(10000);
    expect(payments[1].principal).toBe(10000);
    expect(payments[1].payment).toBe(10554.17);
    expect(sim.totalInterest).toBe(3501.67);
    expect(payments[payments.length - 1].remainingPrincipal).toBe(0);
  });

  it('回归（R2 重要 5）：大额半分利息 6,553,601 × 6% / 12 = 32,768.005 严格进位至 32,768.01', () => {
    const sim = simulateTrack(
      {
        principalYuan: 6_553_601,
        years: 1,
        initialRatePct: 6.0,
        method: 'equal_principal',
        firstPaymentDate: '2026-02-15',
      },
      [],
      []
    );
    expect(sim.rows[0].interest).toBe(32768.01);
  });

  it('回归（R2 重要 6）：仅选在参考月已结清轨道要求少还 0.01 元，严格报错绝不报假成功', () => {
    const plan = makePlan({
      loanMode: 'combo',
      commercialConfig: {
        principalWan: 10,
        years: 1,
        ratePct: 3.6,
        method: 'equal_principal',
        firstPaymentDate: '2026-02-15',
      },
      providentConfig: {
        principalWan: 120,
        years: 10,
        ratePct: 3.0,
        method: 'equal_principal',
        firstPaymentDate: '2026-02-15',
      },
      prepayments: [
        {
          id: 'pp_clear_comm',
          track: 'commercial',
          date: '2026-02-10',
          amountWan: 10,
          strategy: 'reduce_payment',
          source: 'planned',
        },
      ],
    });
    const basePort = runMortgagePortfolio(plan, [], '2026-02-01');
    const res = solveReverseReduceMonthly(
      plan,
      basePort,
      '2026-02-01',
      12999.99,
      'commercial_only'
    );
    expect(res.error).toBeDefined();
  });

  it('回归（R2 重要 9 + 过渡月供）：等额本金缩期可当期结清后再减供不延期；减供后微额缩期保持过渡月供', () => {
    // 12万/12期/6% 等额本金，先缩期还 11.5万（首期 5,000 即清），再减供还 100 元 → 仍首期结清
    const simEp = simulateTrack(
      {
        principalYuan: 120_000,
        years: 1,
        initialRatePct: 6.0,
        method: 'equal_principal',
        firstPaymentDate: '2026-02-15',
      },
      [],
      [
        { id: 's1', date: '2026-02-01', amountYuan: 115_000, strategy: 'shorten_term' },
        { id: 'r1', date: '2026-02-05', amountYuan: 100, strategy: 'reduce_payment' },
      ]
    );
    const epPays = simEp.rows.filter(r => r.type === 'payment');
    expect(epPays).toHaveLength(1);
    expect(epPays[0].principal).toBe(4900);
    expect(epPays[0].remainingPrincipal).toBe(0);

    // 100万/20年/3.6% 等额本息，2 月 13 日减供 20万 后 2 月 14 日缩期 0.01 元，首期与次期月供严格一致
    const simMix = simulateTrack(
      {
        principalYuan: 1_000_000,
        years: 20,
        initialRatePct: 3.6,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      [],
      [
        { id: 'r20', date: '2026-02-13', amountYuan: 200_000, strategy: 'reduce_payment' },
        { id: 's001', date: '2026-02-14', amountYuan: 0.01, strategy: 'shorten_term' },
      ]
    );
    const mixPays = simMix.rows.filter(r => r.type === 'payment');
    expect(mixPays[0].payment).toBe(4680.89);
    expect(mixPays[1].payment).toBe(4680.89);
  });

  it('回归（R2 枚举校验与 3 位利率归一化）：拒绝未知枚举值，且初始与调息 4 位小数利率归一化一致', () => {
    const badEnum = makePlan({
      prepayments: [
        {
          id: 'bad1',
          track: 'unknown' as unknown as 'commercial',
          date: '2025-01-01',
          amountWan: 10,
          strategy: 'reduce_payment',
          source: 'history',
        },
      ],
    });
    expect(validateMortgagePlanPayload(badEnum).length).toBeGreaterThan(0);

    const sim1 = simulateTrack(
      {
        principalYuan: 1_000_000,
        years: 20,
        initialRatePct: 3.1244,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      [],
      []
    );
    const sim2 = simulateTrack(
      {
        principalYuan: 1_000_000,
        years: 20,
        initialRatePct: 3.124,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      [{ id: 'rc4', track: 'commercial', date: '2026-02-15', ratePct: 3.1244 }],
      []
    );
    expect(sim1.totalInterest).toBe(sim2.totalInterest);
  });

  it('回归（R2 重要 7）：对比图连续生成空月且单轨提前结清后，另一轨放款未首扣月准确显示实际余本', () => {
    const plan = makePlan({
      loanMode: 'combo',
      commercialConfig: {
        principalWan: 12,
        years: 1,
        ratePct: 3.6,
        method: 'equal_principal',
        firstPaymentDate: '2026-02-15',
      },
      providentConfig: {
        principalWan: 5,
        years: 1,
        ratePct: 3.0,
        method: 'equal_principal',
        firstPaymentDate: '2026-07-15',
      },
    });
    const basePort = runMortgagePortfolio(plan, [], '2026-02-01');
    const shortenPort = runMortgagePortfolio(
      plan,
      [
        {
          id: '__sim_s',
          track: 'commercial',
          date: '2026-02-01',
          amountWan: 10,
          strategy: 'shorten_term',
          source: 'planned',
        },
      ],
      '2026-02-01'
    );
    const lookup = buildComparisonMonthLookup(
      '2026-02-01',
      'remaining',
      basePort,
      basePort,
      shortenPort,
      buildCombinedMonthlyRows(basePort),
      buildCombinedMonthlyRows(basePort),
      buildCombinedMonthlyRows(shortenPort)
    );
    // 2026-06 公积金已放款（7 月首扣），商贷缩期后 3 月已结清，缩期方案 6 月剩余本金应为 50,000 而非 0
    const june = lookup.find(x => x.ym === '2026-06')!;
    expect(june).toBeDefined();
    expect(june.shorten).toBe(50000);
    // 中间 4 月、5 月均连续存在于查数表中
    expect(lookup.some(x => x.ym === '2026-04')).toBe(true);
    expect(lookup.some(x => x.ym === '2026-05')).toBe(true);
  });

  it('随系统日期自动推进：扣款日前、扣款日当天、扣款日后与跨月快照严格同步', () => {
    const plan = makePlan({
      loanMode: 'commercial',
      commercialConfig: {
        principalWan: 100,
        years: 20,
        ratePct: 3.6,
        method: 'equal_principal',
        firstPaymentDate: '2026-02-08',
      },
    });
    const portfolio = runMortgagePortfolio(plan, [], '2027-01-01');

    // 1. 扣款日前（2027-01-01）：未到扣款日，下次扣款 2027-01-08
    const beforePay = getPortfolioSnapshot(portfolio, '2027-01-01');
    expect(beforePay.comm?.hasPaymentToday).toBe(false);
    expect(beforePay.comm?.nextPaymentDate).toBe('2027-01-08');

    // 2. 扣款日当天（2027-01-08）：标记今日扣款，下次扣款切到 2027-02-08
    const onPay = getPortfolioSnapshot(portfolio, '2027-01-08');
    expect(onPay.comm?.hasPaymentToday).toBe(true);
    expect(onPay.comm?.nextPaymentDate).toBe('2027-02-08');
    expect(onPay.totalMonthly).toBe(beforePay.totalMonthly);

    // 3. 扣款日次日（2027-01-09）：不再提示今日扣款，下次扣款为 2027-02-08
    const afterPay = getPortfolioSnapshot(portfolio, '2027-01-09');
    expect(afterPay.comm?.hasPaymentToday).toBe(false);
    expect(afterPay.comm?.nextPaymentDate).toBe('2027-02-08');

    // 4. 跨入次月（2027-02-01）：月供自动切为 2 月等额本金月供（低于 1 月）
    const nextMonth = getPortfolioSnapshot(portfolio, '2027-02-01');
    expect(nextMonth.comm?.hasPaymentToday).toBe(false);
    expect(nextMonth.comm?.nextPaymentDate).toBe('2027-02-08');
    expect(nextMonth.totalMonthly).toBeLessThan(beforePay.totalMonthly);
    expect(beforePay.totalMonthlyPrincipal + beforePay.totalMonthlyInterest).toBe(
      beforePay.totalMonthly
    );
    expect(nextMonth.totalMonthlyPrincipal + nextMonth.totalMonthlyInterest).toBe(
      nextMonth.totalMonthly
    );

    // 5. 本地午夜倒计时辅助函数返回次日 00:00:01 毫秒差
    const ms = msUntilNextLocalMidnight(new Date(2027, 0, 1, 23, 59, 50, 0));
    expect(ms).toBe(11_000);
  });
});

describe('合并明细提前还标记', () => {
  it('非扣款日提前还款只标记发生当月，下月过渡扣款不标提前还', () => {
    // 虚构商贷：首次扣款 2024-02-08；2024-02-29 提前还 3 万并缩短期限
    const plan = makePlan({
      loanMode: 'commercial',
      commercialConfig: {
        principalWan: 120,
        years: 30,
        ratePct: 4.0,
        method: 'equal_payment',
        firstPaymentDate: '2024-02-08',
      },
      prepayments: [
        {
          id: 'pp_20240229',
          track: 'commercial',
          date: '2024-02-29',
          amountWan: 3,
          strategy: 'shorten_term',
          source: 'history',
        },
      ],
    });
    const portfolio = runMortgagePortfolio(plan, [], '2024-04-01');
    const rows = buildCombinedMonthlyRows(portfolio);
    const feb = rows.find(r => r.ym === '2024-02')!;
    const mar = rows.find(r => r.ym === '2024-03')!;
    const marPay = portfolio.commSim!.rows.find(
      r => r.type === 'payment' && r.date === '2024-03-08'
    )!;

    expect(feb.commRows.some(r => r.type === 'prepayment' && r.date === '2024-02-29')).toBe(
      true
    );
    expect(feb.hasPrepay).toBe(true);
    // 3 月扣款仅承接期中提前还款后的剩余天数计息，当月没有提前还款事件
    expect(mar.commRows.every(r => r.type !== 'prepayment')).toBe(true);
    expect(marPay.hasPrepayEffect).toBe(true);
    expect(mar.hasPrepay).toBe(false);
  });

  it('扣款日当天提前还款仍标记该自然月', () => {
    const plan = makePlan({
      loanMode: 'commercial',
      commercialConfig: {
        principalWan: 100,
        years: 20,
        ratePct: 3.6,
        method: 'equal_payment',
        firstPaymentDate: '2026-02-15',
      },
      prepayments: [
        {
          id: 'pp_on_pay',
          track: 'commercial',
          date: '2026-04-15',
          amountWan: 5,
          strategy: 'reduce_payment',
          source: 'history',
        },
      ],
    });
    const rows = buildCombinedMonthlyRows(runMortgagePortfolio(plan, [], '2026-05-01'));
    expect(rows.find(r => r.ym === '2026-04')?.hasPrepay).toBe(true);
    expect(rows.find(r => r.ym === '2026-05')?.hasPrepay).toBe(false);
  });
});
