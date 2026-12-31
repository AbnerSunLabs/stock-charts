/**
 * 组合贷双轨汇总、正向分配与正反向试算引擎（纯函数）。
 */

import type {
  BudgetAllocationResult,
  CombinedMonthlyRow,
  CompareAllocMode,
  FamilyMortgagePlanPayload,
  LoanMode,
  LoanTrackKind,
  MortgagePrepayment,
  PayoffScopeMode,
  PortfolioSimulation,
  PortfolioSnapshot,
  ReverseOrderMode,
  ReversePayoffResult,
  ReverseReduceResult,
  TrackScheduleRow,
  TrackSimulation,
} from '@/types/family-mortgage';
import { formatCny } from './format';
import {
  addMonthsYM,
  formatYMCN,
  isValidISODate,
  isValidYM,
  monthsDiff,
  round2,
  ymKey,
} from './mortgage-date';
import { getTrackSnapshotAt, simulateTrack } from './mortgage-track-engine';

export const MORTGAGE_SCHEMA_VERSION = 1;

/** 生成一套默认演示组合贷方案（不含任何真实家庭数据）。 */
export function createDefaultMortgagePlanPayload(): FamilyMortgagePlanPayload {
  return {
    schemaVersion: MORTGAGE_SCHEMA_VERSION,
    name: '默认房贷方案',
    loanMode: 'combo',
    commercialConfig: {
      principalWan: 150,
      years: 30,
      ratePct: 4.95,
      method: 'equal_payment',
      firstPaymentDate: '2021-10-15',
    },
    providentConfig: {
      principalWan: 60,
      years: 25,
      ratePct: 3.25,
      method: 'equal_payment',
      firstPaymentDate: '2021-10-20',
    },
    rateChanges: [
      {
        id: 'rc_demo_1',
        track: 'commercial',
        date: '2024-10-25',
        ratePct: 3.3,
        note: '存量房贷批量下调',
      },
      {
        id: 'rc_demo_2',
        track: 'commercial',
        date: '2025-01-01',
        ratePct: 3.15,
        note: 'LPR 重定价',
      },
      {
        id: 'rc_demo_3',
        track: 'provident',
        date: '2025-01-01',
        ratePct: 2.85,
        note: '公积金利率下调',
      },
    ],
    prepayments: [
      {
        id: 'pp_demo_1',
        track: 'commercial',
        date: '2024-06-15',
        amountWan: 15,
        strategy: 'reduce_payment',
        source: 'history',
      },
    ],
    includeHistoryPrepayments: true,
  };
}

/** 获取当前参与计算的提前还款记录（计划试算始终参与，历史记录受总开关控制）。 */
export function getActivePrepayments(
  plan: FamilyMortgagePlanPayload
): MortgagePrepayment[] {
  return plan.prepayments.filter(
    p => p.source === 'planned' || plan.includeHistoryPrepayments
  );
}

/** 构造单条模拟提前还款记录（使用特殊前缀避免与用户保存 ID 冲突）。 */
function buildExtraPrepays(
  prefix: string,
  prepayDate: string,
  commYuan: number,
  fundYuan: number,
  strategy: 'reduce_payment' | 'shorten_term'
): MortgagePrepayment[] {
  const list: MortgagePrepayment[] = [];
  if (commYuan > 0.005) {
    list.push({
      id: `__sim_${prefix}_c`,
      track: 'commercial',
      date: prepayDate,
      amountWan: commYuan / 10000,
      strategy,
      source: 'planned',
    });
  }
  if (fundYuan > 0.005) {
    list.push({
      id: `__sim_${prefix}_f`,
      track: 'provident',
      date: prepayDate,
      amountWan: fundYuan / 10000,
      strategy,
      source: 'planned',
    });
  }
  return list;
}

/** 逐轨万元向上取整且不超过当日可还余额。 */
function roundTrackAmountToTenThousand(amountYuan: number, remYuan: number): number {
  if (amountYuan <= 0.005) return 0;
  return round2(Math.min(remYuan, Math.ceil(amountYuan / 10000) * 10000));
}

/** 对整个房贷方案（单轨或组合贷）执行双轨独立推演。 */
export function runMortgagePortfolio(
  plan: FamilyMortgagePlanPayload,
  extraPrepays: readonly MortgagePrepayment[] = [],
  referenceToday?: string
): PortfolioSimulation {
  const useComm = plan.loanMode === 'combo' || plan.loanMode === 'commercial';
  const useFund = plan.loanMode === 'combo' || plan.loanMode === 'provident';
  const allPrepays = [...getActivePrepayments(plan), ...extraPrepays];

  const runOne = (track: LoanTrackKind): TrackSimulation => {
    const cfg =
      track === 'commercial' ? plan.commercialConfig : plan.providentConfig;
    return simulateTrack(
      {
        principalYuan: round2(cfg.principalWan * 10000),
        years: cfg.years,
        initialRatePct: cfg.ratePct,
        method: cfg.method,
        firstPaymentDate: cfg.firstPaymentDate,
      },
      plan.rateChanges.filter(r => r.track === track),
      allPrepays
        .filter(p => p.track === track)
        .map(p => ({
          id: p.id,
          date: p.date,
          amountYuan: round2(p.amountWan * 10000),
          strategy: p.strategy,
        })),
      referenceToday
    );
  };

  return {
    commSim: useComm ? runOne('commercial') : null,
    fundSim: useFund ? runOne('provident') : null,
  };
}

/** 计算组合推演的实际最晚还清年月（直接读取各轨真实末期/结清行年月，不因当日结清置空）。 */
export function getPortfolioActualPayoffYM(
  portfolio: PortfolioSimulation
): string | null {
  const yms = [portfolio.commSim?.payoffYM, portfolio.fundSim?.payoffYM]
    .filter((v): v is string => Boolean(v))
    .sort();
  return yms[yms.length - 1] ?? null;
}

