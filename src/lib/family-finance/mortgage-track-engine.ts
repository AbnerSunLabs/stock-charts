/**
 * 单轨房贷按天分段计息引擎（对齐建行 / 万户楼台 ACT/360 实测口径）。
 *
 * 核心规则：
 * 1. 放款日统一按首次扣款日减 1 个月推算；
 * 2. 常规整月按年利率 / 12 计息，期中调息或期中提前还款按实际天数以年利率 / 360 分段计息；
 * 3. 等额本息月供按银行惯例向上取整至分（ceil2），期中调息或减供按吸收分段利息闭式公式求解；
 *    若大额减供导致当期仅够还分段利息（还本为 0），次期起按扣后真实本金重算标准等额月供，防止期限错算；
 * 4. 同日顺序严格为：利率调整生效 → 常规期次扣款 → 提前还款（按录入顺序稳定执行）；
 * 5. 同一计息期内发生多笔调息/提前还款时按时间与录入顺序逐步生效，不丢弃前一笔策略；
 * 6. 期中缩短期限先按生效月供完成过渡扣款，再以扣后真实余额与后续有效利率持久化修订到期期数，
 *    若升息后原月供不足以在剩余期限内摊还，自动重算月供杜绝巨额尾款。
 */

import type {
  MortgageRateChange,
  PrepayExecutionSummary,
  PrepaymentStrategy,
  RepaymentMethod,
  TrackScheduleRow,
  TrackSimulation,
  TrackSnapshot,
} from '@/types/family-mortgage';
import {
  addMonthsKeepDay,
  ceil2,
  diffDays,
  parseISODate,
  round2,
  roundRate3,
  todayISO,
  ymKey,
} from './mortgage-date';

export interface TrackEngineInput {
  principalYuan: number;
  years: number;
  initialRatePct: number;
  method: RepaymentMethod;
  firstPaymentDate: string;
}

export interface TrackEnginePrepayment {
  id?: string;
  date: string;
  amountYuan: number;
  strategy: PrepaymentStrategy;
}

interface InternalPrepayment extends TrackEnginePrepayment {
  seq: number;
}

interface InternalRateChange extends MortgageRateChange {
  seq: number;
}

interface TrackMutableState {
  principal: number;
  currentRate: number;
  effectiveEndPeriod: number;
  fixedPayment: number;
  fixedPrincipal: number;
  totalInterest: number;
  totalPaidPrincipal: number;
  rows: TrackScheduleRow[];
  executionMap: Map<string, PrepayExecutionSummary>;
}

/** 标准等额本息月供（向上取整至分）。 */
export function calcAnnuityPayment(
  principal: number,
  monthlyRate: number,
  periods: number
): number {
  if (periods <= 0 || principal <= 0) return 0;
  if (monthlyRate <= 0) return ceil2(principal / periods);
  const factor = Math.pow(1 + monthlyRate, periods);
  return ceil2((principal * monthlyRate * factor) / (factor - 1));
}

/** 期中调息或期中减供：吸收当期分段利息的等额月供闭式公式。 */
export function calcTransitionAnnuityPayment(
  principal: number,
  periodInterest: number,
  monthlyRate: number,
  remPeriodsInclCurrent: number
): number {
  if (remPeriodsInclCurrent <= 1 || principal <= 0) {
    return round2(principal + periodInterest);
  }
  if (monthlyRate <= 0) {
    return ceil2((principal + periodInterest) / remPeriodsInclCurrent);
  }
  const fNext = Math.pow(1 + monthlyRate, remPeriodsInclCurrent - 1);
  const kFactor = (monthlyRate * fNext) / (fNext - 1);
  return ceil2(((principal + periodInterest) * kFactor) / (1 + kFactor));
}

/** 等额本金每期应还本金（极小余额/长残期下不低于 0.01 元，避免生成连续零扣款期）。 */
function calcFixedPrincipalPerPeriod(principal: number, periods: number): number {
  if (principal <= 0.005 || periods <= 0) return 0;
  return Math.min(principal, Math.max(0.01, round2(principal / periods)));
}

