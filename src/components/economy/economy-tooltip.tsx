'use client';

export interface EconomyTooltipRow {
  label: string;
  value: string;
  color?: string;
}

export interface EconomyTooltipCardProps {
  title: string;
  subtitle?: string;
  rows: readonly EconomyTooltipRow[];
  note?: string;
}

/** 宏观经济图表统一悬浮提示卡片。 */
export function EconomyTooltipCard({
  title,
  subtitle,
  rows,
  note,
}: EconomyTooltipCardProps) {
  return (
    <div className="eco-tooltip" role="status" aria-live="polite" aria-atomic="true">
      <div className="eco-tooltip-head">
        <span>{title}</span>
        {subtitle ? <span className="eco-meta">{subtitle}</span> : null}
      </div>
      {rows.map((row) => (
        <div key={row.label} className="eco-tooltip-row">
          <span className="eco-tooltip-label">
            {row.color ? (
              <span
                className="eco-tooltip-dot"
                style={{ backgroundColor: row.color }}
                aria-hidden="true"
              />
            ) : null}
            <span>{row.label}</span>
          </span>
          <span className="eco-tooltip-val">{row.value}</span>
        </div>
      ))}
      {note ? <div className="eco-tooltip-note">{note}</div> : null}
    </div>
  );
}
