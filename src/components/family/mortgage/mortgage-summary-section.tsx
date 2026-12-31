'use client';

import { Card, Progress, Tag } from 'antd';
import type {
  LoanMode,
  PortfolioSimulation,
  PortfolioSnapshot,
} from '@/types/family-mortgage';
import { formatCny } from '@/lib/family-finance/format';
import { formatYMCN, monthsDiff, ymKey } from '@/lib/family-finance/mortgage-date';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyAmountText } from '@/components/family/family-amount-text';
import { formatWanExactText } from './mortgage-field-controls';

interface MortgageSummarySectionProps {
  loanMode: LoanMode;
  portfolio: PortfolioSimulation;
  snapshot: PortfolioSnapshot;
  todayDate: string;
}

/** 构造「本月合计月供」卡片的拆解副说明。 */
function buildMonthlyHint(
  loanMode: LoanMode,
  snapshot: PortfolioSnapshot,
  visible: boolean
): string {
  if (snapshot.isPaidOff) return '房贷已全部结清，后续无需再还月供';
  if (snapshot.totalMonthly <= 0.005) {
    const nextDates = [
      snapshot.comm?.nextPaymentDate
        ? `商贷 ${snapshot.comm.nextPaymentDate}（${formatCny(snapshot.comm.nextPaymentAmount, { visible })}）`
        : '',
      snapshot.fund?.nextPaymentDate
        ? `公积金 ${snapshot.fund.nextPaymentDate}（${formatCny(snapshot.fund.nextPaymentAmount, { visible })}）`
        : '',
    ].filter(Boolean);
    return nextDates.length
      ? `本月无常规扣款 · 下次扣款：${nextDates.join('；')}`
      : '本月无常规扣款';
  }
  if (loanMode === 'combo') {
    return `商贷 ${formatCny(snapshot.comm?.displayMonthly ?? 0, { visible })} + 公积金 ${formatCny(snapshot.fund?.displayMonthly ?? 0, { visible })}`;
  }
  const active = loanMode === 'commercial' ? snapshot.comm : snapshot.fund;
  return active?.nextPaymentDate
    ? `下次扣款日 ${active.nextPaymentDate}`
    : '本月为最后一期常规扣款';
}

/** 构造「当前剩余本金」卡片的拆解副说明。 */
function buildRemainingHint(
  loanMode: LoanMode,
  snapshot: PortfolioSnapshot,
  visible: boolean
): string {
  if (snapshot.isPaidOff) return '商贷与公积金本金均已归零';
  if (loanMode === 'combo') {
    const commText = snapshot.comm?.notDisbursed
      ? '未放款'
      : formatWanExactText(snapshot.comm?.remainingPrincipal ?? 0, visible);
    const fundText = snapshot.fund?.notDisbursed
      ? '未放款'
      : formatWanExactText(snapshot.fund?.remainingPrincipal ?? 0, visible);
    return `商贷 ${commText} · 公积金 ${fundText}`;
  }
  const active = loanMode === 'commercial' ? snapshot.comm : snapshot.fund;
  return active?.notDisbursed ? '尚未到放款日，暂未计入剩余本金' : '含已生效提前还款抵扣';
}

