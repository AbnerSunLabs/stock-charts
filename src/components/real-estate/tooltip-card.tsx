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
    <div className="re-tooltip" role="status" aria-live="polite" aria-atomic="true">
      <div className="re-tooltip-head">
        <span>{title}</span>
        {date ? <span className="re-meta">{date}</span> : null}
      </div>
      {rows.map((row) => (
        <div key={row.label} className="re-tooltip-row">
          <span className="re-tooltip-label">
            {row.color ? (
              <span
                className="re-tooltip-chip"
                style={{ backgroundColor: row.color }}
                aria-hidden="true"
              />
            ) : null}
            <span>{row.label}</span>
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

/** 将同比/环比涨跌幅格式化为带正负号的百分比（消除 -0.0%）。 */
export function formatSignedPct(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return '—';
  const normalized = Math.abs(val) < 0.05 ? 0 : val;
  const sign = normalized > 0 ? '+' : '';
  return `${sign}${normalized.toFixed(1)}%`;
}

/** 按数值正负返回涨跌色语义（0 或 null 返回空字符串，不误标下跌色）。 */
export function signedTone(val: number | null | undefined): 'rise' | 'fall' | '' {
  if (val == null || !Number.isFinite(val) || Math.abs(val) < 0.05) return '';
  return val > 0 ? 'rise' : 'fall';
}
