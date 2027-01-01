'use client';

import { Card, Tag } from 'antd';
import type {
  LoanMode,
  PortfolioSimulation,
  PortfolioSnapshot,
} from '@/types/family-mortgage';
import { formatCny } from '@/lib/family-finance/format';
import { formatYMCN, monthsDiff, ymKey } from '@/lib/family-finance/mortgage-date';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyAmountText } from '@/components/family/family-amount-text';
import { MortgageWaffleProgressCard } from './mortgage-waffle-progress-card';

interface MortgageSummarySectionProps {
  loanMode: LoanMode;
  portfolio: PortfolioSimulation;
  snapshot: PortfolioSnapshot;
  todayDate: string;
  commercialLinkedName?: string | null;
  providentLinkedName?: string | null;
}

function TrackRemainingRow({
  color,
  label,
  notDisbursed,
  amount,
  linkedName,
}: {
  color: string;
  label: string;
  notDisbursed: boolean;
  amount: number;
  linkedName?: string | null;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <div className="flex min-w-0 items-center gap-1.5 text-[#525866]">
        <span
          className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: color }}
          aria-hidden
        />
        <span className="shrink-0">{label}</span>
        {linkedName ? (
          <span className="truncate text-[#858c99]">· 联动 {linkedName}</span>
        ) : null}
      </div>
      {notDisbursed ? (
        <span className="shrink-0 font-medium text-[#1a1a1a] tabular-nums">
          未放款
        </span>
      ) : (
        <FamilyAmountText
          amount={amount}
          className="shrink-0 font-medium text-[#1a1a1a] tabular-nums"
        />
      )}
    </div>
  );
}

/** 构造「本月合计月供」卡片的拆解副说明（随系统真实日期自动区分今日扣款与下次扣款日）。 */
function buildMonthlyHint(
  loanMode: LoanMode,
  snapshot: PortfolioSnapshot,
  todayDate: string,
  visible: boolean,
  totalContractPrincipal: number
): string {
  if (totalContractPrincipal <= 0.005) {
    return `当前贷款本金为 ${formatCny(0, { visible })}，无需还款`;
  }
  const commToday = Boolean(snapshot.comm?.hasPaymentToday);
  const fundToday = Boolean(snapshot.fund?.hasPaymentToday);
  if (snapshot.isPaidOff) {
    return commToday || fundToday
      ? `今日结清最后一期 ${todayDate}`
      : '房贷已全部结清，后续无需再还月供';
  }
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
    const breakdown = `商贷 ${formatCny(snapshot.comm?.displayMonthly ?? 0, { visible })} + 公积金 ${formatCny(snapshot.fund?.displayMonthly ?? 0, { visible })}`;
    if (commToday && fundToday) return `${breakdown} · 今日扣款`;
    if (commToday) return `${breakdown} · 商贷今日扣款`;
    if (fundToday) return `${breakdown} · 公积金今日扣款`;
    const upcoming = [
      snapshot.comm?.nextPaymentDate,
      snapshot.fund?.nextPaymentDate,
    ]
      .filter((d): d is string => Boolean(d))
      .sort();
    return upcoming[0] ? `${breakdown} · 下次 ${upcoming[0]}` : breakdown;
  }
  const active = loanMode === 'commercial' ? snapshot.comm : snapshot.fund;
  if (active?.hasPaymentToday) {
    return active.nextPaymentDate
      ? `今日扣款 ${todayDate} · 下次 ${active.nextPaymentDate}`
      : `今日扣款 ${todayDate}（最后一期）`;
  }
  return active?.nextPaymentDate
    ? `下次扣款日 ${active.nextPaymentDate}`
    : '本月为最后一期常规扣款';
}

/** 结清态下「剩余贷款」卡片的简短提示。 */
function buildPaidOffHint(loanMode: LoanMode): string {
  return loanMode === 'combo'
    ? '商业贷款与公积金贷款均已结清'
    : '贷款本金已归零';
}

/** 组合贷副说明中，0 本金轨道显示「无贷款」，其余沿用还清年月。 */
function formatTrackPayoffHint(
  contractPrincipal: number,
  payoffYM: string | null
): string {
  return contractPrincipal <= 0.005 ? '无贷款' : formatYMCN(payoffYM);
}

