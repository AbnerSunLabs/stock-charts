'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Segmented,
  Select,
  Slider,
  Space,
  Table,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type {
  CompareAllocMode,
  FamilyMortgagePlanPayload,
  LoanTrackKind,
  MortgagePrepayment,
  PayoffScopeMode,
  PortfolioSimulation,
  PortfolioSnapshot,
  PrepaymentStrategy,
  ReverseOrderMode,
} from '@/types/family-mortgage';
import { formatCny, MASKED_AMOUNT } from '@/lib/family-finance/format';
import {
  addMonthsKeepDay,
  addMonthsYM,
  formatYMCN,
  isValidISODate,
  isValidYM,
  monthsDiff,
  round2,
  ymKey,
} from '@/lib/family-finance/mortgage-date';
import {
  allocatePrepayBudget,
  buildCombinedMonthlyRows,
  getExtraSettleInterest,
  getPortfolioActualPayoffYM,
  getPortfolioSnapshot,
  getReferenceComparisonYM,
  getTrackRegularPaymentInYM,
  runMortgagePortfolio,
  solveReverseEarlyPayoff,
  solveReverseReduceMonthly,
} from '@/lib/family-finance/mortgage-engine';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyAmountText } from '@/components/family/family-amount-text';
import { MortgageComparisonChart } from './mortgage-comparison-chart';
import {
  formatWanExactText,
  MaskedAmountInput,
  MortgageFieldLabel,
  parseDayjsValue,
  yuanToExactWan,
} from './mortgage-field-controls';

type SimTab = 'compare' | 'reduce' | 'payoff';

export interface AdoptPayloadItem {
  track: LoanTrackKind;
  date: string;
  amountWan: number;
  strategy: PrepaymentStrategy;
}

interface MortgageSimulatorPanelProps {
  plan: FamilyMortgagePlanPayload;
  basePortfolio: PortfolioSimulation;
  baseSnapshot: PortfolioSnapshot;
  todayDate: string;
  onAdopt: (items: AdoptPayloadItem[], label: string) => void;
}

interface QuickTierRow {
  key: number;
  deltaYuan: number;
  targetMonthly: number;
  exactPrincipalYuan: number | null;
  roundedTotalYuan: number | null;
  errorText?: string;
}

/** 根据双轨金额生成保留分精度的拟采用提前还款列表。 */
function buildAdoptItems(
  date: string,
  commYuan: number,
  fundYuan: number,
  strategy: PrepaymentStrategy
): AdoptPayloadItem[] {
  const list: AdoptPayloadItem[] = [];
  if (commYuan > 0.005) {
    list.push({
      track: 'commercial',
      date,
      amountWan: yuanToExactWan(commYuan),
      strategy,
    });
  }
  if (fundYuan > 0.005) {
    list.push({
      track: 'provident',
      date,
      amountWan: yuanToExactWan(fundYuan),
      strategy,
    });
  }
  return list;
}

/** 格式化提前还月数差（如「提前 5 年 3 个月」）。 */
function formatSavedTerm(baseYM: string | null, nextYM: string | null): string {
  if (!baseYM || !nextYM) return '—';
  const diff = monthsDiff(nextYM, baseYM);
  if (diff <= 0) return '期限不变';
  const y = Math.floor(diff / 12);
  const m = diff % 12;
  return `提前 ${y > 0 ? `${y}年` : ''}${m > 0 ? `${m}个月` : ''}`;
}

/** 渲染带正负号的总利息差额（正数为省息，负数为按日分段导致的利息增加）。 */
function SignedInterestDelta({
  savedYuan,
  strongClass = 'text-emerald-600',
}: {
  savedYuan: number;
  strongClass?: string;
}) {
  if (savedYuan < -0.005) {
    return (
      <span>
        总利息增加：
        <strong className="text-amber-600">
          <FamilyAmountText amount={Math.abs(savedYuan)} />
        </strong>
      </span>
    );
  }
  return (
    <span>
      预计省息：
      <strong className={strongClass}>
        <FamilyAmountText amount={Math.max(0, savedYuan)} />
      </strong>
    </span>
  );
}

/** 隐藏态时遮挡报错/提示文本中内嵌的金额数字（避免在引擎计算里依赖 amountsVisible）。 */
function maskInlineCny(text: string, visible: boolean): string {
  if (visible) return text;
  return text.replace(/¥[\d,]+(?:\.\d{1,2})?/g, MASKED_AMOUNT);
}

