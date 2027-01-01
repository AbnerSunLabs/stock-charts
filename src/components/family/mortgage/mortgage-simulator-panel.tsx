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
  AppliedMortgageSimulation,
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
  MaskedAmountInput,
  MortgageFieldLabel,
  parseDayjsValue,
  yuanToExactWan,
} from './mortgage-field-controls';

type SimTab = 'compare' | 'reduce' | 'payoff';

type CommittedSimInput =
  | {
      tab: 'compare';
      simDate: string;
      budgetWan: number;
      allocMode: CompareAllocMode;
      customCommWan: number;
    }
  | {
      tab: 'reduce';
      simDate: string;
      reduceDeltaYuan: number;
      reverseOrder: ReverseOrderMode;
    }
  | {
      tab: 'payoff';
      simDate: string;
      targetPayoffYM: string;
      payoffScope: PayoffScopeMode;
    };

interface MortgageSimulatorPanelProps {
  plan: FamilyMortgagePlanPayload;
  basePortfolio: PortfolioSimulation;
  baseSnapshot: PortfolioSnapshot;
  todayDate: string;
  resetCounter?: number;
  appliedSimulation?: AppliedMortgageSimulation | null;
  onApplySimulation?: (sim: AppliedMortgageSimulation) => void;
  onClearSimulation?: () => void;
}

interface QuickTierRow {
  key: number;
  deltaYuan: number;
  targetMonthly: number;
  exactPrincipalYuan: number | null;
  errorText?: string;
}