/** 房贷现状 KPI 三卡与本金偿还进度条。 */
export function MortgageSummarySection({
  loanMode,
  portfolio,
  snapshot,
  todayDate,
  commercialLinkedName = null,
  providentLinkedName = null,
}: MortgageSummarySectionProps) {
  const visible = useFamilyAmountVisibility();
  const totalContractPrincipal =
    (snapshot.comm?.contractPrincipal ?? 0) +
    (snapshot.fund?.contractPrincipal ?? 0);
  const isZeroPrincipal = totalContractPrincipal <= 0.005;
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
  // 尚有未结清轨道（含未放款）时进度上限显示 99.9%，避免误导以为全部还清
  const progressPct =
    !snapshot.isPaidOff && rawProgressPct >= 100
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
        : `距全部还清约 ${remYears > 0 ? `${remYears} 年` : ''}${remYears > 0 && remModMonths > 0 ? ' ' : ''}${remModMonths > 0 ? `${remModMonths} 个月` : ''}`;

  const payoffBreakdown = isZeroPrincipal
    ? '当前暂无待还贷款'
    : loanMode === 'combo'
      ? `商贷 ${formatTrackPayoffHint(snapshot.comm?.contractPrincipal ?? 0, portfolio.commSim?.payoffYM ?? null)} · 公积金 ${formatTrackPayoffHint(snapshot.fund?.contractPrincipal ?? 0, portfolio.fundSim?.payoffYM ?? null)}`
      : remTermLabel;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="family-finance-metric family-finance-metric--primary motion-enter--card h-full">
          <div className="family-finance-metric__content min-h-[132px]">
            <div className="family-finance-metric__label">
              <span className="family-finance-metric__marker" aria-hidden />
              <span>本月合计月供</span>
              <span className="ml-auto text-xs font-normal text-[#858c99] tabular-nums">
                {formatYMCN(ymKey(todayDate))}
              </span>
            </div>
            <div
              data-testid="kpi-current-monthly"
              className="family-finance-metric__value family-finance-monetary-value"
            >
              <FamilyAmountText amount={snapshot.totalMonthly} />
            </div>
            <div className="family-finance-metric__hint">
              {buildMonthlyHint(
                loanMode,
                snapshot,
                todayDate,
                visible,
                totalContractPrincipal
              )}
            </div>
          </div>
        </Card>

        <Card className="family-finance-metric family-finance-metric--neutral motion-enter--card h-full">
          <div className="family-finance-metric__content min-h-[132px]">
            <div className="family-finance-metric__label">
              <span className="family-finance-metric__marker" aria-hidden />
              剩余贷款
            </div>
            <div
              data-testid="kpi-remaining-principal"
              className="family-finance-metric__value family-finance-monetary-value"
            >
              <FamilyAmountText amount={snapshot.totalRemaining} />
            </div>
            {snapshot.isPaidOff && !isZeroPrincipal ? (
              <div className="family-finance-metric__hint">
                {buildPaidOffHint(loanMode)}
              </div>
            ) : (
              <div className="mt-2 space-y-1">
                {loanMode !== 'provident' ? (
                  <TrackRemainingRow
                    color="#4f46e5"
                    label="商业贷款余额"
                    notDisbursed={Boolean(snapshot.comm?.notDisbursed)}
                    amount={snapshot.comm?.remainingPrincipal ?? 0}
                    linkedName={commercialLinkedName}
                  />
                ) : null}
                {loanMode !== 'commercial' ? (
                  <TrackRemainingRow
                    color="#0f766e"
                    label="公积金贷款余额"
                    notDisbursed={Boolean(snapshot.fund?.notDisbursed)}
                    amount={snapshot.fund?.remainingPrincipal ?? 0}
                    linkedName={providentLinkedName}
                  />
                ) : null}
              </div>
            )}
          </div>
        </Card>

        <Card className="family-finance-metric family-finance-metric--positive motion-enter--card h-full">
          <div className="family-finance-metric__content min-h-[132px]">
            <div className="family-finance-metric__label">
              <span className="family-finance-metric__marker" aria-hidden />
              预计全部还清
            </div>
            <div
              data-testid="kpi-payoff-ym"
              className="family-finance-metric__value family-finance-monetary-value"
            >
              {isZeroPrincipal ? (
                <Tag className="text-base font-semibold">无贷款</Tag>
              ) : snapshot.isPaidOff ? (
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

      <MortgageWaffleProgressCard
        paidPrincipal={snapshot.paidPrincipal}
        remainingPrincipal={Math.max(
          0,
          totalContractPrincipal - snapshot.paidPrincipal
        )}
        paidInterest={snapshot.paidInterest}
        remainingInterest={snapshot.remainingInterest}
        contractPrincipal={totalContractPrincipal}
        progressPct={progressPct}
        isPaidOff={snapshot.isPaidOff}
      />
    </div>
  );
}