/** 汇总双轨在指定日期的余额、当月实扣与还清年月快照。 */
export function getPortfolioSnapshot(
  portfolio: PortfolioSimulation,
  refDate: string
): PortfolioSnapshot {
  const comm = portfolio.commSim
    ? getTrackSnapshotAt(portfolio.commSim, refDate)
    : null;
  const fund = portfolio.fundSim
    ? getTrackSnapshotAt(portfolio.fundSim, refDate)
    : null;

  const payoffYMs = [
    comm && !comm.isPaidOff ? comm.payoffYM : null,
    fund && !fund.isPaidOff ? fund.payoffYM : null,
  ]
    .filter((v): v is string => Boolean(v))
    .sort();

  const anyDisbursed = Boolean(
    (comm && !comm.notDisbursed) || (fund && !fund.notDisbursed)
  );
  const isPaidOff =
    (!comm || (!comm.notDisbursed && comm.isPaidOff)) &&
    (!fund || (!fund.notDisbursed && fund.isPaidOff)) &&
    anyDisbursed;

  return {
    comm,
    fund,
    totalRemaining: round2(
      (comm?.remainingPrincipal ?? 0) + (fund?.remainingPrincipal ?? 0)
    ),
    totalMonthly: round2(
      (comm?.displayMonthly ?? 0) + (fund?.displayMonthly ?? 0)
    ),
    paidPrincipal: round2(
      (comm?.paidPrincipal ?? 0) + (fund?.paidPrincipal ?? 0)
    ),
    paidInterest: round2(
      (comm?.paidInterest ?? 0) + (fund?.paidInterest ?? 0)
    ),
    remainingInterest: round2(
      (comm?.remainingInterest ?? 0) + (fund?.remainingInterest ?? 0)
    ),
    totalInterest: round2(
      (portfolio.commSim?.totalInterest ?? 0) +
        (portfolio.fundSim?.totalInterest ?? 0)
    ),
    maxPayoffYM: payoffYMs[payoffYMs.length - 1] ?? null,
    anyDisbursed,
    isPaidOff,
  };
}

/** 读取单轨在指定自然月内的常规月供合计。 */
export function getTrackRegularPaymentInYM(
  sim: TrackSimulation | null,
  ym: string
): number {
  if (!sim || !ym) return 0;
  let sum = 0;
  for (const r of sim.rows) {
    if (r.type === 'payment' && r.ym === ym) sum = round2(sum + r.payment);
  }
  return sum;
}

/**
 * 计算提前还款生效后的统一参考自然月：
 * - 等额本息因过渡期吸收分段利息闭式公式，首期即达稳态，直接取下一次扣款月；
 * - 等额本金若提前还款落在两期扣款日之间（非扣款日、非放款日），首期含旧本金固定利息，
 *   取下一个完整常规月（futurePays[1]）作为参考月，避免过渡月利息干扰反算。
 */
export function getReferenceComparisonYM(
  portfolio: PortfolioSimulation,
  prepayDate: string,
  scopeTracks: readonly LoanTrackKind[]
): string {
  const candidates: string[] = [];
  for (const t of scopeTracks) {
    const sim = t === 'commercial' ? portfolio.commSim : portfolio.fundSim;
    if (!sim) continue;
    const snap = getTrackSnapshotAt(sim, prepayDate);
    if (snap.notDisbursed || snap.isPaidOff) continue;
    const futurePays = sim.rows.filter(
      r => r.type === 'payment' && r.date > prepayDate
    );
    if (futurePays.length === 0) continue;
    const isOnPayDate =
      prepayDate === sim.disburseDate ||
      sim.rows.some(r => r.type === 'payment' && r.date === prepayDate);
    const useSteadySecond =
      sim.method === 'equal_principal' && !isOnPayDate && futurePays.length >= 2;
    candidates.push(useSteadySecond ? futurePays[1].ym : futurePays[0].ym);
  }
  if (candidates.length === 0) return addMonthsYM(ymKey(prepayDate), 1);
  candidates.sort();
  return candidates[candidates.length - 1];
}

/** 汇总本次试算新增提前还款产生的结清应计利息。 */
export function getExtraSettleInterest(
  portfolio: PortfolioSimulation,
  extraIds: readonly string[]
): number {
  let sum = 0;
  for (const id of extraIds) {
    const c = portfolio.commSim?.prepayExecutionMap.get(id);
    if (c) sum = round2(sum + c.settleInterestYuan);
    const f = portfolio.fundSim?.prepayExecutionMap.get(id);
    if (f) sum = round2(sum + f.settleInterestYuan);
  }
  return sum;
}

interface MonthlyBucket {
  ym: string;
  payment: number;
  principal: number;
  interest: number;
  comm: TrackScheduleRow[];
  fund: TrackScheduleRow[];
  hasPrepay: boolean;
  hasRateChange: boolean;
}

/** 将单轨明细灌入按自然月聚合的桶映射。 */
function ingestTrackIntoBuckets(
  map: Map<string, MonthlyBucket>,
  sim: TrackSimulation | null,
  key: 'comm' | 'fund'
): void {
  if (!sim) return;
  for (const r of sim.rows) {
    let bucket = map.get(r.ym);
    if (!bucket) {
      bucket = {
        ym: r.ym,
        payment: 0,
        principal: 0,
        interest: 0,
        comm: [],
        fund: [],
        hasPrepay: false,
        hasRateChange: false,
      };
      map.set(r.ym, bucket);
    }
    bucket.payment = round2(bucket.payment + r.payment);
    bucket.principal = round2(bucket.principal + r.principal);
    bucket.interest = round2(bucket.interest + r.interest);
    if (r.type === 'prepayment' || r.hasPrepayEffect) bucket.hasPrepay = true;
    if (r.hasRateChange) bucket.hasRateChange = true;
    bucket[key].push(r);
  }
}

