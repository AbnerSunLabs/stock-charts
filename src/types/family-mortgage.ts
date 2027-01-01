/**
 * 家庭财务 · 房贷计算器（组合贷增强版）领域类型定义。
 * 所有金额在计算引擎内按人民币元、两位小数定点数语义流转。
 */

export type LoanMode = 'combo' | 'commercial' | 'provident';

export type LoanTrackKind = 'commercial' | 'provident';

export type RepaymentMethod = 'equal_payment' | 'equal_principal';

export type PrepaymentStrategy = 'reduce_payment' | 'shorten_term';

export type PrepaymentSource = 'history' | 'planned';

export type CompareAllocMode = 'high_rate' | 'provident_first' | 'custom';

export type ReverseOrderMode =
  | 'high_rate'
  | 'provident_first'
  | 'commercial_only'
  | 'provident_only';

export type PayoffScopeMode = 'all' | 'commercial' | 'provident';

export type MortgageSimMode = 'compare' | 'reduce_monthly' | 'early_payoff';

export type ScheduleViewMode = 'combined' | 'commercial' | 'provident';

/** 单条贷款合同参数（放款日统一按首次扣款日减 1 个月推算）。 */
export interface MortgageTrackConfig {
  /** 贷款金额（万元） */
  principalWan: number;
  /** 贷款年限（年，1–30） */
  years: number;
  /** 初始年利率（%，如 4.95） */
  ratePct: number;
  /** 还款方式 */
  method: RepaymentMethod;
  /** 首次扣款日（YYYY-MM-DD） */
  firstPaymentDate: string;
  /**
   * 绑定同步到财务总览/资产记账的负债条目 ID
   * （string=显式绑定，null=显式解绑，undefined=老存档自动匹配）
   */
  linkedLedgerItemId?: string | null;
}

/** 手工利率调整节点（一期纯手工录入最终执行年利率）。 */
export interface MortgageRateChange {
  id: string;
  track: LoanTrackKind;
  /** 生效日期（YYYY-MM-DD） */
  date: string;
  /** 新执行年利率（%） */
  ratePct: number;
  note?: string;
}

/** 提前还款记录（区分历史记录与试算计划）。 */
export interface MortgagePrepayment {
  id: string;
  track: LoanTrackKind;
  /** 提前还款日期（YYYY-MM-DD） */
  date: string;
  /** 提前还本金额（万元） */
  amountWan: number;
  strategy: PrepaymentStrategy;
  source: PrepaymentSource;
}

/** 可持久化的房贷主方案载荷。 */
export interface FamilyMortgagePlanPayload {
  schemaVersion: number;
  name: string;
  loanMode: LoanMode;
  commercialConfig: MortgageTrackConfig;
  providentConfig: MortgageTrackConfig;
  rateChanges: MortgageRateChange[];
  prepayments: MortgagePrepayment[];
  includeHistoryPrepayments: boolean;
}

/** 数据库落库的完整房贷方案记录。 */
export interface FamilyMortgagePlan extends FamilyMortgagePlanPayload {
  id: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
}

/** 单轨逐期/提前还款事件明细行。 */
export interface TrackScheduleRow {
  type: 'payment' | 'prepayment';
  period: number;
  date: string;
  ym: string;
  ratePct: number;
  payment: number;
  principal: number;
  interest: number;
  remainingPrincipal: number;
  strategy?: PrepaymentStrategy;
  isPayoff?: boolean;
  onPayDate?: boolean;
  hasRateChange: boolean;
  /** 常规扣款是否承接了本期期中提前还款后的过渡计息；提前还款事件行本身为 true */
  hasPrepayEffect: boolean;
}

/** 单笔提前还款的实际执行回执（含超额截断与结清应计利息）。 */
export interface PrepayExecutionSummary {
  requestedYuan: number;
  actualPrincipalYuan: number;
  settleInterestYuan: number;
  isPayoff: boolean;
  skipped: boolean;
}