/**
 * 计算缩短期限后的修订剩余期数，返回是否无法在 maxRemPeriods 内摊还（如升息后原月供偏低）。
 */
function calcShortenedRemPeriods(
  principal: number,
  monthlyRate: number,
  method: RepaymentMethod,
  fixedPayment: number,
  fixedPrincipal: number,
  maxRemPeriods: number
): { remPeriods: number; requiresPaymentReset: boolean } {
  if (principal <= 0.005) return { remPeriods: 0, requiresPaymentReset: false };
  if (method === 'equal_principal') {
    if (fixedPrincipal <= 0) {
      return { remPeriods: maxRemPeriods, requiresPaymentReset: true };
    }
    const n = Math.ceil(principal / fixedPrincipal - 1e-9);
    if (n > maxRemPeriods) {
      return { remPeriods: maxRemPeriods, requiresPaymentReset: true };
    }
    return { remPeriods: Math.max(1, n), requiresPaymentReset: false };
  }
  if (monthlyRate <= 0) {
    const n = Math.ceil(principal / Math.max(0.01, fixedPayment) - 1e-9);
    if (n > maxRemPeriods) {
      return { remPeriods: maxRemPeriods, requiresPaymentReset: true };
    }
    return { remPeriods: Math.max(1, n), requiresPaymentReset: false };
  }
  if (fixedPayment <= principal * monthlyRate + 0.0001) {
    return { remPeriods: maxRemPeriods, requiresPaymentReset: true };
  }
  const exactN =
    -Math.log(1 - (principal * monthlyRate) / fixedPayment) /
    Math.log(1 + monthlyRate);
  const ceilN = Math.ceil(exactN - 1e-7);
  if (ceilN > maxRemPeriods) {
    return { remPeriods: maxRemPeriods, requiresPaymentReset: true };
  }
  return { remPeriods: Math.max(1, ceilN), requiresPaymentReset: false };
}