/** 合并双轨按自然月生成全量时间序列（供走势图与合并明细表使用）。 */
export function buildCombinedMonthlyRows(
  portfolio: PortfolioSimulation
): CombinedMonthlyRow[] {
  const map = new Map<string, MonthlyBucket>();
  ingestTrackIntoBuckets(map, portfolio.commSim, 'comm');
  ingestTrackIntoBuckets(map, portfolio.fundSim, 'fund');

  const sortedKeys = Array.from(map.keys()).sort();
  const commDisbYM = portfolio.commSim
    ? ymKey(portfolio.commSim.disburseDate)
    : null;
  const fundDisbYM = portfolio.fundSim
    ? ymKey(portfolio.fundSim.disburseDate)
    : null;
  const origOf = (sim: TrackSimulation | null): number =>
    sim?.rows.length
      ? round2(sim.rows[0].remainingPrincipal + sim.rows[0].principal)
      : 0;
  const commOrig = origOf(portfolio.commSim);
  const fundOrig = origOf(portfolio.fundSim);

  let lastCommRem = 0;
  let lastFundRem = 0;
  let commStarted = false;
  let fundStarted = false;

  return sortedKeys.map((ym, idx) => {
    const item = map.get(ym)!;
    if (!commStarted && commDisbYM && ym >= commDisbYM) {
      commStarted = true;
      lastCommRem = commOrig;
    }
    if (!fundStarted && fundDisbYM && ym >= fundDisbYM) {
      fundStarted = true;
      lastFundRem = fundOrig;
    }
    if (item.comm.length) {
      lastCommRem = item.comm[item.comm.length - 1].remainingPrincipal;
    }
    if (item.fund.length) {
      lastFundRem = item.fund[item.fund.length - 1].remainingPrincipal;
    }
    const regularPayment = round2(
      item.comm
        .filter(x => x.type === 'payment')
        .reduce((s, x) => s + x.payment, 0) +
        item.fund
          .filter(x => x.type === 'payment')
          .reduce((s, x) => s + x.payment, 0)
    );
    return {
      index: idx + 1,
      ym,
      payment: item.payment,
      regularPayment,
      principal: item.principal,
      interest: item.interest,
      remainingPrincipal: round2(lastCommRem + lastFundRem),
      commRem: lastCommRem,
      fundRem: lastFundRem,
      commRows: item.comm,
      fundRows: item.fund,
      hasPrepay: item.hasPrepay,
      hasRateChange: item.hasRateChange,
    };
  });
}

/** 连续自然月对比图查数条目。 */
export interface ComparisonMonthLookupEntry {
  monthIdx: number;
  ym: string;
  base: number;
  reduce: number;
  shorten: number;
  isEventMonth: boolean;
}

/** 计算单轨在某自然月月末的精确剩余本金（未放款为 0，已放款无交易月承接合同本金或上期余额）。 */
export function getTrackMonthEndRemaining(
  sim: TrackSimulation | null,
  ym: string
): number {
  if (!sim) return 0;
  const disbYM = ymKey(sim.disburseDate);
  if (ym < disbYM) return 0;
  const orig = sim.rows.length
    ? round2(sim.rows[0].remainingPrincipal + sim.rows[0].principal)
    : 0;
  let rem = orig;
  for (const r of sim.rows) {
    if (r.ym <= ym) rem = r.remainingPrincipal;
    else break;
  }
  return rem;
}

/** 计算组合在某自然月月末的精确合计剩余本金。 */
export function getPortfolioMonthEndRemaining(
  portfolio: PortfolioSimulation,
  ym: string
): number {
  return round2(
    getTrackMonthEndRemaining(portfolio.commSim, ym) +
      getTrackMonthEndRemaining(portfolio.fundSim, ym)
  );
}

/** 构建连续自然月三方案对比查数表（不遗漏空交易月，余额按各方案各轨真实放款日与期末余额取数）。 */
export function buildComparisonMonthLookup(
  prepayDate: string,
  metric: 'monthly' | 'remaining',
  basePortfolio: PortfolioSimulation,
  reducePortfolio: PortfolioSimulation,
  shortenPortfolio: PortfolioSimulation,
  baseRows: CombinedMonthlyRow[],
  reduceRows: CombinedMonthlyRow[],
  shortenRows: CombinedMonthlyRow[]
): ComparisonMonthLookupEntry[] {
  const startYM = ymKey(prepayDate);
  const toMap = (rows: CombinedMonthlyRow[]) => {
    const map = new Map<string, CombinedMonthlyRow>();
    rows.forEach(r => {
      if (r.ym >= startYM) map.set(r.ym, r);
    });
    return map;
  };
  const bMap = toMap(baseRows);
  const rMap = toMap(reduceRows);
  const sMap = toMap(shortenRows);

  const allEndYMs = [
    basePortfolio.commSim?.payoffYM,
    basePortfolio.fundSim?.payoffYM,
    reducePortfolio.commSim?.payoffYM,
    reducePortfolio.fundSim?.payoffYM,
    shortenPortfolio.commSim?.payoffYM,
    shortenPortfolio.fundSim?.payoffYM,
  ].filter((v): v is string => Boolean(v && v >= startYM));

  if (allEndYMs.length === 0) return [];
  allEndYMs.sort();
  const endYM = allEndYMs[allEndYMs.length - 1];
  const totalMonths = Math.max(0, monthsDiff(startYM, endYM));

  const out: ComparisonMonthLookupEntry[] = [];
  for (let i = 0; i <= totalMonths; i++) {
    const ym = addMonthsYM(startYM, i);
    const br = bMap.get(ym);
    const rr = rMap.get(ym);
    const sr = sMap.get(ym);

    out.push({
      monthIdx: i,
      ym,
      base:
        metric === 'monthly'
          ? (br?.regularPayment ?? 0)
          : getPortfolioMonthEndRemaining(basePortfolio, ym),
      reduce:
        metric === 'monthly'
          ? (rr?.regularPayment ?? 0)
          : getPortfolioMonthEndRemaining(reducePortfolio, ym),
      shorten:
        metric === 'monthly'
          ? (sr?.regularPayment ?? 0)
          : getPortfolioMonthEndRemaining(shortenPortfolio, ym),
      isEventMonth: Boolean(
        br?.hasPrepay ||
          br?.hasRateChange ||
          rr?.hasPrepay ||
          rr?.hasRateChange ||
          sr?.hasPrepay ||
          sr?.hasRateChange
      ),
    });
  }
  return out;
}

/** 统一范围解析（单贷模式始终优先于组合贷筛选选项）。 */
export function resolveReverseOrder(
  loanMode: LoanMode,
  orderMode: ReverseOrderMode,
  snap: PortfolioSnapshot
): LoanTrackKind[] {
  if (loanMode === 'commercial') return ['commercial'];
  if (loanMode === 'provident') return ['provident'];
  if (orderMode === 'commercial_only') return ['commercial'];
  if (orderMode === 'provident_only') return ['provident'];
  if (orderMode === 'provident_first') return ['provident', 'commercial'];
  const cr = snap.comm?.eligibleForPrepay ? snap.comm.rateOnRefDate : -1;
  const fr = snap.fund?.eligibleForPrepay ? snap.fund.rateOnRefDate : -1;
  return cr >= fr ? ['commercial', 'provident'] : ['provident', 'commercial'];
}

