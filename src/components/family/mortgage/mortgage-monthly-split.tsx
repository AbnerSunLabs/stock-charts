'use client';

import { FamilyAmountText } from '@/components/family/family-amount-text';

interface MortgageMonthlySplitProps {
  principal: number;
  interest: number;
}

/** 将占比四舍五入到 1 位小数。 */
function sharePct(part: number, total: number): number {
  if (total <= 0.005) return 0;
  return Math.round((part / total) * 1000) / 10;
}

function SplitLegendItem({
  kind,
  label,
  amount,
  pct,
}: {
  kind: 'principal' | 'interest';
  label: string;
  amount: number;
  pct: number;
}) {
  return (
    <div className="mortgage-monthly-split__item">
      <span
        className={`mortgage-monthly-split__swatch is-${kind}`}
        aria-hidden
      />
      <span className="mortgage-monthly-split__name">{label}</span>
      <FamilyAmountText
        amount={amount}
        className="mortgage-monthly-split__amount"
      />
      <span className="mortgage-monthly-split__pct tabular-nums">
        {pct.toFixed(1)}%
      </span>
    </div>
  );
}

function SplitBar({
  principalWidth,
  interestWidth,
  principalPct,
  interestPct,
}: {
  principalWidth: number;
  interestWidth: number;
  principalPct: number;
  interestPct: number;
}) {
  return (
    <div
      className="mortgage-monthly-split__bar"
      role="img"
      aria-label={`本月月供中本金占 ${principalPct.toFixed(1)}%，利息占 ${interestPct.toFixed(1)}%`}
    >
      {principalWidth > 0 ? (
        <span
          className="mortgage-monthly-split__seg is-principal"
          style={{ width: `${principalWidth}%` }}
        />
      ) : null}
      {interestWidth > 0 ? (
        <span
          className="mortgage-monthly-split__seg is-interest"
          style={{ width: `${interestWidth}%` }}
        />
      ) : null}
    </div>
  );
}

/** 本月常规月供的本金 / 利息占比条与金额图例。 */
export function MortgageMonthlySplit({
  principal,
  interest,
}: MortgageMonthlySplitProps) {
  const safePrincipal = Math.max(0, principal);
  const safeInterest = Math.max(0, interest);
  const total = safePrincipal + safeInterest;
  if (total <= 0.005) return null;

  const principalPct = sharePct(safePrincipal, total);
  const interestPct = Math.round((100 - principalPct) * 10) / 10;

  return (
    <div className="mortgage-monthly-split" data-testid="kpi-monthly-split">
      <SplitBar
        principalWidth={total > 0 ? (safePrincipal / total) * 100 : 0}
        interestWidth={total > 0 ? (safeInterest / total) * 100 : 0}
        principalPct={principalPct}
        interestPct={interestPct}
      />
      <div className="mortgage-monthly-split__legend">
        <SplitLegendItem
          kind="principal"
          label="本金"
          amount={safePrincipal}
          pct={principalPct}
        />
        <SplitLegendItem
          kind="interest"
          label="利息"
          amount={safeInterest}
          pct={interestPct}
        />
      </div>
    </div>
  );
}