/** 查询单轨在指定日期的有效执行年利率（%，保留 3 位小数精度）。 */
export function getEffectiveRateOn(
  initialRatePct: number,
  rateChanges: readonly MortgageRateChange[],
  isoDate: string
): number {
  const sorted = [...rateChanges]
    .filter(r => r.date && Number.isFinite(r.ratePct) && r.ratePct > 0)
    .map((r, seq) => ({ ...r, seq }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);
  let rate = initialRatePct;
  for (const rc of sorted) {
    if (rc.date <= isoDate) rate = rc.ratePct;
    else break;
  }
  return roundRate3(rate);
}

/** 归一化并去重（同日取最后一条）利率调整记录，统一按 3 位小数精度归一化。 */
function normalizeRateChanges(
  rateChanges: readonly MortgageRateChange[]
): InternalRateChange[] {
  const byDate = new Map<string, InternalRateChange>();
  rateChanges
    .filter(r => r.date && Number.isFinite(r.ratePct) && r.ratePct > 0)
    .forEach((r, seq) => {
      byDate.set(r.date, { ...r, ratePct: roundRate3(r.ratePct), seq });
    });
  return Array.from(byDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );
}

/** 记录未执行的提前还款（早于放款日或结清后冗余记录）。 */
function recordUnusedPrepay(
  map: Map<string, PrepayExecutionSummary>,
  pp: TrackEnginePrepayment,
  skipped: boolean
): void {
  if (!pp.id || map.has(pp.id)) return;
  map.set(pp.id, {
    requestedYuan: pp.amountYuan,
    actualPrincipalYuan: 0,
    settleInterestYuan: 0,
    isPayoff: false,
    skipped,
  });
}

/** 提前还款后重算扣款计划（扣款日立即生效；期中多笔按顺序同步状态防前笔丢失或过渡月供偏离）。 */
function updateScheduleAfterPrepay(
  ctx: TrackMutableState,
  method: RepaymentMethod,
  strategy: PrepaymentStrategy,
  basePeriod: number,
  isOnPayDate: boolean,
  hasLaterMidEvent: boolean,
  estPeriodInterest = 0
): void {
  const remLimit = Math.max(1, ctx.effectiveEndPeriod - basePeriod + 1);
  if (strategy === 'reduce_payment') {
    if (method === 'equal_payment') {
      if (isOnPayDate) {
        ctx.fixedPayment = calcAnnuityPayment(
          ctx.principal,
          ctx.currentRate / 12,
          remLimit
        );
      } else if (hasLaterMidEvent) {
        // 期中减供后紧跟其他事件时，以当前已累计+剩余天数估算分段利息求过渡月供，与独立减供基准一致
        ctx.fixedPayment = calcTransitionAnnuityPayment(
          ctx.principal,
          round2(estPeriodInterest),
          ctx.currentRate / 12,
          remLimit
        );
      }
    } else {
      ctx.fixedPrincipal = calcFixedPrincipalPerPeriod(ctx.principal, remLimit);
    }
    return;
  }

  if (isOnPayDate) {
    const res = calcShortenedRemPeriods(
      ctx.principal,
      ctx.currentRate / 12,
      method,
      ctx.fixedPayment,
      ctx.fixedPrincipal,
      remLimit
    );
    ctx.effectiveEndPeriod = basePeriod + res.remPeriods - 1;
    if (res.requiresPaymentReset) {
      if (method === 'equal_payment') {
        ctx.fixedPayment = calcAnnuityPayment(
          ctx.principal,
          ctx.currentRate / 12,
          res.remPeriods
        );
      } else {
        ctx.fixedPrincipal = calcFixedPrincipalPerPeriod(
          ctx.principal,
          res.remPeriods
        );
      }
    }
    return;
  }

  // 期中缩期且同周期后面仍有事件：保留已达成的缩短期限；仅在强行当期结清会超过原月供时至少保留 2 期防尾款暴涨
  if (hasLaterMidEvent && remLimit > 1) {
    const res = calcShortenedRemPeriods(
      ctx.principal,
      ctx.currentRate / 12,
      method,
      ctx.fixedPayment,
      ctx.fixedPrincipal,
      remLimit
    );
    const canFinishThisPeriodWithoutSpike =
      method === 'equal_principal'
        ? ctx.principal <= ctx.fixedPrincipal + 0.005
        : ctx.principal + round2(estPeriodInterest) <= ctx.fixedPayment + 0.005;
    const minRem = canFinishThisPeriodWithoutSpike ? 1 : 2;
    const safeRem = Math.min(remLimit, Math.max(minRem, res.remPeriods));
    ctx.effectiveEndPeriod = basePeriod + safeRem - 1;
  }
}

/** 执行单笔提前还款（含全额结清利息结算与计划更新）。 */
function applyPrepayment(
  ctx: TrackMutableState,
  method: RepaymentMethod,
  pp: TrackEnginePrepayment,
  basePeriod: number,
  accruedInterestBefore: number,
  isOnPayDate: boolean,
  hasLaterMidEvent = false,
  estPeriodInterest = 0
): boolean {
  if (ctx.principal <= 0.005) {
    recordUnusedPrepay(ctx.executionMap, pp, false);
    return true;
  }
  const actualPrepay = round2(Math.min(ctx.principal, pp.amountYuan));
  ctx.principal = round2(Math.max(0, ctx.principal - actualPrepay));
  ctx.totalPaidPrincipal = round2(ctx.totalPaidPrincipal + actualPrepay);

  const isPayoff = ctx.principal <= 0.005;
  const settleInterest = isPayoff ? round2(accruedInterestBefore) : 0;
  if (isPayoff) ctx.totalInterest = round2(ctx.totalInterest + settleInterest);

  if (pp.id) {
    ctx.executionMap.set(pp.id, {
      requestedYuan: pp.amountYuan,
      actualPrincipalYuan: actualPrepay,
      settleInterestYuan: settleInterest,
      isPayoff,
      skipped: false,
    });
  }

  ctx.rows.push({
    type: 'prepayment',
    period: basePeriod,
    date: pp.date,
    ym: ymKey(pp.date),
    ratePct: roundRate3(ctx.currentRate * 100),
    payment: round2(actualPrepay + settleInterest),
    principal: actualPrepay,
    interest: settleInterest,
    remainingPrincipal: ctx.principal,
    strategy: pp.strategy,
    isPayoff,
    onPayDate: isOnPayDate,
    hasRateChange: false,
    hasPrepayEffect: true,
  });

  if (!isPayoff) {
    updateScheduleAfterPrepay(
      ctx,
      method,
      pp.strategy,
      basePeriod,
      isOnPayDate,
      hasLaterMidEvent,
      estPeriodInterest
    );
  }
  return isPayoff;
}

/** 计算常规整月期的当期本金与还款额。 */
function calcStandardPeriodPayment(
  ctx: TrackMutableState,
  method: RepaymentMethod,
  period: number
): { interest: number; principal: number; payment: number } {
  const remIncl = Math.max(1, ctx.effectiveEndPeriod - period + 1);
  const interest = round2(ctx.principal * (ctx.currentRate / 12));
  if (period >= ctx.effectiveEndPeriod) {
    return {
      interest,
      principal: ctx.principal,
      payment: round2(ctx.principal + interest),
    };
  }
  if (method === 'equal_payment') {
    let payment = ctx.fixedPayment;
    let principal =
      payment <= interest
        ? round2(ctx.principal / remIncl)
        : round2(payment - interest);
    if (payment <= interest) payment = round2(principal + interest);
    if (principal >= ctx.principal - 0.005) {
      principal = ctx.principal;
      payment = round2(principal + interest);
    }
    return { interest, principal, payment };
  }
  let principal = Math.min(ctx.principal, ctx.fixedPrincipal);
  if (ctx.principal - principal < 0.02) principal = ctx.principal;
  return { interest, principal, payment: round2(principal + interest) };
}

type MidPeriodEvent =
  | { date: string; kind: 'rate'; order: 0; seq: number; rate: number }
  | {
      date: string;
      kind: 'prepay';
      order: 1;
      seq: number;
      pp: InternalPrepayment;
    };

/** 合并并按同日先调息后提前还排序的期中事件序列。 */
function buildMidPeriodEvents(
  midRates: InternalRateChange[],
  midPrepays: InternalPrepayment[]
): MidPeriodEvent[] {
  return [
    ...midRates.map(rc => ({
      date: rc.date,
      kind: 'rate' as const,
      order: 0 as const,
      seq: rc.seq,
      rate: rc.ratePct / 100,
    })),
    ...midPrepays.map(pp => ({
      date: pp.date,
      kind: 'prepay' as const,
      order: 1 as const,
      seq: pp.seq,
      pp,
    })),
  ].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.order - b.order || a.seq - b.seq
  );
}