/** 房贷现状 KPI 三卡与本金偿还进度条。 */
export function MortgageSummarySection({
  loanMode,
  portfolio,
  snapshot,
  todayDate,
}: MortgageSummarySectionProps) {
  const visible = useFamilyAmountVisibility();
  const totalContractPrincipal =
    (snapshot.comm?.contractPrincipal ?? 0) +
    (snapshot.fund?.contractPrincipal ?? 0);
  const rawProgressPct =
    totalContractPrincipal > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round((snapshot.paidPrincipal / totalContractPrincipal) * 1000) / 10
          )
        )
      : 0;
  // 尚有未还本金时进度上限显示 99.9%，避免误导以为已还清
  const progressPct =
    !snapshot.isPaidOff && snapshot.totalRemaining > 0.005 && rawProgressPct >= 100
      ? 99.9
      : rawProgressPct;

  const remMonths =
    snapshot.maxPayoffYM && !snapshot.isPaidOff
      ? Math.max(0, monthsDiff(ymKey(todayDate), snapshot.maxPayoffYM))
      : 0;
  const remYears = Math.floor(remMonths / 12);
  const remModMonths = remMonths % 12;
  const remTermLabel = snapshot.isPaidOff
    ? '全部贷款已结清'
    : !snapshot.anyDisbursed
      ? '尚未到放款日'
      : remMonths === 0
        ? '本月预计结清'
        : `距全部还清约 ${remYears > 0 ? `${remYears}年` : ''}${remModMonths > 0 ? `${remModMonths}个月` : ''}`;

  const payoffBreakdown =
    loanMode === 'combo'
      ? `商贷 ${formatYMCN(portfolio.commSim?.payoffYM ?? null)} · 公积金 ${formatYMCN(portfolio.fundSim?.payoffYM ?? null)}`
      : remTermLabel;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="family-finance-metric family-finance-metric--primary motion-enter--card">
          <div className="family-finance-metric__content min-h-[118px]">
            <div className="family-finance-metric__label">
              <span className="family-finance-metric__marker" aria-hidden />
              本月合计月供
            </div>
            <div
              data-testid="kpi-current-monthly"
              className="family-finance-metric__value family-finance-monetary-value"
            >
              <FamilyAmountText amount={snapshot.totalMonthly} />
            </div>
            <div className="family-finance-metric__hint">
              {buildMonthlyHint(loanMode, snapshot, visible)}
            </div>
          </div>
        </Card>

        <Card className="family-finance-metric family-finance-metric--neutral motion-enter--card">
          <div className="family-finance-metric__content min-h-[118px]">
            <div className="family-finance-metric__label">
              <span className="family-finance-metric__marker" aria-hidden />
              当前剩余本金
            </div>
            <div
              data-testid="kpi-remaining-principal"
              className="family-finance-metric__value family-finance-monetary-value"
            >
              <FamilyAmountText amount={snapshot.totalRemaining} />
            </div>
            <div className="family-finance-metric__hint">
              {buildRemainingHint(loanMode, snapshot, visible)}
            </div>
          </div>
        </Card>

        <Card className="family-finance-metric family-finance-metric--positive motion-enter--card">
          <div className="family-finance-metric__content min-h-[118px]">
            <div className="family-finance-metric__label">
              <span className="family-finance-metric__marker" aria-hidden />
              预计全部还清
            </div>
            <div
              data-testid="kpi-payoff-ym"
              className="family-finance-metric__value family-finance-monetary-value"
            >
              {snapshot.isPaidOff ? (
                <Tag color="success" className="text-base font-semibold">
                  已还清
                </Tag>
              ) : (
                formatYMCN(snapshot.maxPayoffYM)
              )}
            </div>
            <div className="family-finance-metric__hint">{payoffBreakdown}</div>
          </div>
        </Card>
      </div>

      <Card className="family-finance-section-card" size="small">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-slate-800">本金偿还进度</span>
          <span className="text-xs font-medium text-indigo-600 tabular-nums">
            已还 {progressPct.toFixed(1)}%
          </span>
        </div>
        <Progress
          percent={progressPct}
          showInfo={false}
          strokeColor="#6366f1"
          trailColor="#eef2f7"
          size={{ height: 8 }}
          className="my-2"
        />
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-slate-600 sm:grid-cols-4">
          <div>
            <span className="text-slate-400">累计已还本金 </span>
            <strong className="text-slate-800">
              <FamilyAmountText amount={snapshot.paidPrincipal} />
            </strong>
          </div>
          <div>
            <span className="text-slate-400">累计已还利息 </span>
            <strong className="text-slate-800">
              <FamilyAmountText amount={snapshot.paidInterest} />
            </strong>
          </div>
          <div>
            <span className="text-slate-400">剩余待还利息 </span>
            <strong className="text-slate-800">
              <FamilyAmountText amount={snapshot.remainingInterest} />
            </strong>
          </div>
          <div>
            <span className="text-slate-400">贷款合同本金 </span>
            <strong className="text-slate-800">
              <FamilyAmountText amount={totalContractPrincipal} />
            </strong>
          </div>
        </div>
      </Card>
    </div>
  );
}