/** 格式化提前还月数差（如「提前 5 年 3 个月」）。 */
function formatSavedTerm(baseYM: string | null, nextYM: string | null): string {
  if (!baseYM || !nextYM) return '—';
  const diff = monthsDiff(nextYM, baseYM);
  if (diff <= 0) return '期限不变';
  const y = Math.floor(diff / 12);
  const m = diff % 12;
  return `提前 ${y > 0 ? `${y} 年` : ''}${y > 0 && m > 0 ? ' ' : ''}${m > 0 ? `${m} 个月` : ''}`;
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

/** 右侧提前还款测算工作台（支持手动确认生成/清空测算，并联动下方逐期还款明细）。 */
export function MortgageSimulatorPanel({
  plan,
  basePortfolio,
  baseSnapshot,
  todayDate,
  resetCounter = 0,
  appliedSimulation = null,
  onApplySimulation,
  onClearSimulation,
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
  const [committed, setCommitted] = useState<CommittedSimInput | null>(null);
  const [compareScheduleStrategy, setCompareScheduleStrategy] =
    useState<PrepaymentStrategy>('reduce_payment');

  // 云端重读时清空已确认测算态，避免沿用旧方案结果
  useEffect(() => {
    if (resetCounter > 0) {
      setCommitted(null);
    }
  }, [resetCounter]);

  // 同步外部明细表切换的「比较方案」预览策略
  useEffect(() => {
    if (appliedSimulation?.sourceTab === 'compare') {
      setCompareScheduleStrategy(appliedSimulation.strategy);
    }
  }, [appliedSimulation]);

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

  /** 转场到「比较方案」并保留分精度逐轨金额，同时立即生成比较测算并同步明细。 */
  const transferToCompare = (
    commYuan: number,
    fundYuan: number,
    preferredStrategy: PrepaymentStrategy
  ) => {
    const totalWan = yuanToExactWan(round2(commYuan + fundYuan));
    const commWan = yuanToExactWan(round2(commYuan));
    const nextAllocMode: CompareAllocMode =
      plan.loanMode === 'combo' ? 'custom' : 'high_rate';
    setBudgetWan(totalWan);
    if (plan.loanMode === 'combo') {
      setAllocMode('custom');
      setCustomCommWan(commWan);
    }
    setCompareScheduleStrategy(preferredStrategy);
    setTab('compare');
    if (isValidISODate(simDate) && totalWan > 0) {
      setCommitted({
        tab: 'compare',
        simDate,
        budgetWan: totalWan,
        allocMode: nextAllocMode,
        customCommWan: commWan,
      });
    }
  };

  // ==================== 模式 A：比较方案（仅已确认生成 compare 测算时计算） ====================
  const committedCompare =
    committed && committed.tab === 'compare' ? committed : null;

  const compareResult = useMemo(() => {
    if (!committedCompare) return null;
    const budgetYuan = round2(committedCompare.budgetWan * 10000);
    const activeAllocMode: CompareAllocMode =
      plan.loanMode === 'combo' ? committedCompare.allocMode : 'high_rate';
    const alloc = allocatePrepayBudget(
      plan.loanMode,
      basePortfolio,
      committedCompare.simDate,
      budgetYuan,
      activeAllocMode,
      committedCompare.customCommWan,
      true
    );
    if (alloc.error) return { ok: false, error: alloc.error } as const;

    const makeExtra = (strategy: PrepaymentStrategy): MortgagePrepayment[] => {
      const list: MortgagePrepayment[] = [];
      if (alloc.commYuan > 0.005) {
        list.push({
          id: `__sim_cmp_${strategy}_c`,
          track: 'commercial',
          date: committedCompare.simDate,
          amountWan: alloc.commYuan / 10000,
          strategy,
          source: 'planned',
        });
      }
      if (alloc.fundYuan > 0.005) {
        list.push({
          id: `__sim_cmp_${strategy}_f`,
          track: 'provident',
          date: committedCompare.simDate,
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
    const refYM = getReferenceComparisonYM(
      basePortfolio,
      committedCompare.simDate,
      allScope
    );

    const monthlyOf = (p: PortfolioSimulation) =>
      round2(
        getTrackRegularPaymentInYM(p.commSim, refYM) +
          getTrackRegularPaymentInYM(p.fundSim, refYM)
      );

    const baseSnapAt = getPortfolioSnapshot(
      basePortfolio,
      committedCompare.simDate
    );
    const reduceSnapAt = getPortfolioSnapshot(
      reducePort,
      committedCompare.simDate
    );
    const shortenSnapAt = getPortfolioSnapshot(
      shortenPort,
      committedCompare.simDate
    );
    const settleInterest = getExtraSettleInterest(
      reducePort,
      extraReduce.map(x => x.id)
    );
    const totalPrincipal = round2(alloc.commYuan + alloc.fundYuan);

    return {
      ok: true,
      simDate: committedCompare.simDate,
      alloc,
      refYM,
      simYM: ymKey(committedCompare.simDate),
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
  }, [committedCompare, plan, basePortfolio, todayDate, allScope]);

  // ==================== 模式 B：降低月供（实时预览参考目标，确认后生成测算） ====================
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

  const committedReduce =
    committed && committed.tab === 'reduce' ? committed : null;

  const committedReduceRefInfo = useMemo(() => {
    if (!committedReduce) return null;
    const refYM = getReferenceComparisonYM(
      basePortfolio,
      committedReduce.simDate,
      allScope
    );
    const baseTotalInRef = round2(
      getTrackRegularPaymentInYM(basePortfolio.commSim, refYM) +
        getTrackRegularPaymentInYM(basePortfolio.fundSim, refYM)
    );
    return { refYM, baseTotalInRef };
  }, [committedReduce, basePortfolio, allScope]);

  const reduceResult = useMemo(() => {
    if (!committedReduce || !committedReduceRefInfo) return null;
    const activeOrder: ReverseOrderMode =
      plan.loanMode === 'combo' ? committedReduce.reverseOrder : 'high_rate';
    const targetMonthly = round2(
      committedReduceRefInfo.baseTotalInRef - committedReduce.reduceDeltaYuan
    );
    return solveReverseReduceMonthly(
      plan,
      basePortfolio,
      committedReduce.simDate,
      targetMonthly,
      activeOrder,
      true
    );
  }, [committedReduce, committedReduceRefInfo, plan, basePortfolio]);

  const quickTierRows = useMemo<QuickTierRow[]>(() => {
    if (
      !committedReduce ||
      !committedReduceRefInfo ||
      committedReduceRefInfo.baseTotalInRef <= 0.005
    ) {
      return [];
    }
    const activeOrder: ReverseOrderMode =
      plan.loanMode === 'combo' ? committedReduce.reverseOrder : 'high_rate';
    return [500, 1000, 1500, 2000].map(delta => {
      const target = round2(committedReduceRefInfo.baseTotalInRef - delta);
      if (target < 0) {
        return {
          key: delta,
          deltaYuan: delta,
          targetMonthly: 0,
          exactPrincipalYuan: null,
          errorText: '超过基准月供',
        };
      }
      const res = solveReverseReduceMonthly(
        plan,
        basePortfolio,
        committedReduce.simDate,
        target,
        activeOrder,
        true
      );
      if (res.error) {
        return {
          key: delta,
          deltaYuan: delta,
          targetMonthly: target,
          exactPrincipalYuan: null,
          errorText: '超出所选范围上限',
        };
      }
      return {
        key: delta,
        deltaYuan: delta,
        targetMonthly: target,
        exactPrincipalYuan: res.totalExactYuan,
      };
    });
  }, [committedReduce, committedReduceRefInfo, plan, basePortfolio]);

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
  ];

  // ==================== 模式 C：早点还清（确认后生成测算） ====================
  const targetYMError = !isValidYM(targetPayoffYM) ? '请选择目标还清年月' : null;
  const committedPayoff =
    committed && committed.tab === 'payoff' ? committed : null;

  const payoffResult = useMemo(() => {
    if (!committedPayoff) return null;
    const activeScope: PayoffScopeMode =
      plan.loanMode === 'combo' ? committedPayoff.payoffScope : 'all';
    return solveReverseEarlyPayoff(
      plan,
      basePortfolio,
      committedPayoff.simDate,
      committedPayoff.targetPayoffYM,
      activeScope
    );
  }, [committedPayoff, plan, basePortfolio]);

  // 将当前已确认测算结果同步到父组件，驱动「逐期还款明细」叠加或清除测算数据
  useEffect(() => {
    if (!committed) {
      onClearSimulation?.();
      return;
    }
    if (committed.tab === 'compare') {
      if (compareResult?.ok) {
        onApplySimulation?.({
          sourceTab: 'compare',
          date: committed.simDate,
          strategy: compareScheduleStrategy,
          commYuan: compareResult.alloc.commYuan,
          fundYuan: compareResult.alloc.fundYuan,
        });
      } else {
        onClearSimulation?.();
      }
      return;
    }
    if (committed.tab === 'reduce') {
      if (reduceResult && !reduceResult.error) {
        onApplySimulation?.({
          sourceTab: 'reduce',
          date: committed.simDate,
          strategy: 'reduce_payment',
          commYuan: reduceResult.commYuan,
          fundYuan: reduceResult.fundYuan,
        });
      } else {
        onClearSimulation?.();
      }
      return;
    }
    if (payoffResult && !payoffResult.error) {
      onApplySimulation?.({
        sourceTab: 'payoff',
        date: committed.simDate,
        strategy: 'shorten_term',
        commYuan: payoffResult.commYuan,
        fundYuan: payoffResult.fundYuan,
      });
    } else {
      onClearSimulation?.();
    }
  }, [
    committed,
    compareResult,
    compareScheduleStrategy,
    reduceResult,
    payoffResult,
    onApplySimulation,
    onClearSimulation,
  ]);

  const currentTabInvalid =
    tab === 'compare'
      ? Boolean(dateError || budgetError || budgetWan === null)
      : tab === 'reduce'
        ? Boolean(dateError || reduceDeltaError || reduceDeltaYuan === null)
        : Boolean(dateError || targetYMError);

  const isCommittedDirty = useMemo(() => {
    if (!committed || committed.tab !== tab) return false;
    if (committed.tab === 'compare') {
      return (
        committed.simDate !== simDate ||
        committed.budgetWan !== budgetWan ||
        committed.allocMode !== allocMode ||
        (allocMode === 'custom' &&
          committed.customCommWan !== effectiveCustomCommWan)
      );
    }
    if (committed.tab === 'reduce') {
      return (
        committed.simDate !== simDate ||
        committed.reduceDeltaYuan !== reduceDeltaYuan ||
        committed.reverseOrder !== reverseOrder
      );
    }
    return (
      committed.simDate !== simDate ||
      committed.targetPayoffYM !== targetPayoffYM ||
      committed.payoffScope !== payoffScope
    );
  }, [
    committed,
    tab,
    simDate,
    budgetWan,
    allocMode,
    effectiveCustomCommWan,
    reduceDeltaYuan,
    reverseOrder,
    targetPayoffYM,
    payoffScope,
  ]);

  const handleConfirmSim = () => {
    if (currentTabInvalid) return;
    if (tab === 'compare' && budgetWan !== null) {
      setCommitted({
        tab: 'compare',
        simDate,
        budgetWan,
        allocMode: plan.loanMode === 'combo' ? allocMode : 'high_rate',
        customCommWan: effectiveCustomCommWan,
      });
      return;
    }
    if (tab === 'reduce' && reduceDeltaYuan !== null) {
      setCommitted({
        tab: 'reduce',
        simDate,
        reduceDeltaYuan,
        reverseOrder: plan.loanMode === 'combo' ? reverseOrder : 'high_rate',
      });
      return;
    }
    setCommitted({
      tab: 'payoff',
      simDate,
      targetPayoffYM,
      payoffScope: plan.loanMode === 'combo' ? payoffScope : 'all',
    });
  };

  const handleClearSim = () => {
    setCommitted(null);
    onClearSimulation?.();
  };

  const renderSimActions = () => (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
      <div className="text-xs text-slate-400">
        {isCommittedDirty ? (
          <span className="font-medium text-amber-600">
            参数已修改，点击「开始测算」更新测算结果与逐期明细
          </span>
        ) : committed && committed.tab === tab ? (
          <span>测算结果已同步至下方「逐期还款明细」</span>
        ) : (
          <span>填写参数后点击「开始测算」查看结果并联动逐期明细</span>
        )}
      </div>
      <Space size={8}>
        <Button
          data-testid="sim-clear-btn"
          className="family-finance-secondary-action family-finance-action--secondary"
          disabled={!committed && !appliedSimulation}
          onClick={handleClearSim}
        >
          清空测算
        </Button>
        <Button
          type="primary"
          data-testid="sim-confirm-btn"
          className="family-finance-primary-action family-finance-action--primary"
          disabled={currentTabInvalid}
          onClick={handleConfirmSim}
        >
          开始测算
        </Button>
      </Space>
    </div>
  );

  if (baseSnapshot.isPaidOff) {
    const contractPrincipal =
      (baseSnapshot.comm?.contractPrincipal ?? 0) +
      (baseSnapshot.fund?.contractPrincipal ?? 0);
    return (
      <Card className="family-finance-section-card" title="提前还款测算">
        <Alert
          type="info"
          showIcon
          message={
            contractPrincipal <= 0.005
              ? '当前暂无待还房贷，无需测算提前还款'
              : '当前房贷已全部还清，无需再测算提前还款'
          }
        />
      </Card>
    );
  }

  return (
    <Card
      className="family-finance-section-card"
      title={
        <div className="text-base font-semibold text-slate-800">提前还款测算</div>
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
              <MortgageFieldLabel label="提前还款日期" required />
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
              <MortgageFieldLabel label="提前还本金额" required />
              <MaskedAmountInput
                testId="sim-compare-amount"
                value={budgetWan}
                onChange={setBudgetWan}
                min={0.000001}
                max={maxBudgetWan}
                step={1}
                suffix="万元"
                placeholder="输入金额（万元）"
                ariaLabel="提前还本金额（万元）"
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
                    { label: '优先还公积金贷款', value: 'provident_first' },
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
                    自定义拆分：商贷{' '}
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
                      商贷分配（万元，精确到分）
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
                      suffix="万元"
                      ariaLabel="公积金自定义拆分金额（万元）"
                    />
                  </div>
                </div>
              </div>
            )
          ) : null}

          {renderSimActions()}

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
                  当日应计利息：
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
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setCompareScheduleStrategy('reduce_payment')}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setCompareScheduleStrategy('reduce_payment');
                    }
                  }}
                  className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                    compareScheduleStrategy === 'reduce_payment'
                      ? 'border-indigo-400 bg-indigo-50/35 ring-1 ring-indigo-300'
                      : 'border-indigo-200 bg-indigo-50/20 hover:border-indigo-300'
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-semibold text-indigo-900">减少月供</span>
                    <Space size={4}>
                      {compareScheduleStrategy === 'reduce_payment' ? (
                        <Tag color="processing" className="m-0">
                          明细联动
                        </Tag>
                      ) : null}
                      <Tag color="geekblue" className="m-0">
                        月供减负
                      </Tag>
                    </Space>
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
                </div>

                {/* 方案 3：缩短期限 */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setCompareScheduleStrategy('shorten_term')}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setCompareScheduleStrategy('shorten_term');
                    }
                  }}
                  className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                    compareScheduleStrategy === 'shorten_term'
                      ? 'border-emerald-400 bg-emerald-50/35 ring-1 ring-emerald-300'
                      : 'border-emerald-200 bg-emerald-50/20 hover:border-emerald-300'
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-900">缩短期限</span>
                    <Space size={4}>
                      {compareScheduleStrategy === 'shorten_term' ? (
                        <Tag color="processing" className="m-0">
                          明细联动
                        </Tag>
                      ) : null}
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
                    </Space>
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
                        比「减少月供」多省{' '}
                        <FamilyAmountText
                          amount={round2(
                            compareResult.shortenSavedInterest -
                              compareResult.reduceSavedInterest
                          )}
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>

              <MortgageComparisonChart
                prepayDate={compareResult.simDate}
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
                    { label: '优先还公积金贷款', value: 'provident_first' },
                    { label: '仅还商业贷款', value: 'commercial_only' },
                    { label: '仅还公积金贷款', value: 'provident_only' },
                  ]}
                />
              </div>
            ) : null}
          </div>

          {renderSimActions()}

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
                    当日应计利息{' '}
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
                    包含等额本金贷款：达到目标月供后，后续各期月供还将逐月递减。
                  </div>
                ) : null}

                <Space className="mt-3" wrap>
                  <Button
                    size="small"
                    data-testid="transfer-reduce-to-compare"
                    onClick={() =>
                      transferToCompare(
                        reduceResult.commYuan,
                        reduceResult.fundYuan,
                        'reduce_payment'
                      )
                    }
                  >
                    带入「比较方案」对比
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

          {renderSimActions()}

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
                {formatYMCN(committedPayoff?.targetPayoffYM ?? targetPayoffYM)}
                （含当月）结清，精确需提前还本金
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
                  当日应计利息{' '}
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

              <Space className="mt-3" wrap>
                <Button
                  size="small"
                  data-testid="transfer-payoff-to-compare"
                  onClick={() =>
                    transferToCompare(
                      payoffResult.commYuan,
                      payoffResult.fundYuan,
                      'shorten_term'
                    )
                  }
                >
                  带入「比较方案」对比
                </Button>
              </Space>
            </div>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