/** 处理期中事件切片计息，按时间与录入顺序逐步应用调息和提前还款。 */
function processMidPeriodEvents(
  ctx: TrackMutableState,
  method: RepaymentMethod,
  period: number,
  prevDate: string,
  payDate: string,
  midRates: InternalRateChange[],
  midPrepays: InternalPrepayment[]
): {
  paidOffEarly: boolean;
  interest: number;
  rateChanged: boolean;
  lastEventKind: 'rate' | 'prepay' | null;
  lastStrategy: PrepaymentStrategy | null;
  hasTailShorten: boolean;
} {
  const events = buildMidPeriodEvents(midRates, midPrepays);
  let cursor = prevDate;
  let accrued = 0;
  let rateChanged = false;
  let lastEventKind: 'rate' | 'prepay' | null = null;
  let lastStrategy: PrepaymentStrategy | null = null;

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const hasLaterEvent = i < events.length - 1;
    const days = Math.max(0, diffDays(cursor, ev.date));
    if (days > 0 && ctx.principal > 0) {
      accrued += ctx.principal * (ctx.currentRate / 360) * days;
    }
    cursor = ev.date;
    lastEventKind = ev.kind;

    if (ev.kind === 'rate') {
      ctx.currentRate = ev.rate;
      rateChanged = true;
      // 调息后紧跟其他事件时，以吸收分段利息的过渡公式重锚月供，防巨额尾款并保持基准连贯
      if (method === 'equal_payment' && hasLaterEvent) {
        const remIncl = Math.max(1, ctx.effectiveEndPeriod - period + 1);
        const remDays = Math.max(0, diffDays(ev.date, payDate));
        const estInterest =
          accrued + ctx.principal * (ctx.currentRate / 360) * remDays;
        ctx.fixedPayment = calcTransitionAnnuityPayment(
          ctx.principal,
          round2(estInterest),
          ctx.currentRate / 12,
          remIncl
        );
      }
    } else {
      lastStrategy = ev.pp.strategy;
      const remDays = Math.max(0, diffDays(ev.date, payDate));
      const principalAfterEst = round2(Math.max(0, ctx.principal - ev.pp.amountYuan));
      const estPeriodInterest =
        accrued + principalAfterEst * (ctx.currentRate / 360) * remDays;
      const paidOff = applyPrepayment(
        ctx,
        method,
        ev.pp,
        period,
        accrued,
        false,
        hasLaterEvent,
        estPeriodInterest
      );
      if (paidOff) {
        for (let j = i + 1; j < events.length; j++) {
          const rem = events[j];
          if (rem.kind === 'prepay') {
            recordUnusedPrepay(ctx.executionMap, rem.pp, false);
          }
        }
        return {
          paidOffEarly: true,
          interest: 0,
          rateChanged,
          lastEventKind,
          lastStrategy,
          hasTailShorten: false,
        };
      }
    }
  }

  const tailDays = Math.max(0, diffDays(cursor, payDate));
  if (tailDays > 0 && ctx.principal > 0) {
    accrued += ctx.principal * (ctx.currentRate / 360) * tailDays;
  }
  const hasTailShorten =
    lastEventKind === 'prepay' && lastStrategy === 'shorten_term';
  return {
    paidOffEarly: false,
    interest: round2(accrued),
    rateChanged,
    lastEventKind,
    lastStrategy,
    hasTailShorten,
  };
}