/** 统一解析早点还清目标轨道列表。 */
export function resolvePayoffScopeTracks(
  loanMode: LoanMode,
  targetScope: PayoffScopeMode,
  portfolio: PortfolioSimulation
): LoanTrackKind[] {
  if (loanMode === 'commercial') return ['commercial'];
  if (loanMode === 'provident') return ['provident'];
  if (targetScope === 'commercial') return ['commercial'];
  if (targetScope === 'provident') return ['provident'];
  const list: LoanTrackKind[] = [];
  if (portfolio.commSim) list.push('commercial');
  if (portfolio.fundSim) list.push('provident');
  return list;
}

/** 自定义拆分策略：逐轨封顶、按整数分顺延另一轨，并区分未放款与已结清提示。 */
function allocateCustomSplit(
  budgetYuan: number,
  customCommWan: number,
  commRem: number,
  fundRem: number,
  commNotDisb: boolean,
  fundNotDisb: boolean,
  notDisbNote: string,
  fmt: (n: number) => string
): BudgetAllocationResult {
  const desiredComm = round2(
    Math.min(budgetYuan, Math.max(0, customCommWan * 10000))
  );
  const desiredFund = round2(Math.max(0, budgetYuan - desiredComm));
  let commYuan = round2(Math.min(desiredComm, commRem));
  let fundYuan = round2(Math.min(desiredFund, fundRem));
  const notes: string[] = [];

  if (desiredComm > commRem + 0.005) {
    const addFund = round2(
      Math.min(desiredComm - commRem, Math.max(0, fundRem - fundYuan))
    );
    fundYuan = round2(fundYuan + addFund);
    if (addFund > 0.005) {
      notes.push(
        `${commNotDisb ? '商贷尚未放款' : '商贷已达可还上限'}，顺延 ${fmt(addFund)} 抵扣公积金`
      );
    }
  }
  if (desiredFund > fundRem + 0.005) {
    const addComm = round2(
      Math.min(desiredFund - fundRem, Math.max(0, commRem - commYuan))
    );
    commYuan = round2(commYuan + addComm);
    if (addComm > 0.005) {
      notes.push(
        `${fundNotDisb ? '公积金尚未放款' : '公积金已达可还上限'}，顺延 ${fmt(addComm)} 抵扣商贷`
      );
    }
  }
  const unused = round2(Math.max(0, budgetYuan - commYuan - fundYuan));
  if (unused > 0.005) {
    notes.push(
      `${commNotDisb || fundNotDisb ? '当日已放款贷款已全部结清' : '两笔贷款均已结清'}，剩余未使用本金预算 ${fmt(unused)}`
    );
  }
  if (notDisbNote && !notes.some(n => n.includes('尚未放款'))) {
    notes.push(notDisbNote);
  }
  return {
    commYuan,
    fundYuan,
    unusedBudgetYuan: unused,
    overflowNote: notes.length ? `${notes.join('；')}。` : '',
  };
}

/** 按优先级顺延策略拆分组合贷本金预算。 */
function allocatePrioritySplit(
  budgetYuan: number,
  allocMode: Exclude<CompareAllocMode, 'custom'>,
  snap: PortfolioSnapshot,
  commRem: number,
  fundRem: number,
  totalEligRem: number,
  notDisbNote: string,
  fmt: (n: number) => string
): BudgetAllocationResult {
  const commElig = Boolean(snap.comm?.eligibleForPrepay);
  const fundElig = Boolean(snap.fund?.eligibleForPrepay);
  const commRate = commElig ? (snap.comm?.rateOnRefDate ?? -1) : -1;
  const fundRate = fundElig ? (snap.fund?.rateOnRefDate ?? -1) : -1;

  let first: LoanTrackKind = 'commercial';
  if (!commElig) first = 'provident';
  else if (!fundElig) first = 'commercial';
  else if (allocMode === 'provident_first') first = 'provident';
  else first = commRate >= fundRate ? 'commercial' : 'provident';

  const firstRem = first === 'commercial' ? commRem : fundRem;
  const secondRem = first === 'commercial' ? fundRem : commRem;
  const firstLabel = first === 'commercial' ? '商贷' : '公积金';
  const secondLabel = first === 'commercial' ? '公积金' : '商贷';

  const firstAmt = round2(Math.min(budgetYuan, firstRem));
  let secondAmt = 0;
  let overflowNote = notDisbNote ? `${notDisbNote}。` : '';

  if (budgetYuan > firstRem + 0.005) {
    const remainBudget = round2(budgetYuan - firstRem);
    secondAmt = round2(Math.min(remainBudget, secondRem));
    const unused = round2(Math.max(0, remainBudget - secondAmt));
    overflowNote =
      secondAmt > 0.005
        ? `此笔将结清${firstLabel}（本金 ${fmt(firstRem)}），余款顺延 ${fmt(secondAmt)} 抵扣${secondLabel}${unused > 0.005 ? `，仍余未使用本金预算 ${fmt(unused)}` : ''}。`
        : `此笔将一次性结清当日可还剩余本金（${fmt(totalEligRem)}），未使用本金预算 ${fmt(unused)}${notDisbNote ? `（${notDisbNote}）` : ''}。`;
  }

  const commYuan = round2(first === 'commercial' ? firstAmt : secondAmt);
  const fundYuan = round2(first === 'provident' ? firstAmt : secondAmt);
  return {
    commYuan,
    fundYuan,
    unusedBudgetYuan: round2(Math.max(0, budgetYuan - commYuan - fundYuan)),
    overflowNote,
  };
}

