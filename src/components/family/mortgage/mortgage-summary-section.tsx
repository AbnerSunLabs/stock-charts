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
import { MortgageMonthlySplit } from './mortgage-monthly-split';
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

interface MonthlyMetaTrack {
  key: 'commercial' | 'provident';
  label: string;
  amount: number;
}

interface MonthlyNextPayment {
  key: 'commercial' | 'provident';
  label: string;
  date: string;
  amount: number;
}

interface MonthlyMeta {
  tracks: MonthlyMetaTrack[];
  nextPayments: MonthlyNextPayment[];
  note: string;
  noteDate: string | null;
  followUpNote: string;
  followUpDate: string | null;
}

/** 组合贷副说明：扣款状态与最近扣款日拆开，避免日期被折成两行。 */
function comboPaymentNote(
  snapshot: PortfolioSnapshot
): Pick<MonthlyMeta, 'note' | 'noteDate'> {
  const commToday = Boolean(snapshot.comm?.hasPaymentToday);
  const fundToday = Boolean(snapshot.fund?.hasPaymentToday);
  if (commToday && fundToday) return { note: '今日扣款', noteDate: null };
  if (commToday) return { note: '商贷今日扣款', noteDate: null };
  if (fundToday) return { note: '公积金今日扣款', noteDate: null };
  const upcoming = [
    snapshot.comm?.nextPaymentDate,
    snapshot.fund?.nextPaymentDate,
  ]
    .filter((d): d is string => Boolean(d))
    .sort();
  return upcoming[0]
    ? { note: '下次扣款', noteDate: upcoming[0] }
    : { note: '', noteDate: null };
}

/** 本月无常规扣款时，把下次扣款拆成独立行，避免日期和金额挤在一句里折行。 */
function buildNoPaymentMeta(snapshot: PortfolioSnapshot): MonthlyMeta {
  const nextPayments: MonthlyNextPayment[] = [];
  if (snapshot.comm?.nextPaymentDate) {
    nextPayments.push({
      key: 'commercial',
      label: '商贷',
      date: snapshot.comm.nextPaymentDate,
      amount: snapshot.comm.nextPaymentAmount,
    });
  }
  if (snapshot.fund?.nextPaymentDate) {
    nextPayments.push({
      key: 'provident',
      label: '公积金',
      date: snapshot.fund.nextPaymentDate,
      amount: snapshot.fund.nextPaymentAmount,
    });
  }
  return {
    tracks: [],
    nextPayments,
    note: '本月无常规扣款',
    noteDate: null,
    followUpNote: nextPayments.length ? '下次扣款' : '',
    followUpDate: null,
  };
}

function monthlyMeta(
  partial: Partial<MonthlyMeta> & Pick<MonthlyMeta, 'note'>
): MonthlyMeta {
  return {
    tracks: [],
    nextPayments: [],
    noteDate: null,
    followUpNote: '',
    followUpDate: null,
    ...partial,
  };
}

/** 单轨本月有常规扣款时的副说明。 */
function buildSingleTrackMeta(
  snapshot: PortfolioSnapshot,
  loanMode: LoanMode,
  todayDate: string
): MonthlyMeta {
  const active = loanMode === 'commercial' ? snapshot.comm : snapshot.fund;
  if (active?.hasPaymentToday) {
    return monthlyMeta({
      note: active.nextPaymentDate ? '今日扣款' : '今日扣款，最后一期',
      noteDate: todayDate,
      followUpNote: active.nextPaymentDate ? '下次扣款' : '',
      followUpDate: active.nextPaymentDate,
    });
  }
  return active?.nextPaymentDate
    ? monthlyMeta({ note: '下次扣款日', noteDate: active.nextPaymentDate })
    : monthlyMeta({ note: '本月为最后一期常规扣款' });
}

/** 构造「本月合计月供」卡片的拆解信息（随系统真实日期自动区分今日扣款与下次扣款日）。 */
function buildMonthlyMeta(
  loanMode: LoanMode,
  snapshot: PortfolioSnapshot,
  todayDate: string,
  visible: boolean,
  totalContractPrincipal: number
): MonthlyMeta {
  if (totalContractPrincipal <= 0.005) {
    return monthlyMeta({
      note: `当前贷款本金为 ${formatCny(0, { visible })}，无需还款`,
    });
  }
  const paidToday =
    Boolean(snapshot.comm?.hasPaymentToday) ||
    Boolean(snapshot.fund?.hasPaymentToday);
  if (snapshot.isPaidOff) {
    return monthlyMeta({
      note: paidToday ? '今日结清最后一期' : '房贷已全部结清，后续无需再还月供',
      noteDate: paidToday ? todayDate : null,
    });
  }
  if (snapshot.totalMonthly <= 0.005) {
    return buildNoPaymentMeta(snapshot);
  }
  if (loanMode === 'combo') {
    return monthlyMeta({
      tracks: [
        {
          key: 'commercial',
          label: '商贷',
          amount: snapshot.comm?.displayMonthly ?? 0,
        },
        {
          key: 'provident',
          label: '公积金',
          amount: snapshot.fund?.displayMonthly ?? 0,
        },
      ],
      ...comboPaymentNote(snapshot),
    });
  }
  return buildSingleTrackMeta(snapshot, loanMode, todayDate);
}

function MonthlyNoteLine({
  note,
  date,
}: {
  note: string;
  date: string | null;
}) {
  if (!note && !date) return null;
  return (
    <div className="mortgage-monthly-meta__note">
      {note ? <span>{note}</span> : null}
      {date ? (
        <span className="whitespace-nowrap tabular-nums">{date}</span>
      ) : null}
    </div>
  );
}

/** 月供卡片底部：组合贷拆成两列金额，扣款日单独成行且不折断。 */
function MonthlyMetaBlock({ meta }: { meta: MonthlyMeta }) {
  return (
    <div className="mortgage-monthly-meta">
      {meta.tracks.length ? (
        <div className="mortgage-monthly-meta__tracks">
          {meta.tracks.map(track => (
            <div key={track.key} className="mortgage-monthly-meta__track">
              <span>{track.label}</span>
              <FamilyAmountText
                amount={track.amount}
                className="font-medium text-[#525866]"
              />
            </div>
          ))}
        </div>
      ) : null}
      <MonthlyNoteLine note={meta.note} date={meta.noteDate} />
      <MonthlyNoteLine note={meta.followUpNote} date={meta.followUpDate} />
      {meta.nextPayments.length ? (
        <div className="mortgage-monthly-meta__next">
          {meta.nextPayments.map(item => (
            <div key={item.key} className="mortgage-monthly-meta__next-row">
              <span>{item.label}</span>
              <FamilyAmountText
                amount={item.amount}
                className="font-medium text-[#525866]"
              />
              <span className="mortgage-monthly-meta__next-date whitespace-nowrap tabular-nums">
                {item.date}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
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
  const monthlyMeta = buildMonthlyMeta(
    loanMode,
    snapshot,
    todayDate,
    visible,
    totalContractPrincipal
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="family-finance-metric family-finance-metric--primary motion-enter--card h-full">
          <div className="family-finance-metric__content min-h-[132px]">
            <div className="family-finance-metric__label">
              <span className="family-finance-metric__marker" aria-hidden />
              <span className="whitespace-nowrap">本月合计月供</span>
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
            <MortgageMonthlySplit
              principal={snapshot.totalMonthlyPrincipal}
              interest={snapshot.totalMonthlyInterest}
            />
            <MonthlyMetaBlock meta={monthlyMeta} />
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