/** 计算期中事件当期扣款日应还本金与月供，并标记是否触发了仅付息过渡期。 */
function calcMidPeriodPayment(
  ctx: TrackMutableState,
  method: RepaymentMethod,
  period: number,
  interest: number,
  useTransitionAnnuity: boolean
): { principal: number; payment: number; interestOnlyTransition: boolean } {
  if (period >= ctx.effectiveEndPeriod) {
    return {
      principal: ctx.principal,
      payment: round2(ctx.principal + interest),
      interestOnlyTransition: false,
    };
  }
  if (method === 'equal_principal') {
    let principal = Math.min(ctx.principal, ctx.fixedPrincipal);
    if (ctx.principal - principal < 0.02) principal = ctx.principal;
    return {
      principal,
      payment: round2(principal + interest),
      interestOnlyTransition: false,
    };
  }
  if (useTransitionAnnuity) {
    const remIncl = Math.max(1, ctx.effectiveEndPeriod - period + 1);
    ctx.fixedPayment = calcTransitionAnnuityPayment(
      ctx.principal,
      interest,
      ctx.currentRate / 12,
      remIncl
    );
  }
  let payment = ctx.fixedPayment;
  let principal = payment <= interest ? 0 : round2(payment - interest);
  const interestOnlyTransition = payment <= interest;
  if (interestOnlyTransition) payment = interest;
  if (principal >= ctx.principal - 0.005) {
    principal = ctx.principal;
    payment = round2(principal + interest);
  }
  return { principal, payment, interestOnlyTransition };
}