/** 按选定日有效利率与分配策略拆分本金预算，严格处理溢出顺延与未放款轨道。 */
export function allocatePrepayBudget(
  loanMode: LoanMode,
  basePortfolio: PortfolioSimulation,
  prepayDate: string,
  budgetYuan: number,
  allocMode: CompareAllocMode,
  customCommWan: number,
  amountsVisible = true
): BudgetAllocationResult {
  const fmt = (n: number): string => formatCny(n, { visible: amountsVisible });
  const snap = getPortfolioSnapshot(basePortfolio, prepayDate);
  const commRem = snap.comm?.eligibleForPrepay ? snap.comm.remainingPrincipal : 0;
  const fundRem = snap.fund?.eligibleForPrepay ? snap.fund.remainingPrincipal : 0;
  const totalEligRem = round2(commRem + fundRem);

  if (totalEligRem <= 0.005) {
    const notDisbursedDates = [
      snap.comm?.notDisbursed && basePortfolio.commSim
        ? `商贷（${basePortfolio.commSim.disburseDate}）`
        : '',
      snap.fund?.notDisbursed && basePortfolio.fundSim
        ? `公积金（${basePortfolio.fundSim.disburseDate}）`
        : '',
    ].filter(Boolean);
    return {
      error: notDisbursedDates.length
        ? `所选提前还款日（${prepayDate}）早于贷款放款日：${notDisbursedDates.join('、')}，该日无可还本金。`
        : `截至 ${prepayDate}，贷款已无剩余本金可提前归还。`,
      commYuan: 0,
      fundYuan: 0,
      unusedBudgetYuan: budgetYuan,
      overflowNote: '',
    };
  }

  if (loanMode === 'commercial' || loanMode === 'provident') {
    const isComm = loanMode === 'commercial';
    const rem = isComm ? commRem : fundRem;
    const actual = round2(Math.min(budgetYuan, rem));
    const unused = round2(Math.max(0, budgetYuan - actual));
    return {
      commYuan: isComm ? actual : 0,
      fundYuan: isComm ? 0 : actual,
      unusedBudgetYuan: unused,
      overflowNote:
        unused > 0.005
          ? `预算超出当日${isComm ? '商贷' : '公积金'}剩余本金，已按结清本金计算，未使用本金预算 ${fmt(unused)}。`
          : '',
    };
  }

  const commNotDisb = Boolean(snap.comm?.notDisbursed);
  const fundNotDisb = Boolean(snap.fund?.notDisbursed);
  const notDisbNote = commNotDisb
    ? `商贷尚未在 ${prepayDate} 放款，本次仅抵扣公积金`
    : fundNotDisb
      ? `公积金尚未在 ${prepayDate} 放款，本次仅抵扣商贷`
      : '';

  if (allocMode === 'custom') {
    return allocateCustomSplit(
      budgetYuan,
      customCommWan,
      commRem,
      fundRem,
      commNotDisb,
      fundNotDisb,
      notDisbNote,
      fmt
    );
  }
  return allocatePrioritySplit(
    budgetYuan,
    allocMode,
    snap,
    commRem,
    fundRem,
    totalEligRem,
    notDisbNote,
    fmt
  );
}

/** 构造反向模式 B 的空错误返回对象。 */
function reduceErrorResult(error: string, refYM: string): ReverseReduceResult {
  return {
    error,
    refYM,
    baseTotalInRef: 0,
    commYuan: 0,
    fundYuan: 0,
    commCleared: false,
    fundCleared: false,
    totalExactYuan: 0,
    settleInterest: 0,
    actualCashOut: 0,
    exactMonthly: 0,
    exactInterestSaved: 0,
    roundedCommYuan: 0,
    roundedFundYuan: 0,
    roundedTotalYuan: 0,
    roundedSettleInterest: 0,
    roundedCashOut: 0,
    roundedMonthly: 0,
    roundedInterestSaved: 0,
    hasEqualPrincipal: false,
  };
}

/**
 * 按轨道优先级以整数分二分求解使参考月总月供减少 needReduction 的最小逐轨还本额。
 * 即使目标为 0 元也同样二分求最小值（避免区间内已有计划提前还时误建议全额结清）。
 */
function searchReduceAllocation(
  plan: FamilyMortgagePlanPayload,
  snap: PortfolioSnapshot,
  prepayDate: string,
  refYM: string,
  eligibleOrder: readonly LoanTrackKind[],
  commBaseInRef: number,
  fundBaseInRef: number,
  needReduction: number
): Record<LoanTrackKind, number> {
  const alloc: Record<LoanTrackKind, number> = { commercial: 0, provident: 0 };
  let remainingNeed = needReduction;

  const evalTrackPayment = (trackKey: LoanTrackKind, prepayYuan: number): number => {
    const extra = buildExtraPrepays(
      'probe',
      prepayDate,
      trackKey === 'commercial' ? prepayYuan : 0,
      trackKey === 'provident' ? prepayYuan : 0,
      'reduce_payment'
    );
    const sim = runMortgagePortfolio(plan, extra);
    return getTrackRegularPaymentInYM(
      trackKey === 'commercial' ? sim.commSim : sim.fundSim,
      refYM
    );
  };

  for (const t of eligibleOrder) {
    if (remainingNeed <= 0.005) break;
    const trackSnap = t === 'commercial' ? snap.comm! : snap.fund!;
    const trackBase = t === 'commercial' ? commBaseInRef : fundBaseInRef;
    if (trackBase <= 0.005) continue;

    const targetTrackPay = round2(Math.max(0, trackBase - remainingNeed));
    let lo = 0;
    let hi = Math.round(trackSnap.remainingPrincipal * 100);
    // 先验证最大可还本金是否能把参考月压到目标；若不能则耗尽本轨并继续下一轨
    if (evalTrackPayment(t, hi / 100) > targetTrackPay + 0.0001) {
      alloc[t] = trackSnap.remainingPrincipal;
      const achieved = round2(
        Math.max(0, trackBase - evalTrackPayment(t, alloc[t]))
      );
      remainingNeed = round2(Math.max(0, remainingNeed - achieved));
      continue;
    }

    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (evalTrackPayment(t, mid / 100) <= targetTrackPay + 0.0001) hi = mid;
      else lo = mid + 1;
    }
    alloc[t] = round2(lo / 100);
    const achieved = round2(
      Math.max(0, trackBase - evalTrackPayment(t, alloc[t]))
    );
    remainingNeed = round2(Math.max(0, remainingNeed - achieved));
  }
  return alloc;
}