/** 单轨完整推演结果。 */
export interface TrackSimulation {
  disburseDate: string;
  firstPaymentDate: string;
  method: RepaymentMethod;
  initialRatePct: number;
  rateChanges: MortgageRateChange[];
  rows: TrackScheduleRow[];
  prepayExecutionMap: Map<string, PrepayExecutionSummary>;
  totalInterest: number;
  totalPaidPrincipal: number;
  payoffDate: string | null;
  payoffYM: string | null;
  effectiveEndPeriod: number;
  currentRatePct: number;
}

/** 单轨在指定日期的余额与月供快照。 */
export interface TrackSnapshot {
  notDisbursed: boolean;
  eligibleForPrepay: boolean;
  remainingPrincipal: number;
  contractPrincipal: number;
  paidPrincipal: number;
  paidInterest: number;
  remainingInterest: number;
  isPaidOff: boolean;
  /** 指定日期所属自然月的实际常规扣款之和（无扣款时严格为 0） */
  displayMonthly: number;
  /** 指定日期所属自然月常规扣款中的本金合计（不含提前还款） */
  displayMonthlyPrincipal: number;
  /** 指定日期所属自然月常规扣款中的利息合计（不含提前还款结息） */
  displayMonthlyInterest: number;
  /** 指定日期当天是否正好为常规扣款日 */
  hasPaymentToday: boolean;
  nextPaymentDate: string | null;
  nextPaymentAmount: number;
  payoffDate: string | null;
  payoffYM: string | null;
  rateOnRefDate: number;
}

/** 双轨组合推演结果。 */
export interface PortfolioSimulation {
  commSim: TrackSimulation | null;
  fundSim: TrackSimulation | null;
}

/** 双轨组合在指定日期的汇总快照。 */
export interface PortfolioSnapshot {
  comm: TrackSnapshot | null;
  fund: TrackSnapshot | null;
  totalRemaining: number;
  totalMonthly: number;
  /** 当月常规扣款中的本金合计 */
  totalMonthlyPrincipal: number;
  /** 当月常规扣款中的利息合计 */
  totalMonthlyInterest: number;
  paidPrincipal: number;
  paidInterest: number;
  remainingInterest: number;
  totalInterest: number;
  maxPayoffYM: string | null;
  anyDisbursed: boolean;
  isPaidOff: boolean;
}

/** 合并双轨按自然月汇总的行数据。 */
export interface CombinedMonthlyRow {
  index: number;
  ym: string;
  payment: number;
  regularPayment: number;
  principal: number;
  interest: number;
  remainingPrincipal: number;
  commRem: number;
  fundRem: number;
  commRows: TrackScheduleRow[];
  fundRows: TrackScheduleRow[];
  /** 该自然月是否发生过提前还款事件（不含仅受上月提前还款影响的过渡扣款） */
  hasPrepay: boolean;
  hasRateChange: boolean;
}

/** 正向试算预算分配结果。 */
export interface BudgetAllocationResult {
  error?: string;
  commYuan: number;
  fundYuan: number;
  unusedBudgetYuan: number;
  overflowNote: string;
}

/** 反向试算 B（降低月供）求解结果。 */
export interface ReverseReduceResult {
  error?: string;
  refYM: string;
  baseTotalInRef: number;
  commYuan: number;
  fundYuan: number;
  commCleared: boolean;
  fundCleared: boolean;
  totalExactYuan: number;
  settleInterest: number;
  actualCashOut: number;
  exactMonthly: number;
  exactInterestSaved: number;
  hasEqualPrincipal: boolean;
}

/** 反向试算 C（早点还清）求解结果。 */
export interface ReversePayoffResult {
  error?: string;
  scopeLabel: string;
  scopeTracks: LoanTrackKind[];
  commYuan: number;
  fundYuan: number;
  totalExactYuan: number;
  settleInterest: number;
  actualCashOut: number;
  interestSaved: number;
  scopeResultPayoffYM: string;
  allResultPayoffYM: string;
}

/** 已确认生成的提前还款测算快照（用于同步叠加到逐期还款明细预览，不修改左侧正式记录）。 */
export interface AppliedMortgageSimulation {
  sourceTab: 'compare' | 'reduce' | 'payoff';
  date: string;
  strategy: PrepaymentStrategy;
  commYuan: number;
  fundYuan: number;
}