/** 扣款完成后按最终剩余本金与生效利率收口缩短期限、仅付息重算及扣款日调息。 */
function finalizePeriodPostPayment(
  ctx: TrackMutableState,
  method: RepaymentMethod,
  period: number,
  hasTailShorten: boolean,
  interestOnlyTransition: boolean,
  payDateRate: InternalRateChange | null
): void {
  if (ctx.principal <= 0.005) return;

  // 若扣款日当天同步调息，新利率自该日起对后续各期生效，先切换利率再排修订期限
  if (payDateRate) {
    ctx.currentRate = payDateRate.ratePct / 100;
    ctx.rows[ctx.rows.length - 1].hasRateChange = true;
  }

  const maxRemAfter = Math.max(1, ctx.effectiveEndPeriod - period);
  if (hasTailShorten) {
    const res = calcShortenedRemPeriods(
      ctx.principal,
      ctx.currentRate / 12,
      method,
      ctx.fixedPayment,
      ctx.fixedPrincipal,
      maxRemAfter
    );
    ctx.effectiveEndPeriod = period + res.remPeriods;
    // 等额本息在调息或无法摊还时重算月供；等额本金每期本金与利率无关，仅在 requiresPaymentReset 时重算
    if (method === 'equal_payment' && (res.requiresPaymentReset || payDateRate)) {
      ctx.fixedPayment = calcAnnuityPayment(
        ctx.principal,
        ctx.currentRate / 12,
        res.remPeriods
      );
    } else if (method === 'equal_principal' && res.requiresPaymentReset) {
      ctx.fixedPrincipal = calcFixedPrincipalPerPeriod(
        ctx.principal,
        res.remPeriods
      );
    }
    return;
  }

  // 大额减供当期仅够付分段利息（还本 0）或扣款日调息：次期起按扣后真实本金重算标准等额月供
  if (method === 'equal_payment' && (interestOnlyTransition || payDateRate)) {
    ctx.fixedPayment = calcAnnuityPayment(
      ctx.principal,
      ctx.currentRate / 12,
      maxRemAfter
    );
  }
}

/** 执行单期扣款与同日后续事件，返回是否已因期中结清而终止推演。 */
function executeSinglePeriod(
  ctx: TrackMutableState,
  method: RepaymentMethod,
  period: number,
  prevDate: string,
  payDate: string,
  midRates: InternalRateChange[],
  payDateRate: InternalRateChange | null,
  midPrepays: InternalPrepayment[],
  onPayDatePrepays: InternalPrepayment[]
): boolean {
  let interest = 0;
  let principal = 0;
  let payment = 0;
  let rateChangedInPeriod = false;
  let hasTailShorten = false;
  let interestOnlyTransition = false;

  if (midRates.length === 0 && midPrepays.length === 0) {
    const res = calcStandardPeriodPayment(ctx, method, period);
    interest = res.interest;
    principal = res.principal;
    payment = res.payment;
  } else {
    const mid = processMidPeriodEvents(
      ctx,
      method,
      period,
      prevDate,
      payDate,
      midRates,
      midPrepays
    );
    if (mid.paidOffEarly) {
      onPayDatePrepays.forEach(op =>
        recordUnusedPrepay(ctx.executionMap, op, false)
      );
      return true;
    }
    interest = mid.interest;
    rateChangedInPeriod = mid.rateChanged;
    hasTailShorten = mid.hasTailShorten;
    const useTransitionAnnuity =
      !mid.hasTailShorten &&
      (mid.lastStrategy === 'reduce_payment' || mid.rateChanged);
    const calc = calcMidPeriodPayment(
      ctx,
      method,
      period,
      interest,
      useTransitionAnnuity
    );
    principal = calc.principal;
    payment = calc.payment;
    interestOnlyTransition = calc.interestOnlyTransition;
  }

  ctx.principal = round2(Math.max(0, ctx.principal - principal));
  ctx.totalInterest = round2(ctx.totalInterest + interest);
  ctx.totalPaidPrincipal = round2(ctx.totalPaidPrincipal + principal);

  ctx.rows.push({
    type: 'payment',
    period,
    date: payDate,
    ym: ymKey(payDate),
    ratePct: roundRate3(ctx.currentRate * 100),
    payment,
    principal,
    interest,
    remainingPrincipal: ctx.principal,
    hasRateChange: rateChangedInPeriod,
    hasPrepayEffect: midPrepays.length > 0,
  });

  finalizePeriodPostPayment(
    ctx,
    method,
    period,
    hasTailShorten,
    interestOnlyTransition,
    payDateRate
  );

  for (const op of onPayDatePrepays) {
    applyPrepayment(ctx, method, op, period + 1, 0, true);
  }
  return false;
}