/** 反向试算 B：整数分二分求解使参考月月供降至 targetMonthlyYuan 的最小还本额，并执行回代断言。 */
export function solveReverseReduceMonthly(
  plan: FamilyMortgagePlanPayload,
  basePortfolio: PortfolioSimulation,
  prepayDate: string,
  targetMonthlyYuan: number,
  orderMode: ReverseOrderMode,
  amountsVisible = true
): ReverseReduceResult {
  const fmt = (n: number): string => formatCny(n, { visible: amountsVisible });
  const snap = getPortfolioSnapshot(basePortfolio, prepayDate);
  const allScope: LoanTrackKind[] = [
    ...(basePortfolio.commSim ? (['commercial'] as const) : []),
    ...(basePortfolio.fundSim ? (['provident'] as const) : []),
  ];

  const refYM = getReferenceComparisonYM(basePortfolio, prepayDate, allScope);
  const commBaseInRef = getTrackRegularPaymentInYM(basePortfolio.commSim, refYM);
  const fundBaseInRef = getTrackRegularPaymentInYM(basePortfolio.fundSim, refYM);
  const baseTotalInRef = round2(commBaseInRef + fundBaseInRef);

  const orderedScope = resolveReverseOrder(plan.loanMode, orderMode, snap);
  const eligibleOrder = orderedScope.filter(t =>
    Boolean((t === 'commercial' ? snap.comm : snap.fund)?.eligibleForPrepay)
  );
  if (eligibleOrder.length === 0) {
    const hasNotDisbursed = orderedScope.some(t =>
      Boolean((t === 'commercial' ? snap.comm : snap.fund)?.notDisbursed)
    );
    return reduceErrorResult(
      hasNotDisbursed
        ? `所选还本范围内的贷款在 ${prepayDate} 尚未放款，无法在该日试算降月供。`
        : `所选还本范围内的贷款在 ${prepayDate} 已结清，无可还本金。`,
      refYM
    );
  }

  if (baseTotalInRef <= 0.005) {
    return reduceErrorResult(`截至 ${prepayDate}，无可供试算降月供的未结清贷款。`, refYM);
  }
  if (
    !Number.isFinite(targetMonthlyYuan) ||
    targetMonthlyYuan < 0 ||
    targetMonthlyYuan >= baseTotalInRef - 0.005
  ) {
    return reduceErrorResult(
      `目标月供需小于 ${formatYMCN(refYM)} 基准合计月供（${fmt(baseTotalInRef)}）且不小于 0 元。`,
      refYM
    );
  }

  const maxReducible = round2(
    eligibleOrder.reduce(
      (s, t) => s + (t === 'commercial' ? commBaseInRef : fundBaseInRef),
      0
    )
  );
  const needReduction = round2(baseTotalInRef - targetMonthlyYuan);
  if (maxReducible <= 0.005 || needReduction > maxReducible + 0.0001) {
    const label =
      eligibleOrder.length === 1
        ? eligibleOrder[0] === 'commercial'
          ? '商贷'
          : '公积金'
        : '所选贷款';
    return reduceErrorResult(
      `仅还${label}在 ${formatYMCN(refYM)} 最多可降低月供 ${fmt(maxReducible)}/月（当前需降 ${fmt(needReduction)}/月），请放宽降幅或切换还本顺序。`,
      refYM
    );
  }

  const alloc = searchReduceAllocation(
    plan,
    snap,
    prepayDate,
    refYM,
    eligibleOrder,
    commBaseInRef,
    fundBaseInRef,
    needReduction
  );
  const extraExact = buildExtraPrepays(
    'rev',
    prepayDate,
    alloc.commercial,
    alloc.provident,
    'reduce_payment'
  );
  const exactPort = runMortgagePortfolio(plan, extraExact);
  const exactMonthly = round2(
    getTrackRegularPaymentInYM(exactPort.commSim, refYM) +
      getTrackRegularPaymentInYM(exactPort.fundSim, refYM)
  );
  const totalExactYuan = round2(alloc.commercial + alloc.provident);
  if (
    totalExactYuan <= 0.005 ||
    exactMonthly > targetMonthlyYuan + 0.0001 ||
    exactMonthly >= baseTotalInRef - 0.0001
  ) {
    return reduceErrorResult(
      `经回代校验，${formatYMCN(refYM)} 合计月供仍为 ${fmt(exactMonthly)}，未能降至 ${fmt(targetMonthlyYuan)}。`,
      refYM
    );
  }

  const exactSnap = getPortfolioSnapshot(exactPort, prepayDate);
  const settleInterest = getExtraSettleInterest(
    exactPort,
    extraExact.map(x => x.id)
  );
  const commRem = snap.comm?.eligibleForPrepay ? snap.comm.remainingPrincipal : 0;
  const fundRem = snap.fund?.eligibleForPrepay ? snap.fund.remainingPrincipal : 0;
  const roundedCommYuan = roundTrackAmountToTenThousand(alloc.commercial, commRem);
  const roundedFundYuan = roundTrackAmountToTenThousand(alloc.provident, fundRem);
  const extraRounded = buildExtraPrepays(
    'rnd',
    prepayDate,
    roundedCommYuan,
    roundedFundYuan,
    'reduce_payment'
  );
  const roundedPort = runMortgagePortfolio(plan, extraRounded);
  const roundedSnap = getPortfolioSnapshot(roundedPort, prepayDate);
  const roundedMonthly = round2(
    getTrackRegularPaymentInYM(roundedPort.commSim, refYM) +
      getTrackRegularPaymentInYM(roundedPort.fundSim, refYM)
  );
  const roundedSettleInterest = getExtraSettleInterest(
    roundedPort,
    extraRounded.map(x => x.id)
  );
  const roundedTotalYuan = round2(roundedCommYuan + roundedFundYuan);

  return {
    refYM,
    baseTotalInRef,
    commYuan: alloc.commercial,
    fundYuan: alloc.provident,
    commCleared: commRem > 0 && alloc.commercial >= commRem - 0.02,
    fundCleared: fundRem > 0 && alloc.provident >= fundRem - 0.02,
    totalExactYuan,
    settleInterest,
    actualCashOut: round2(totalExactYuan + settleInterest),
    exactMonthly,
    // 保留带符号的实际利息差额（负值表示因按日分段计息导致总利息增加）
    exactInterestSaved: round2(snap.totalInterest - exactSnap.totalInterest),
    roundedCommYuan,
    roundedFundYuan,
    roundedTotalYuan,
    roundedSettleInterest,
    roundedCashOut: round2(roundedTotalYuan + roundedSettleInterest),
    roundedMonthly,
    roundedInterestSaved: round2(snap.totalInterest - roundedSnap.totalInterest),
    hasEqualPrincipal: Boolean(
      basePortfolio.commSim?.method === 'equal_principal' ||
        basePortfolio.fundSim?.method === 'equal_principal'
    ),
  };
}

/** 构造反向模式 C 的空错误返回对象。 */
function payoffErrorResult(
  error: string,
  scopeLabel: string,
  scopeTracks: LoanTrackKind[]
): ReversePayoffResult {
  return {
    error,
    scopeLabel,
    scopeTracks,
    commYuan: 0,
    fundYuan: 0,
    totalExactYuan: 0,
    settleInterest: 0,
    actualCashOut: 0,
    interestSaved: 0,
    scopeResultPayoffYM: '',
    allResultPayoffYM: '',
    roundedCommYuan: 0,
    roundedFundYuan: 0,
    roundedTotalYuan: 0,
    roundedSettleInterest: 0,
    roundedCashOut: 0,
    roundedScopePayoffYM: '',
    roundedInterestSaved: 0,
  };
}