/** 右侧提前还款试算工作台（比较方案 / 降低月供 / 早点还清，全 antd 组件，无快捷筹码）。 */
export function MortgageSimulatorPanel({
  plan,
  basePortfolio,
  baseSnapshot,
  todayDate,
  onAdopt,
}: MortgageSimulatorPanelProps) {
  const visible = useFamilyAmountVisibility();
  const [tab, setTab] = useState<SimTab>('compare');
  const [simDate, setSimDate] = useState<string>(() =>
    addMonthsKeepDay(todayDate, 1)
  );
  const [budgetWan, setBudgetWan] = useState<number | null>(20);
  const [allocMode, setAllocMode] = useState<CompareAllocMode>('high_rate');
  const [customCommWan, setCustomCommWan] = useState<number>(20);
  const [reduceDeltaYuan, setReduceDeltaYuan] = useState<number | null>(1000);
  const [reverseOrder, setReverseOrder] =
    useState<ReverseOrderMode>('high_rate');
  const [payoffScope, setPayoffScope] = useState<PayoffScopeMode>('all');
  const [targetPayoffYM, setTargetPayoffYM] = useState<string>(() => {
    const baseYM = baseSnapshot.maxPayoffYM;
    if (baseYM) {
      const candidate = addMonthsYM(baseYM, -60);
      const minYM = addMonthsYM(ymKey(todayDate), 12);
      return candidate > minYM ? candidate : minYM;
    }
    return addMonthsYM(ymKey(todayDate), 60);
  });

  // 切换单贷模式时归一化组合贷残留筛选选项
  useEffect(() => {
    if (plan.loanMode !== 'combo') {
      setAllocMode('high_rate');
      setReverseOrder('high_rate');
      setPayoffScope('all');
    }
  }, [plan.loanMode]);

  // 渲染期即时钳制自定义商贷拆分值，消除缩小预算时的瞬间显示矛盾
  const effectiveCustomCommWan =
    budgetWan !== null && budgetWan > 0
      ? yuanToExactWan(
          round2(Math.min(budgetWan * 10000, Math.max(0, customCommWan * 10000)))
        )
      : 0;
  const effectiveCustomFundWan =
    budgetWan !== null && budgetWan > 0
      ? yuanToExactWan(
          round2(Math.max(0, budgetWan * 10000 - effectiveCustomCommWan * 10000))
        )
      : 0;

  useEffect(() => {
    if (budgetWan !== null && customCommWan > budgetWan) {
      setCustomCommWan(budgetWan);
    }
  }, [budgetWan, customCommWan]);

  const allScope = useMemo<LoanTrackKind[]>(() => {
    const list: LoanTrackKind[] = [];
    if (basePortfolio.commSim) list.push('commercial');
    if (basePortfolio.fundSim) list.push('provident');
    return list;
  }, [basePortfolio]);

  const maxBudgetWan = plan.loanMode === 'combo' ? 10000 : 5000;
  const dateError = !isValidISODate(simDate) ? '请选择提前还款日期' : null;
  const budgetError =
    budgetWan === null ||
    !Number.isFinite(budgetWan) ||
    budgetWan < 0.000001 ||
    budgetWan > maxBudgetWan
      ? `请输入 0.01 元–${maxBudgetWan.toLocaleString('zh-CN')} 万元之间的提前还本金额`
      : null;

  /** 转场到「比较方案」并严格保留分精度逐轨金额。 */
  const transferToCompare = (commYuan: number, fundYuan: number) => {
    const totalWan = yuanToExactWan(round2(commYuan + fundYuan));
    const commWan = yuanToExactWan(round2(commYuan));
    setBudgetWan(totalWan);
    if (plan.loanMode === 'combo') {
      setAllocMode('custom');
      setCustomCommWan(commWan);
    }
    setTab('compare');
  };

  // ==================== 模式 A：比较方案（仅当前页签为 compare 时计算，不依赖 visible） ====================
  const compareResult = useMemo(() => {
    if (tab !== 'compare' || dateError || budgetError || budgetWan === null) {
      return null;
    }
    const budgetYuan = round2(budgetWan * 10000);
    const alloc = allocatePrepayBudget(
      plan.loanMode,
      basePortfolio,
      simDate,
      budgetYuan,
      allocMode,
      effectiveCustomCommWan,
      true
    );
    if (alloc.error) return { ok: false, error: alloc.error } as const;

    const makeExtra = (strategy: PrepaymentStrategy): MortgagePrepayment[] => {
      const list: MortgagePrepayment[] = [];
      if (alloc.commYuan > 0.005) {
        list.push({
          id: `__sim_cmp_${strategy}_c`,
          track: 'commercial',
          date: simDate,
          amountWan: alloc.commYuan / 10000,
          strategy,
          source: 'planned',
        });
      }
      if (alloc.fundYuan > 0.005) {
        list.push({
          id: `__sim_cmp_${strategy}_f`,
          track: 'provident',
          date: simDate,
          amountWan: alloc.fundYuan / 10000,
          strategy,
          source: 'planned',
        });
      }
      return list;
    };

    const extraReduce = makeExtra('reduce_payment');
    const extraShorten = makeExtra('shorten_term');
    const reducePort = runMortgagePortfolio(plan, extraReduce, todayDate);
    const shortenPort = runMortgagePortfolio(plan, extraShorten, todayDate);
    const refYM = getReferenceComparisonYM(basePortfolio, simDate, allScope);

    const monthlyOf = (p: PortfolioSimulation) =>
      round2(
        getTrackRegularPaymentInYM(p.commSim, refYM) +
          getTrackRegularPaymentInYM(p.fundSim, refYM)
      );

    const baseSnapAt = getPortfolioSnapshot(basePortfolio, simDate);
    const reduceSnapAt = getPortfolioSnapshot(reducePort, simDate);
    const shortenSnapAt = getPortfolioSnapshot(shortenPort, simDate);
    const settleInterest = getExtraSettleInterest(
      reducePort,
      extraReduce.map(x => x.id)
    );
    const totalPrincipal = round2(alloc.commYuan + alloc.fundYuan);

    return {
      ok: true,
      alloc,
      refYM,
      simYM: ymKey(simDate),
      totalPrincipal,
      settleInterest,
      actualCashOut: round2(totalPrincipal + settleInterest),
      baseMonthly: monthlyOf(basePortfolio),
      reduceMonthly: monthlyOf(reducePort),
      shortenMonthly: monthlyOf(shortenPort),
      // 直接读取实际末期/当日结清行年月，避免当日结清被误丢为 null
      basePayoffYM: getPortfolioActualPayoffYM(basePortfolio),
      reducePayoffYM: getPortfolioActualPayoffYM(reducePort),
      shortenPayoffYM: getPortfolioActualPayoffYM(shortenPort),
      reducePaidOffOnDay: reduceSnapAt.isPaidOff,
      shortenPaidOffOnDay: shortenSnapAt.isPaidOff,
      reduceSavedInterest: round2(
        baseSnapAt.totalInterest - reduceSnapAt.totalInterest
      ),
      shortenSavedInterest: round2(
        baseSnapAt.totalInterest - shortenSnapAt.totalInterest
      ),
      baseRows: buildCombinedMonthlyRows(basePortfolio),
      reduceRows: buildCombinedMonthlyRows(reducePort),
      shortenRows: buildCombinedMonthlyRows(shortenPort),
      reducePortfolio: reducePort,
      shortenPortfolio: shortenPort,
    } as const;
  }, [
    tab,
    dateError,
    budgetError,
    budgetWan,
    plan,
    basePortfolio,
    simDate,
    allocMode,
    effectiveCustomCommWan,
    todayDate,
    allScope,
  ]);

  // ==================== 模式 B：降低月供（仅当前页签为 reduce 时计算，不依赖 visible） ====================
  const reduceRefInfo = useMemo(() => {
    if (tab !== 'reduce' || dateError) return null;
    const refYM = getReferenceComparisonYM(basePortfolio, simDate, allScope);
    const baseTotalInRef = round2(
      getTrackRegularPaymentInYM(basePortfolio.commSim, refYM) +
        getTrackRegularPaymentInYM(basePortfolio.fundSim, refYM)
    );
    return { refYM, baseTotalInRef };
  }, [tab, dateError, basePortfolio, simDate, allScope]);

  const reduceDeltaError =
    reduceDeltaYuan === null ||
    !Number.isFinite(reduceDeltaYuan) ||
    reduceDeltaYuan < 0.01
      ? '请输入不小于 0.01 元的每月少还金额'
      : null;

  const reduceTargetMonthly =
    reduceRefInfo && reduceDeltaYuan !== null
      ? round2(reduceRefInfo.baseTotalInRef - reduceDeltaYuan)
      : null;

  const reduceResult = useMemo(() => {
    if (
      tab !== 'reduce' ||
      dateError ||
      reduceDeltaError ||
      reduceTargetMonthly === null
    ) {
      return null;
    }
    return solveReverseReduceMonthly(
      plan,
      basePortfolio,
      simDate,
      reduceTargetMonthly,
      reverseOrder,
      true
    );
  }, [
    tab,
    dateError,
    reduceDeltaError,
    reduceTargetMonthly,
    plan,
    basePortfolio,
    simDate,
    reverseOrder,
  ]);

  const quickTierRows = useMemo<QuickTierRow[]>(() => {
    if (
      tab !== 'reduce' ||
      dateError ||
      !reduceRefInfo ||
      reduceRefInfo.baseTotalInRef <= 0.005
    ) {
      return [];
    }
    return [500, 1000, 1500, 2000].map(delta => {
      const target = round2(reduceRefInfo.baseTotalInRef - delta);
      if (target < 0) {
        return {
          key: delta,
          deltaYuan: delta,
          targetMonthly: 0,
          exactPrincipalYuan: null,
          roundedTotalYuan: null,
          errorText: '超过基准月供',
        };
      }
      const res = solveReverseReduceMonthly(
        plan,
        basePortfolio,
        simDate,
        target,
        reverseOrder,
        true
      );
      if (res.error) {
        return {
          key: delta,
          deltaYuan: delta,
          targetMonthly: target,
          exactPrincipalYuan: null,
          roundedTotalYuan: null,
          errorText: '超出所选范围上限',
        };
      }
      return {
        key: delta,
        deltaYuan: delta,
        targetMonthly: target,
        exactPrincipalYuan: res.totalExactYuan,
        roundedTotalYuan: res.roundedTotalYuan,
      };
    });
  }, [tab, dateError, reduceRefInfo, plan, basePortfolio, simDate, reverseOrder]);

  const tierColumns: ColumnsType<QuickTierRow> = [
    {
      title: '每月少还',
      dataIndex: 'deltaYuan',
      render: (v: number) => (
        <span className="font-medium text-slate-700 tabular-nums">
          少还 ¥{v.toLocaleString('zh-CN')}
        </span>
      ),
    },
    {
      title: '目标月供',
      dataIndex: 'targetMonthly',
      align: 'right',
      render: (v: number, row) =>
        row.errorText ? (
          <span className="text-xs text-slate-400">—</span>
        ) : (
          <FamilyAmountText amount={v} />
        ),
    },
    {
      title: '精确需还本金',
      dataIndex: 'exactPrincipalYuan',
      align: 'right',
      render: (v: number | null, row) =>
        row.errorText || v === null ? (
          <span className="text-xs text-slate-400">{row.errorText ?? '—'}</span>
        ) : (
          <FamilyAmountText amount={v} className="font-semibold text-indigo-600" />
        ),
    },
    {
      title: '银行万元建议',
      dataIndex: 'roundedTotalYuan',
      align: 'right',
      render: (v: number | null) =>
        v === null ? (
          <span className="text-xs text-slate-400">—</span>
        ) : (
          <span className="tabular-nums text-slate-600">
            {formatWanExactText(v, visible)}
          </span>
        ),
    },
  ];

  // ==================== 模式 C：早点还清（仅当前页签为 payoff 时计算） ====================
  const targetYMError = !isValidYM(targetPayoffYM) ? '请选择目标还清年月' : null;
  const payoffResult = useMemo(() => {
    if (tab !== 'payoff' || dateError || targetYMError) return null;
    return solveReverseEarlyPayoff(
      plan,
      basePortfolio,
      simDate,
      targetPayoffYM,
      payoffScope
    );
  }, [tab, dateError, targetYMError, plan, basePortfolio, simDate, targetPayoffYM, payoffScope]);

  if (baseSnapshot.isPaidOff) {
    return (
      <Card className="family-finance-section-card" title="提前还款试算">
        <Alert
          type="info"
          showIcon
          message="当前房贷已全部结清，无需试算提前还款"
        />
      </Card>
    );
  }

  return (
    <Card
      className="family-finance-section-card"
      title={
        <div>
          <div className="text-base font-semibold text-slate-800">提前还款试算</div>
          <div className="text-xs font-normal text-slate-400">
            基于当前生效方案推演，不主动改动左侧参数
          </div>
        </div>
      }
      extra={
        <Segmented
          data-testid="simulator-mode-segmented"
          value={tab}
          onChange={v => setTab(v as SimTab)}
          options={[
            { label: '比较方案', value: 'compare' },
            { label: '降低月供', value: 'reduce' },
            { label: '早点还清', value: 'payoff' },
          ]}
        />
      }
    >
      {/* ==================== 模式 A：比较方案 ==================== */}
      {tab === 'compare' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <MortgageFieldLabel label="准备哪天提前还" required />
              <DatePicker
                data-testid="sim-compare-date"
                className="w-full"
                value={parseDayjsValue(simDate)}
                onChange={d => setSimDate(d ? d.format('YYYY-MM-DD') : '')}
                format="YYYY-MM-DD"
                placeholder="选择日期"
                status={dateError ? 'error' : undefined}
              />
              {dateError ? (
                <div className="mortgage-field-error" role="alert">
                  {dateError}
                </div>
              ) : null}
            </div>

            <div>
              <MortgageFieldLabel label="准备提前还本金" required />
              <MaskedAmountInput
                testId="sim-compare-amount"
                value={budgetWan}
                onChange={setBudgetWan}
                min={0.000001}
                max={maxBudgetWan}
                step={1}
                precision={6}
                suffix="万元"
                placeholder="输入金额（万元）"
                ariaLabel="准备提前还本金（万元）"
                status={budgetError ? 'error' : undefined}
              />
              {budgetError ? (
                <div className="mortgage-field-error" role="alert">
                  {budgetError}
                </div>
              ) : null}
            </div>

            {plan.loanMode === 'combo' ? (
              <div>
                <MortgageFieldLabel
                  label="组合贷分配策略"
                  tooltip="按提前还款日当天的有效执行利率排序；若先还的一笔已结清，剩余预算将自动顺延抵扣另一笔"
                />
                <Select
                  data-testid="sim-compare-alloc"
                  className="w-full"
                  value={allocMode}
                  onChange={v => setAllocMode(v as CompareAllocMode)}
                  options={[
                    {
                      label: '优先还该日利率较高的一笔（推荐）',
                      value: 'high_rate',
                    },
                    { label: '优先还公积金', value: 'provident_first' },
                    { label: '自定义拆分', value: 'custom' },
                  ]}
                />
              </div>
            ) : null}
          </div>

          {plan.loanMode === 'combo' &&
          allocMode === 'custom' &&
          budgetWan !== null &&
          budgetWan > 0 ? (
            !visible ? (
              <div
                data-testid="custom-split-masked"
                className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs text-slate-500"
              >
                自定义拆分明细已隐藏（{MASKED_AMOUNT}），点击页头眼睛按钮恢复明文后可调整。
              </div>
            ) : (
              <div className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
                  <span>
                    自定义拆分：商业贷款{' '}
                    <strong>
                      {formatCny(round2(effectiveCustomCommWan * 10000))}
                    </strong>{' '}
                    + 公积金{' '}
                    <strong>
                      {formatCny(round2(effectiveCustomFundWan * 10000))}
                    </strong>
                  </span>
                  <span>合计 {formatCny(round2(budgetWan * 10000))}</span>
                </div>
                <Slider
                  min={0}
                  max={Math.max(1, Math.round(budgetWan * 1_000_000))}
                  step={1}
                  value={Math.round(effectiveCustomCommWan * 1_000_000)}
                  onChange={cents => setCustomCommWan(cents / 1_000_000)}
                  tooltip={{
                    formatter: cents =>
                      cents !== undefined ? `商贷 ${formatCny(cents / 100)}` : '',
                  }}
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <span className="mb-1 block text-[11px] text-slate-500">
                      商贷分配（万元，支持分精度）
                    </span>
                    <MaskedAmountInput
                      testId="sim-custom-comm-wan"
                      value={effectiveCustomCommWan}
                      onChange={v =>
                        setCustomCommWan(
                          v === null
                            ? 0
                            : Math.min(budgetWan, Math.max(0, v))
                        )
                      }
                      min={0}
                      max={budgetWan}
                      step={0.5}
                      precision={6}
                      suffix="万元"
                      ariaLabel="商贷自定义拆分金额（万元）"
                    />
                  </div>
                  <div>
                    <span className="mb-1 block text-[11px] text-slate-500">
                      公积金分配（万元，自动联动）
                    </span>
                    <MaskedAmountInput
                      testId="sim-custom-fund-wan"
                      value={effectiveCustomFundWan}
                      onChange={v => {
                        const clampedFund =
                          v === null
                            ? 0
                            : Math.min(budgetWan, Math.max(0, v));
                        setCustomCommWan(
                          yuanToExactWan(
                            round2(Math.max(0, (budgetWan - clampedFund) * 10000))
                          )
                        );
                      }}
                      min={0}
                      max={budgetWan}
                      step={0.5}
                      precision={6}
                      suffix="万元"
                      ariaLabel="公积金自定义拆分金额（万元）"
                    />
                  </div>
                </div>
              </div>
            )
          ) : null}

          {compareResult && !compareResult.ok ? (
            <Alert
              type="warning"
              showIcon
              message={maskInlineCny(compareResult.error, visible)}
            />
          ) : compareResult && compareResult.ok ? (
            <>
              {compareResult.alloc.overflowNote ? (
                <Alert
                  type="info"
                  showIcon
                  message={maskInlineCny(compareResult.alloc.overflowNote, visible)}
                />
              ) : null}

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 tabular-nums">
                <span>
                  本次还本：
                  <strong className="text-slate-800">
                    <FamilyAmountText amount={compareResult.totalPrincipal} />
                  </strong>
                  {plan.loanMode === 'combo'
                    ? `（商贷 ${formatCny(compareResult.alloc.commYuan, { visible })} + 公积金 ${formatCny(compareResult.alloc.fundYuan, { visible })}）`
                    : ''}
                </span>
                <span>
                  结清应计利息：
                  <strong className="text-slate-800">
                    <FamilyAmountText amount={compareResult.settleInterest} />
                  </strong>
                </span>
                <span>
                  预计实扣：
                  <strong className="text-indigo-600">
                    <FamilyAmountText amount={compareResult.actualCashOut} />
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                {/* 方案 1：不提前还 */}
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-semibold text-slate-700">不提前还</span>
                    <Tag className="m-0">当前基准</Tag>
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatYMCN(compareResult.refYM)} 合计月供
                  </div>
                  <div className="my-1 text-2xl font-bold text-slate-800 tabular-nums">
                    <FamilyAmountText amount={compareResult.baseMonthly} />
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-slate-500">
                    <div>预计还清：{formatYMCN(compareResult.basePayoffYM)}</div>
                    <div>节省利息：{formatCny(0, { visible })}</div>
                  </div>
                </div>

                {/* 方案 2：减少月供 */}
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/20 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-semibold text-indigo-900">减少月供</span>
                    <Tag color="geekblue" className="m-0">
                      月供减负
                    </Tag>
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatYMCN(compareResult.refYM)} 合计月供
                  </div>
                  <div
                    data-testid="compare-reduce-monthly"
                    className="my-1 text-2xl font-bold text-indigo-600 tabular-nums"
                  >
                    <FamilyAmountText amount={compareResult.reduceMonthly} />
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-slate-600">
                    <div>
                      每月少还：
                      <strong className="text-indigo-600">
                        <FamilyAmountText
                          amount={round2(
                            Math.max(
                              0,
                              compareResult.baseMonthly -
                                compareResult.reduceMonthly
                            )
                          )}
                        />
                      </strong>
                    </div>
                    <div>
                      预计还清：{formatYMCN(compareResult.reducePayoffYM)}
                      {compareResult.reducePaidOffOnDay ? (
                        <span className="ml-1 text-emerald-700">
                          （当日结清 ·{' '}
                          {formatSavedTerm(
                            compareResult.basePayoffYM,
                            compareResult.reducePayoffYM
                          )}
                          ）
                        </span>
                      ) : null}
                    </div>
                    <div>
                      <SignedInterestDelta
                        savedYuan={compareResult.reduceSavedInterest}
                      />
                    </div>
                  </div>
                  <Button
                    block
                    size="small"
                    className="mt-3"
                    data-testid="adopt-compare-reduce"
                    onClick={() =>
                      onAdopt(
                        buildAdoptItems(
                          simDate,
                          compareResult.alloc.commYuan,
                          compareResult.alloc.fundYuan,
                          'reduce_payment'
                        ),
                        '减少月供方案'
                      )
                    }
                  >
                    采用此方案
                  </Button>
                </div>

                {/* 方案 3：缩短期限 */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/20 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-semibold text-emerald-900">缩短期限</span>
                    {compareResult.shortenSavedInterest >
                    compareResult.reduceSavedInterest + 1 ? (
                      <Tag color="success" className="m-0">
                        更省息
                      </Tag>
                    ) : (
                      <Tag color="green" className="m-0">
                        早点还清
                      </Tag>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatYMCN(compareResult.refYM)} 合计月供
                  </div>
                  <div className="my-1 text-2xl font-bold text-emerald-700 tabular-nums">
                    <FamilyAmountText amount={compareResult.shortenMonthly} />
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-slate-600">
                    <div>
                      预计还清：
                      <strong>{formatYMCN(compareResult.shortenPayoffYM)}</strong>
                      <span className="ml-1 text-emerald-700">
                        （
                        {compareResult.shortenPaidOffOnDay ? '当日结清 · ' : ''}
                        {formatSavedTerm(
                          compareResult.basePayoffYM,
                          compareResult.shortenPayoffYM
                        )}
                        ）
                      </span>
                    </div>
                    <div>
                      <SignedInterestDelta
                        savedYuan={compareResult.shortenSavedInterest}
                        strongClass="text-emerald-700"
                      />
                    </div>
                    {compareResult.shortenSavedInterest >
                    compareResult.reduceSavedInterest + 1 ? (
                      <div className="text-emerald-700">
                        比减月供多省{' '}
                        <FamilyAmountText
                          amount={round2(
                            compareResult.shortenSavedInterest -
                              compareResult.reduceSavedInterest
                          )}
                        />
                      </div>
                    ) : null}
                  </div>
                  <Button
                    block
                    type="primary"
                    size="small"
                    className="mt-3"
                    data-testid="adopt-compare-shorten"
                    onClick={() =>
                      onAdopt(
                        buildAdoptItems(
                          simDate,
                          compareResult.alloc.commYuan,
                          compareResult.alloc.fundYuan,
                          'shorten_term'
                        ),
                        '缩短期限方案'
                      )
                    }
                  >
                    采用此方案
                  </Button>
                </div>
              </div>

              <MortgageComparisonChart
                prepayDate={simDate}
                basePortfolio={basePortfolio}
                reducePortfolio={compareResult.reducePortfolio}
                shortenPortfolio={compareResult.shortenPortfolio}
                baseRows={compareResult.baseRows}
                reduceRows={compareResult.reduceRows}
                shortenRows={compareResult.shortenRows}
              />
            </>
          ) : null}
        </div>
      ) : null}

      {/* ==================== 模式 B：降低月供（按每月少还金额倒算） ==================== */}
      {tab === 'reduce' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <MortgageFieldLabel label="提前还款日期" required />
              <DatePicker
                data-testid="sim-reduce-date"
                className="w-full"
                value={parseDayjsValue(simDate)}
                onChange={d => setSimDate(d ? d.format('YYYY-MM-DD') : '')}
                format="YYYY-MM-DD"
                placeholder="选择日期"
                status={dateError ? 'error' : undefined}
              />
              {dateError ? (
                <div className="mortgage-field-error" role="alert">
                  {dateError}
                </div>
              ) : null}
            </div>

            <div>
              <MortgageFieldLabel
                label="每月少还金额"
                required
                tooltip="填写希望每月比当前基准少还多少钱（支持精确到分）；系统自动换算参考月目标月供并反推所需提前还本金"
              />
              <MaskedAmountInput
                testId="sim-reduce-delta"
                value={reduceDeltaYuan}
                onChange={setReduceDeltaYuan}
                min={0.01}
                step={100}
                precision={2}
                suffix="元/月"
                placeholder="例如 1000"
                ariaLabel="每月少还金额（元/月）"
                status={reduceDeltaError ? 'error' : undefined}
              />
              {reduceDeltaError ? (
                <div className="mortgage-field-error" role="alert">
                  {reduceDeltaError}
                </div>
              ) : reduceRefInfo && reduceTargetMonthly !== null ? (
                <div
                  data-testid="reduce-target-preview"
                  className="mt-1 text-xs text-slate-500 tabular-nums"
                >
                  {formatYMCN(reduceRefInfo.refYM)} 基准{' '}
                  {formatCny(reduceRefInfo.baseTotalInRef, { visible })} → 降至{' '}
                  <strong className="text-indigo-600">
                    {formatCny(Math.max(0, reduceTargetMonthly), { visible })}
                  </strong>
                </div>
              ) : null}
            </div>

            {plan.loanMode === 'combo' ? (
              <div>
                <MortgageFieldLabel
                  label="组合贷还本顺序"
                  tooltip="按提前还款日当天的执行利率决定先后顺序；若第一笔还清仍未达到降幅目标，自动顺延抵扣第二笔"
                />
                <Select
                  className="w-full"
                  value={reverseOrder}
                  onChange={v => setReverseOrder(v as ReverseOrderMode)}
                  options={[
                    {
                      label: '优先还该日利率较高的一笔（推荐）',
                      value: 'high_rate',
                    },
                    { label: '优先还公积金', value: 'provident_first' },
                    { label: '仅还商业贷款', value: 'commercial_only' },
                    { label: '仅还公积金贷款', value: 'provident_only' },
                  ]}
                />
              </div>
            ) : null}
          </div>

          {reduceResult?.error ? (
            <Alert
              type="warning"
              showIcon
              message={maskInlineCny(reduceResult.error, visible)}
            />
          ) : reduceResult ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/25 p-4">
                <div className="text-xs text-slate-500">精确测算需提前还本金</div>
                <div
                  data-testid="reverse-reduce-exact-principal"
                  className="my-1 text-3xl font-bold text-indigo-600 tabular-nums"
                >
                  <FamilyAmountText amount={reduceResult.totalExactYuan} />
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                  {plan.loanMode === 'combo' ? (
                    <span>
                      商贷 {formatCny(reduceResult.commYuan, { visible })}
                      {reduceResult.commCleared ? '（已结清）' : ''} · 公积金{' '}
                      {formatCny(reduceResult.fundYuan, { visible })}
                      {reduceResult.fundCleared ? '（已结清）' : ''}
                    </span>
                  ) : null}
                  <span>
                    结清应计利息{' '}
                    {formatCny(reduceResult.settleInterest, { visible })}
                  </span>
                  <span>
                    预计实扣{' '}
                    <strong>
                      {formatCny(reduceResult.actualCashOut, { visible })}
                    </strong>
                  </span>
                  <span>
                    {formatYMCN(reduceResult.refYM)} 月供降至{' '}
                    <strong className="text-indigo-600">
                      {formatCny(reduceResult.exactMonthly, { visible })}
                    </strong>
                  </span>
                  <SignedInterestDelta
                    savedYuan={reduceResult.exactInterestSaved}
                  />
                </div>
                {reduceResult.hasEqualPrincipal ? (
                  <div className="mt-2 text-xs text-slate-500">
                    含等额本金轨道：参考月达标后，后续各期月供还将逐月自然递减。
                  </div>
                ) : null}

                <div className="mt-3 rounded-lg border border-indigo-100 bg-white px-3.5 py-2.5 text-xs text-slate-600">
                  <div className="font-semibold text-slate-800">
                    银行万元起还建议：
                    {formatWanExactText(reduceResult.roundedTotalYuan, visible)}
                  </div>
                  <div className="mt-1 tabular-nums">
                    {plan.loanMode === 'combo'
                      ? `商贷 ${formatWanExactText(reduceResult.roundedCommYuan, visible)} + 公积金 ${formatWanExactText(reduceResult.roundedFundYuan, visible)} · `
                      : ''}
                    预计实扣{' '}
                    {formatCny(reduceResult.roundedCashOut, { visible })} ·{' '}
                    {formatYMCN(reduceResult.refYM)} 月供降至{' '}
                    <strong className="text-indigo-600">
                      {formatCny(reduceResult.roundedMonthly, { visible })}
                    </strong>
                  </div>
                </div>

                <Space className="mt-3" wrap>
                  <Button
                    type="primary"
                    size="small"
                    data-testid="adopt-reverse-reduce-exact"
                    onClick={() =>
                      onAdopt(
                        buildAdoptItems(
                          simDate,
                          reduceResult.commYuan,
                          reduceResult.fundYuan,
                          'reduce_payment'
                        ),
                        '降低月供（精确）方案'
                      )
                    }
                  >
                    采用精确方案
                  </Button>
                  <Button
                    size="small"
                    data-testid="adopt-reverse-reduce"
                    onClick={() =>
                      onAdopt(
                        buildAdoptItems(
                          simDate,
                          reduceResult.roundedCommYuan,
                          reduceResult.roundedFundYuan,
                          'reduce_payment'
                        ),
                        '降低月供（万元建议）方案'
                      )
                    }
                  >
                    采用万元建议方案
                  </Button>
                  <Button
                    size="small"
                    data-testid="transfer-reduce-to-compare"
                    onClick={() =>
                      transferToCompare(
                        reduceResult.commYuan,
                        reduceResult.fundYuan
                      )
                    }
                  >
                    转到比较方案查看曲线
                  </Button>
                </Space>
              </div>

              {quickTierRows.length > 0 ? (
                <div>
                  <div className="mb-2 text-xs font-semibold text-slate-600">
                    不同月供降幅速查
                  </div>
                  {!visible ? (
                    <div
                      data-testid="quick-tier-masked"
                      className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs text-slate-500"
                    >
                      速查表金额与档位区间已隐藏（{MASKED_AMOUNT}），恢复明文后查看。
                    </div>
                  ) : (
                    <Table<QuickTierRow>
                      size="small"
                      pagination={false}
                      dataSource={quickTierRows}
                      columns={tierColumns}
                      scroll={{ x: 'max-content' }}
                    />
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* ==================== 模式 C：早点还清 ==================== */}
      {tab === 'payoff' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <MortgageFieldLabel label="提前还款日期" required />
              <DatePicker
                data-testid="sim-payoff-date"
                className="w-full"
                value={parseDayjsValue(simDate)}
                onChange={d => setSimDate(d ? d.format('YYYY-MM-DD') : '')}
                format="YYYY-MM-DD"
                placeholder="选择日期"
                status={dateError ? 'error' : undefined}
              />
              {dateError ? (
                <div className="mortgage-field-error" role="alert">
                  {dateError}
                </div>
              ) : null}
            </div>

            <div>
              <MortgageFieldLabel
                label="目标还清年月"
                required
                tooltip="保持原月供不变（缩短期限），反推需提前还多少本金可最迟于所选年月（含当月）结清"
              />
              <DatePicker
                picker="month"
                data-testid="sim-payoff-target-ym"
                className="w-full"
                value={parseDayjsValue(
                  targetPayoffYM ? `${targetPayoffYM}-01` : ''
                )}
                onChange={d => setTargetPayoffYM(d ? d.format('YYYY-MM') : '')}
                format="YYYY-MM"
                placeholder="选择年月"
                status={targetYMError ? 'error' : undefined}
              />
              {targetYMError ? (
                <div className="mortgage-field-error" role="alert">
                  {targetYMError}
                </div>
              ) : null}
            </div>

            {plan.loanMode === 'combo' ? (
              <div>
                <MortgageFieldLabel label="目标还清对象" />
                <Select
                  className="w-full"
                  value={payoffScope}
                  onChange={v => setPayoffScope(v as PayoffScopeMode)}
                  options={[
                    { label: '全部房贷', value: 'all' },
                    { label: '仅商业贷款', value: 'commercial' },
                    { label: '仅公积金贷款', value: 'provident' },
                  ]}
                />
              </div>
            ) : null}
          </div>

          {payoffResult?.error ? (
            <Alert
              type="warning"
              showIcon
              message={maskInlineCny(payoffResult.error, visible)}
            />
          ) : payoffResult ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/25 p-4">
              <div className="text-xs text-slate-500">
                为使「{payoffResult.scopeLabel}」最迟于{' '}
                {formatYMCN(targetPayoffYM)}（含当月）结清，精确需提前还本金
              </div>
              <div
                data-testid="reverse-payoff-exact-principal"
                className="my-1 text-3xl font-bold text-emerald-700 tabular-nums"
              >
                <FamilyAmountText amount={payoffResult.totalExactYuan} />
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                {plan.loanMode === 'combo' ? (
                  <span>
                    商贷 {formatCny(payoffResult.commYuan, { visible })} · 公积金{' '}
                    {formatCny(payoffResult.fundYuan, { visible })}
                  </span>
                ) : null}
                <span>
                  结清应计利息{' '}
                  {formatCny(payoffResult.settleInterest, { visible })}
                </span>
                <span>
                  预计实扣{' '}
                  <strong>
                    {formatCny(payoffResult.actualCashOut, { visible })}
                  </strong>
                </span>
                <span>
                  {payoffResult.scopeLabel}预计还清{' '}
                  <strong>{formatYMCN(payoffResult.scopeResultPayoffYM)}</strong>
                </span>
                {payoffResult.scopeTracks.length === 1 &&
                plan.loanMode === 'combo' ? (
                  <span>
                    全部房贷预计还清 {formatYMCN(payoffResult.allResultPayoffYM)}
                  </span>
                ) : null}
                <SignedInterestDelta
                  savedYuan={payoffResult.interestSaved}
                  strongClass="text-emerald-700"
                />
              </div>

              <div className="mt-3 rounded-lg border border-emerald-100 bg-white px-3.5 py-2.5 text-xs text-slate-600">
                <div className="font-semibold text-slate-800">
                  银行万元起还建议：
                  {formatWanExactText(payoffResult.roundedTotalYuan, visible)}
                </div>
                <div className="mt-1 tabular-nums">
                  {plan.loanMode === 'combo'
                    ? `商贷 ${formatWanExactText(payoffResult.roundedCommYuan, visible)} + 公积金 ${formatWanExactText(payoffResult.roundedFundYuan, visible)} · `
                    : ''}
                  预计实扣{' '}
                  {formatCny(payoffResult.roundedCashOut, { visible })} ·{' '}
                  {payoffResult.scopeLabel}预计{' '}
                  <strong className="text-emerald-700">
                    {formatYMCN(payoffResult.roundedScopePayoffYM)}
                  </strong>{' '}
                  还清
                </div>
              </div>

              <Space className="mt-3" wrap>
                <Button
                  type="primary"
                  size="small"
                  data-testid="adopt-reverse-payoff-exact"
                  onClick={() =>
                    onAdopt(
                      buildAdoptItems(
                        simDate,
                        payoffResult.commYuan,
                        payoffResult.fundYuan,
                        'shorten_term'
                      ),
                      '早点还清（精确）方案'
                    )
                  }
                >
                  采用精确方案
                </Button>
                <Button
                  size="small"
                  data-testid="adopt-reverse-payoff"
                  onClick={() =>
                    onAdopt(
                      buildAdoptItems(
                        simDate,
                        payoffResult.roundedCommYuan,
                        payoffResult.roundedFundYuan,
                        'shorten_term'
                      ),
                      '早点还清（万元建议）方案'
                    )
                  }
                >
                  采用万元建议方案
                </Button>
                <Button
                  size="small"
                  data-testid="transfer-payoff-to-compare"
                  onClick={() =>
                    transferToCompare(
                      payoffResult.commYuan,
                      payoffResult.fundYuan
                    )
                  }
                >
                  转到比较方案查看曲线
                </Button>
              </Space>
            </div>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