/** 初始化单轨推演状态机。 */
function createInitialTrackState(
  track: TrackEngineInput,
  initialRate: number,
  totalPeriods: number
): TrackMutableState {
  const startPrincipal = round2(track.principalYuan);
  return {
    principal: startPrincipal,
    currentRate: initialRate,
    effectiveEndPeriod: totalPeriods,
    fixedPayment:
      track.method === 'equal_payment'
        ? calcAnnuityPayment(startPrincipal, initialRate / 12, totalPeriods)
        : 0,
    fixedPrincipal:
      track.method === 'equal_principal'
        ? calcFixedPrincipalPerPeriod(startPrincipal, totalPeriods)
        : 0,
    totalInterest: 0,
    totalPaidPrincipal: 0,
    rows: [],
    executionMap: new Map(),
  };
}

/** 对单条贷款执行完整逐期推演。 */
export function simulateTrack(
  track: TrackEngineInput,
  rateChanges: readonly MortgageRateChange[],
  prepayments: readonly TrackEnginePrepayment[],
  referenceToday?: string
): TrackSimulation {
  const totalPeriods = Math.max(1, Math.round(track.years * 12));
  const anchorDay = parseISODate(track.firstPaymentDate).getUTCDate();
  const disburseDate = addMonthsKeepDay(track.firstPaymentDate, -1, anchorDay);
  const sortedRates = normalizeRateChanges(rateChanges);
  const sortedPrepays: InternalPrepayment[] = [...prepayments]
    .filter(p => p.date && p.amountYuan > 0)
    .map((p, seq) => ({ ...p, seq }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);

  const initialRate =
    getEffectiveRateOn(track.initialRatePct, sortedRates, disburseDate) / 100;
  const ctx = createInitialTrackState(track, initialRate, totalPeriods);

  let prepayIdx = 0;
  while (
    prepayIdx < sortedPrepays.length &&
    sortedPrepays[prepayIdx].date < disburseDate
  ) {
    recordUnusedPrepay(ctx.executionMap, sortedPrepays[prepayIdx++], true);
  }
  while (
    prepayIdx < sortedPrepays.length &&
    sortedPrepays[prepayIdx].date === disburseDate
  ) {
    applyPrepayment(ctx, track.method, sortedPrepays[prepayIdx++], 1, 0, true);
  }

  let prevDate = disburseDate;
  for (
    let period = 1;
    period <= ctx.effectiveEndPeriod && ctx.principal > 0.005;
    period++
  ) {
    const payDate =
      period === 1
        ? track.firstPaymentDate
        : addMonthsKeepDay(track.firstPaymentDate, period - 1, anchorDay);
    const midRates = sortedRates.filter(
      r => r.date > prevDate && r.date < payDate
    );
    const payDateRate = sortedRates.find(r => r.date === payDate) ?? null;

    const midPrepays: InternalPrepayment[] = [];
    while (
      prepayIdx < sortedPrepays.length &&
      sortedPrepays[prepayIdx].date < payDate
    ) {
      midPrepays.push(sortedPrepays[prepayIdx++]);
    }
    const onPayDatePrepays: InternalPrepayment[] = [];
    while (
      prepayIdx < sortedPrepays.length &&
      sortedPrepays[prepayIdx].date === payDate
    ) {
      onPayDatePrepays.push(sortedPrepays[prepayIdx++]);
    }

    const terminated = executeSinglePeriod(
      ctx,
      track.method,
      period,
      prevDate,
      payDate,
      midRates,
      payDateRate,
      midPrepays,
      onPayDatePrepays
    );
    if (terminated) break;
    prevDate = payDate;
  }

  while (prepayIdx < sortedPrepays.length) {
    recordUnusedPrepay(ctx.executionMap, sortedPrepays[prepayIdx++], false);
  }

  const lastRow = ctx.rows[ctx.rows.length - 1] ?? null;
  const todayRef = referenceToday ?? todayISO();
  return {
    disburseDate,
    firstPaymentDate: track.firstPaymentDate,
    method: track.method,
    initialRatePct: track.initialRatePct,
    rateChanges: sortedRates,
    rows: ctx.rows,
    prepayExecutionMap: ctx.executionMap,
    totalInterest: ctx.totalInterest,
    totalPaidPrincipal: ctx.totalPaidPrincipal,
    payoffDate: lastRow ? lastRow.date : null,
    payoffYM: lastRow ? lastRow.ym : null,
    effectiveEndPeriod: ctx.effectiveEndPeriod,
    currentRatePct: getEffectiveRateOn(
      track.initialRatePct,
      sortedRates,
      todayRef
    ),
  };
}

/** 获取单轨在 refDate 常规扣款与已发生提前还款之后的精确快照。 */
export function getTrackSnapshotAt(
  sim: TrackSimulation,
  refDate: string
): TrackSnapshot {
  const refYM = ymKey(refDate);
  const contractPrincipal = sim.rows.length
    ? round2(sim.rows[0].remainingPrincipal + sim.rows[0].principal)
    : 0;

  if (refDate < sim.disburseDate) {
    const firstPayRow = sim.rows.find(r => r.type === 'payment') ?? null;
    return {
      notDisbursed: true,
      eligibleForPrepay: false,
      remainingPrincipal: 0,
      contractPrincipal,
      paidPrincipal: 0,
      paidInterest: 0,
      remainingInterest: sim.totalInterest,
      isPaidOff: false,
      displayMonthly: 0,
      nextPaymentDate: firstPayRow ? firstPayRow.date : null,
      nextPaymentAmount: firstPayRow ? firstPayRow.payment : 0,
      payoffDate: sim.payoffDate,
      payoffYM: sim.payoffYM,
      rateOnRefDate: getEffectiveRateOn(
        sim.initialRatePct,
        sim.rateChanges,
        refDate
      ),
    };
  }

  let paidPrincipal = 0;
  let paidInterest = 0;
  let lastBeforeOrOn: TrackScheduleRow | null = null;
  let currentMonthPayment = 0;
  let firstFuturePaymentRow: TrackScheduleRow | null = null;

  for (const r of sim.rows) {
    if (r.date <= refDate) {
      paidPrincipal = round2(paidPrincipal + r.principal);
      paidInterest = round2(paidInterest + r.interest);
      lastBeforeOrOn = r;
    }
    if (r.type === 'payment' && r.ym === refYM) {
      currentMonthPayment = round2(currentMonthPayment + r.payment);
    }
    if (r.type === 'payment' && r.date > refDate && !firstFuturePaymentRow) {
      firstFuturePaymentRow = r;
    }
  }

  const remainingPrincipal = lastBeforeOrOn
    ? lastBeforeOrOn.remainingPrincipal
    : contractPrincipal;
  const isPaidOff = remainingPrincipal <= 0.005;

  return {
    notDisbursed: false,
    eligibleForPrepay: !isPaidOff && remainingPrincipal > 0.005,
    remainingPrincipal,
    contractPrincipal,
    paidPrincipal,
    paidInterest,
    remainingInterest: round2(Math.max(0, sim.totalInterest - paidInterest)),
    isPaidOff,
    displayMonthly: currentMonthPayment,
    nextPaymentDate: isPaidOff ? null : (firstFuturePaymentRow?.date ?? null),
    nextPaymentAmount: isPaidOff ? 0 : (firstFuturePaymentRow?.payment ?? 0),
    payoffDate: isPaidOff ? null : sim.payoffDate,
    payoffYM: isPaidOff ? null : sim.payoffYM,
    rateOnRefDate: getEffectiveRateOn(
      sim.initialRatePct,
      sim.rateChanges,
      refDate
    ),
  };
}