/** 逐轨二分求解使每条待缩短轨道在 targetYM 前结清的最小还本额。 */
function searchEarlyPayoffAllocation(
  plan: FamilyMortgagePlanPayload,
  snap: PortfolioSnapshot,
  prepayDate: string,
  targetYM: string,
  eligible: readonly LoanTrackKind[]
): Record<LoanTrackKind, number> {
  const alloc: Record<LoanTrackKind, number> = { commercial: 0, provident: 0 };
  for (const t of eligible) {
    const trackSnap = t === 'commercial' ? snap.comm! : snap.fund!;
    if (!trackSnap.payoffYM || trackSnap.payoffYM <= targetYM) continue;

    let lo = 0;
    let hi = Math.round(trackSnap.remainingPrincipal * 100);
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const sim = runMortgagePortfolio(
        plan,
        buildExtraPrepays(
          'probe',
          prepayDate,
          t === 'commercial' ? mid / 100 : 0,
          t === 'provident' ? mid / 100 : 0,
          'shorten_term'
        )
      );
      const py = (t === 'commercial' ? sim.commSim : sim.fundSim)?.payoffYM ?? null;
      if (!py || py <= targetYM) hi = mid;
      else lo = mid + 1;
    }
    alloc[t] = round2(lo / 100);
  }
  return alloc;
}

/** 计算指定轨道集合在模拟结果中的最晚还清年月。 */
function maxPayoffYMForScope(
  portfolio: PortfolioSimulation,
  scopeTracks: readonly LoanTrackKind[],
  fallbackYM: string
): string {
  const yms = scopeTracks
    .map(t => (t === 'commercial' ? portfolio.commSim?.payoffYM : portfolio.fundSim?.payoffYM))
    .filter((v): v is string => Boolean(v))
    .sort();
  return yms[yms.length - 1] ?? fallbackYM;
}

/** 反向试算 C：整数分二分求解使所选目标对象最迟于 targetYM 还清的最小还本额，并执行回代断言。 */
export function solveReverseEarlyPayoff(
  plan: FamilyMortgagePlanPayload,
  basePortfolio: PortfolioSimulation,
  prepayDate: string,
  targetYM: string,
  targetScope: PayoffScopeMode
): ReversePayoffResult {
  const scopeTracks = resolvePayoffScopeTracks(
    plan.loanMode,
    targetScope,
    basePortfolio
  );
  const scopeLabel =
    scopeTracks.length === 2
      ? '全部房贷'
      : scopeTracks[0] === 'commercial'
        ? '商业贷款'
        : '公积金贷款';

  const prepayYM = ymKey(prepayDate);
  if (!isValidYM(targetYM) || targetYM < prepayYM) {
    return payoffErrorResult(
      `目标还清年月不能早于提前还款月份（${prepayYM}）。`,
      scopeLabel,
      scopeTracks
    );
  }

  const snap = getPortfolioSnapshot(basePortfolio, prepayDate);
  // 校验全部目标轨道（含未放款轨道），避免未放款轨道被排除导致误报「原预计已还清」
  const undispursedBlocking = scopeTracks.filter(t => {
    const ts = t === 'commercial' ? snap.comm : snap.fund;
    return Boolean(ts?.notDisbursed && ts.payoffYM && ts.payoffYM > targetYM);
  });
  if (undispursedBlocking.length > 0) {
    const names = undispursedBlocking
      .map(t => {
        const sim = t === 'commercial' ? basePortfolio.commSim : basePortfolio.fundSim;
        return `${t === 'commercial' ? '商贷' : '公积金'}（放款日 ${sim?.disburseDate ?? ''}，预计 ${formatYMCN(sim?.payoffYM ?? null)} 还清）`;
      })
      .join('、');
    return payoffErrorResult(
      `${names}在 ${prepayDate} 尚未放款，无法在该日通过提前还款缩短至 ${formatYMCN(targetYM)} 还清。`,
      scopeLabel,
      scopeTracks
    );
  }

  const eligible = scopeTracks.filter(t =>
    Boolean((t === 'commercial' ? snap.comm : snap.fund)?.eligibleForPrepay)
  );
  if (eligible.length === 0) {
    const notDisb = scopeTracks.some(t =>
      Boolean((t === 'commercial' ? snap.comm : snap.fund)?.notDisbursed)
    );
    return payoffErrorResult(
      notDisb
        ? `${scopeLabel}在 ${prepayDate} 尚未放款，无法在该日进行提前还款试算。`
        : `${scopeLabel}在 ${prepayDate} 已全部还清，无需额外提前还款。`,
      scopeLabel,
      scopeTracks
    );
  }

  const scopeOrigYMs = scopeTracks
    .map(t => {
      const ts = t === 'commercial' ? snap.comm : snap.fund;
      return ts && !ts.isPaidOff ? ts.payoffYM : null;
    })
    .filter((v): v is string => Boolean(v))
    .sort();
  const scopeOrigMaxYM = scopeOrigYMs[scopeOrigYMs.length - 1];
  if (!scopeOrigMaxYM || scopeOrigMaxYM <= targetYM) {
    return payoffErrorResult(
      `${scopeLabel}原预计最迟于 ${formatYMCN(scopeOrigMaxYM ?? null)} 已还清，无需为该目标额外提前还款。`,
      scopeLabel,
      scopeTracks
    );
  }

  const alloc = searchEarlyPayoffAllocation(
    plan,
    snap,
    prepayDate,
    targetYM,
    eligible
  );
  const extraExact = buildExtraPrepays(
    'ep',
    prepayDate,
    alloc.commercial,
    alloc.provident,
    'shorten_term'
  );
  const exactPort = runMortgagePortfolio(plan, extraExact);
  const scopeResultPayoffYM = maxPayoffYMForScope(exactPort, scopeTracks, prepayYM);
  if (scopeResultPayoffYM > targetYM) {
    return payoffErrorResult(
      `经回代校验，所选目标对象在 ${prepayDate} 无法通过提前还款在 ${formatYMCN(targetYM)}（含当月）前结清。`,
      scopeLabel,
      scopeTracks
    );
  }

  const exactSnap = getPortfolioSnapshot(exactPort, prepayDate);
  const settleInterest = getExtraSettleInterest(
    exactPort,
    extraExact.map(x => x.id)
  );
  const totalExactYuan = round2(alloc.commercial + alloc.provident);
  const commRem = snap.comm?.eligibleForPrepay ? snap.comm.remainingPrincipal : 0;
  const fundRem = snap.fund?.eligibleForPrepay ? snap.fund.remainingPrincipal : 0;
  const roundedCommYuan = roundTrackAmountToTenThousand(alloc.commercial, commRem);
  const roundedFundYuan = roundTrackAmountToTenThousand(alloc.provident, fundRem);
  const extraRounded = buildExtraPrepays(
    'epr',
    prepayDate,
    roundedCommYuan,
    roundedFundYuan,
    'shorten_term'
  );
  const roundedPort = runMortgagePortfolio(plan, extraRounded);
  const roundedSnap = getPortfolioSnapshot(roundedPort, prepayDate);
  const roundedSettleInterest = getExtraSettleInterest(
    roundedPort,
    extraRounded.map(x => x.id)
  );
  const roundedTotalYuan = round2(roundedCommYuan + roundedFundYuan);

  return {
    scopeLabel,
    scopeTracks,
    commYuan: alloc.commercial,
    fundYuan: alloc.provident,
    totalExactYuan,
    settleInterest,
    actualCashOut: round2(totalExactYuan + settleInterest),
    interestSaved: round2(snap.totalInterest - exactSnap.totalInterest),
    scopeResultPayoffYM,
    allResultPayoffYM: getPortfolioActualPayoffYM(exactPort) ?? prepayYM,
    roundedCommYuan,
    roundedFundYuan,
    roundedTotalYuan,
    roundedSettleInterest,
    roundedCashOut: round2(roundedTotalYuan + roundedSettleInterest),
    roundedScopePayoffYM: maxPayoffYMForScope(roundedPort, scopeTracks, prepayYM),
    roundedInterestSaved: round2(snap.totalInterest - roundedSnap.totalInterest),
  };
}

