'use client';

export interface TooltipRowItem {
  label: string;
  value: string;
  color?: string;
  tone?: 'rise' | 'fall' | '';
}

export interface RealEstateTooltipCardProps {
  title: string;
  date?: string;
  rows: TooltipRowItem[];
  note?: string;
}

/** 统一图表悬浮卡片：突出展示核心单价、总额与涨跌幅。 */
export function RealEstateTooltipCard({
  title,
  date,
  rows,
  note,
}: RealEstateTooltipCardProps) {
  return (
    <div className="re-tooltip">
      <div className="re-tooltip-head">
        <span>{title}</span>
        {date ? <span className="re-meta">{date}</span> : null}
      </div>
      {rows.map((row) => (
        <div key={row.label} className="re-tooltip-row">
          <span className="re-meta" style={row.color ? { color: row.color } : undefined}>
            {row.label}
          </span>
          <span
            className={`re-tooltip-val ${
              row.tone === 'rise' ? 're-rise' : row.tone === 'fall' ? 're-fall' : ''
            }`}
          >
            {row.value}
          </span>
        </div>
      ))}
      {note ? <div className="re-tooltip-note">{note}</div> : null}
    </div>
  );
}

/** 将同比/环比涨跌幅格式化为带正负号的百分比。 */
export function formatSignedPct(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}%`;
}