/** 校验房贷方案全部字段合法性（读写完全对称，严格校验枚举、两轨结构与唯一 ID）。 */
export function validateMortgagePlanPayload(
  plan: FamilyMortgagePlanPayload
): string[] {
  const errors: string[] = [];
  if (
    plan.loanMode !== 'combo' &&
    plan.loanMode !== 'commercial' &&
    plan.loanMode !== 'provident'
  ) {
    errors.push('贷款类型非法');
  }

  const checkTrack = (
    label: string,
    t: FamilyMortgagePlanPayload['commercialConfig']
  ): void => {
    if (
      typeof t.principalWan !== 'number' ||
      !Number.isFinite(t.principalWan) ||
      t.principalWan <= 0 ||
      t.principalWan > 5000
    ) {
      errors.push(`${label}贷款金额须在 0–5,000 万元之间`);
    }
    if (
      typeof t.years !== 'number' ||
      !Number.isInteger(t.years) ||
      t.years < 1 ||
      t.years > 30
    ) {
      errors.push(`${label}贷款年限须为 1–30 年整数`);
    }
    if (
      typeof t.ratePct !== 'number' ||
      !Number.isFinite(t.ratePct) ||
      t.ratePct < 0.1 ||
      t.ratePct > 15
    ) {
      errors.push(`${label}初始年利率须在 0.10%–15.00% 之间`);
    }
    if (t.method !== 'equal_payment' && t.method !== 'equal_principal') {
      errors.push(`${label}还款方式非法`);
    }
    if (typeof t.firstPaymentDate !== 'string' || !isValidISODate(t.firstPaymentDate)) {
      errors.push(`请选择${label}首次扣款日`);
    }
  };

  // 两套轨道配置均须保持结构合法，确保写入库后的记录总能被本客户端严格读回
  checkTrack('商业贷款', plan.commercialConfig);
  checkTrack('公积金贷款', plan.providentConfig);

  const rcIds = new Set<string>();
  const rcTrackDates = new Set<string>();
  for (const rc of plan.rateChanges) {
    if (rc.track !== 'commercial' && rc.track !== 'provident') {
      errors.push('利率调整记录包含未知贷款类型');
      break;
    }
    if (typeof rc.id !== 'string' || !rc.id || rcIds.has(rc.id)) {
      errors.push('利率调整记录存在缺失或重复的标识');
      break;
    }
    rcIds.add(rc.id);
    if (
      typeof rc.date !== 'string' ||
      !isValidISODate(rc.date) ||
      typeof rc.ratePct !== 'number' ||
      !Number.isFinite(rc.ratePct) ||
      rc.ratePct < 0.1 ||
      rc.ratePct > 15
    ) {
      errors.push('利率调整记录包含非法日期或超出 0.10%–15.00% 范围的利率');
      break;
    }
    const key = `${rc.track}:${rc.date}`;
    if (rcTrackDates.has(key)) {
      errors.push('同一笔贷款在同一天存在重复的利率调整记录');
      break;
    }
    rcTrackDates.add(key);
  }

  const ppIds = new Set<string>();
  for (const pp of plan.prepayments) {
    if (pp.track !== 'commercial' && pp.track !== 'provident') {
      errors.push('提前还款记录包含未知贷款类型');
      break;
    }
    if (pp.strategy !== 'reduce_payment' && pp.strategy !== 'shorten_term') {
      errors.push('提前还款记录包含未知还后方式');
      break;
    }
    if (pp.source !== 'history' && pp.source !== 'planned') {
      errors.push('提前还款记录包含未知记录来源');
      break;
    }
    if (typeof pp.id !== 'string' || !pp.id || ppIds.has(pp.id) || pp.id.startsWith('__sim_')) {
      errors.push('提前还款记录存在缺失、重复或保留前缀标识');
      break;
    }
    ppIds.add(pp.id);
    if (
      typeof pp.date !== 'string' ||
      !isValidISODate(pp.date) ||
      typeof pp.amountWan !== 'number' ||
      !Number.isFinite(pp.amountWan) ||
      pp.amountWan <= 0 ||
      pp.amountWan > 5000
    ) {
      errors.push('提前还款记录包含非法日期或超出 0–5,000 万元范围的金额');
      break;
    }
  }
  return errors;
}
