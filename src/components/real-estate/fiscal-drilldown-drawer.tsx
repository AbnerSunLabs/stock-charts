'use client';

import { Drawer, Select } from 'antd';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { useMediaQuery } from '@/hooks/use-media-query';
import { toSafeExternalUrl } from '@/lib/real-estate/analytics';
import type {
  FiscalDrilldownDetail,
  FiscalDrilldownHistoryPoint,
} from '@/lib/real-estate/fiscal-drilldown';

import { RealEstateTooltipCard, formatSignedPct, signedTone } from './tooltip-card';

const INT_FMT = new Intl.NumberFormat('zh-CN');

function fmtAmount(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 10000) return `${sign}${(abs / 10000).toFixed(2)} 万亿元`;
  return `${sign}${INT_FMT.format(Math.round(abs))} 亿元`;
}

function fmtAxisAmount(val: number): string {
  if (Math.abs(val) >= 10000) return `${(val / 10000).toFixed(1)}万亿`;
  return `${Math.round(val)}亿`;
}

function fmtYoy(yoy: number | null, yoyLabel?: string): string {
  if (yoyLabel) return yoyLabel;
  return formatSignedPct(yoy);
}

export interface FiscalDrilldownDrawerProps {
  detail: FiscalDrilldownDetail | null;
  onClose: () => void;
  onSelectYear: (year: number) => void;
}

/** 国家财政收支桑基图右侧下钻抽屉：展示当年细项构成与 2012–2025 历年走势。 */
export function FiscalDrilldownDrawer({
  detail,
  onClose,
  onSelectYear,
}: FiscalDrilldownDrawerProps) {
  const isNarrow = useMediaQuery('(max-width: 640px)');
  const safeSourceUrl = detail ? toSafeExternalUrl(detail.sourceUrl) : null;

  const isPeakYear =
    detail != null &&
    detail.peakYear != null &&
    detail.peakAmount != null &&
    Math.abs(detail.amount - detail.peakAmount) < 0.5;

  const yearOptions = detail
    ? [...detail.history]
        .filter((h) => h.amount != null)
        .reverse()
        .map((h) => ({ value: h.year, label: `${h.year} 年` }))
    : [];

  return (
    <Drawer
      open={detail != null}
      onClose={onClose}
      placement="right"
      width={isNarrow ? '100%' : 520}
      zIndex={10100}
      destroyOnClose
      className="re-drill-drawer"
      title={
        detail ? (
          <div className="re-drill-title-wrap">
            <span
              className="re-drill-dot"
              style={{ backgroundColor: detail.color }}
              aria-hidden="true"
            />
            <div className="re-drill-title-text">
              <span className="re-drill-name">{detail.name}</span>
              <span className="re-drill-badges">
                <span>{detail.selectedYear} 年</span>
                <span>·</span>
                <span>{detail.directionLabel}</span>
                <span>·</span>
                <span>{detail.budgetLabel}</span>
              </span>
            </div>
          </div>
        ) : null
      }
    >
      {detail ? (
        <div className="re-drill-body">
          <div className="re-drill-kpi-grid">
            <div className="re-drill-kpi">
              <span className="re-meta">{detail.selectedYear} 年规模</span>
              <span className="re-drill-kpi-val">{fmtAmount(detail.amount)}</span>
              <span
                className={`re-meta ${
                  signedTone(detail.yoy) ? `re-${signedTone(detail.yoy)}` : ''
                }`}
              >
                {detail.yoy != null || detail.yoyLabel
                  ? `官方同比 ${fmtYoy(detail.yoy, detail.yoyLabel)}`
                  : '无单独官方同比'}
              </span>
            </div>
            <div className="re-drill-kpi">
              <span className="re-meta">占财政总盘</span>
              <span className="re-drill-kpi-val">{detail.shareOfFlow.toFixed(1)}%</span>
              <span className="re-meta">{detail.budgetLabel}</span>
            </div>
            <div className="re-drill-kpi">
              <span className="re-meta">2012–2025 历史峰值</span>
              <span className="re-drill-kpi-val">
                {detail.peakAmount != null ? fmtAmount(detail.peakAmount) : '—'}
              </span>
              <span className="re-meta">
                {detail.peakYear != null
                  ? isPeakYear
                    ? `${detail.peakYear} 年（当年即峰值）`
                    : `${detail.peakYear} 年 · 较峰 ${formatSignedPct(detail.deltaFromPeakPct)}`
                  : '—'}
              </span>
            </div>
          </div>

          {detail.breakdownItems.length > 0 ? (
            <section className="re-drill-section" aria-label={detail.breakdownTitle ?? '细项拆解'}>
              <div className="re-drill-section-head">
                <h4 className="re-drill-section-title">
                  {detail.breakdownTitle ?? '当年细项拆解'}
                </h4>
                <span className="re-meta">{detail.selectedYear} 年</span>
              </div>
              {detail.breakdownNote ? (
                <p className="re-drill-caliber-note">{detail.breakdownNote}</p>
              ) : null}
              <ul className="re-drill-list">
                {detail.breakdownItems.map((item) => {
                  const isNeg = item.amount < 0;
                  const tone = signedTone(item.yoy);
                  return (
                    <li key={item.name} className="re-drill-item">
                      <div className="re-drill-item-top">
                        <span className="re-drill-item-name">{item.name}</span>
                        <span className="re-drill-item-vals">
                          <strong className={isNeg ? 're-fall' : undefined}>
                            {fmtAmount(item.amount)}
                          </strong>
                          {item.yoy != null || item.yoyLabel ? (
                            <span
                              className={`re-drill-yoy ${tone ? `re-${tone}` : ''}`}
                            >
                              {fmtYoy(item.yoy, item.yoyLabel)}
                            </span>
                          ) : null}
                        </span>
                      </div>
                      <div className="re-drill-bar-row">
                        <div className="re-drill-bar-track" aria-hidden="true">
                          <div
                            className="re-drill-bar-fill"
                            style={{
                              width: `${Math.min(100, Math.max(2, item.sharePct))}%`,
                              backgroundColor: isNeg ? '#0f8c6c' : detail.color,
                            }}
                          />
                        </div>
                        <span className={`re-drill-bar-pct${isNeg ? ' re-fall' : ''}`}>
                          {isNeg ? `-${item.sharePct.toFixed(1)}%` : `${item.sharePct.toFixed(1)}%`}
                        </span>
                      </div>
                      {item.note ? <p className="re-drill-item-note">{item.note}</p> : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section className="re-drill-section" aria-label="2012–2025 历年走势">
            <div className="re-drill-section-head">
              <h4 className="re-drill-section-title">2012–2025 历年规模与占比</h4>
              {yearOptions.length > 1 ? (
                <Select<number>
                  aria-label="切换下钻年份"
                  size="small"
                  virtual={false}
                  value={detail.selectedYear}
                  options={yearOptions}
                  style={{ width: 98 }}
                  onChange={(yr) => onSelectYear(yr)}
                />
              ) : null}
            </div>
            {detail.historyNote ? (
              <p className="re-drill-caliber-note">{detail.historyNote}</p>
            ) : null}
            <div className="re-drill-legend">
              <span className="re-legend-dot" style={{ ['--dot' as string]: detail.color }}>
                年度规模（左轴）
              </span>
              <span className="re-legend-dot" style={{ ['--dot' as string]: '#64748b' }}>
                占财政总盘（右轴）
              </span>
            </div>
            <div className="re-drill-chart-wrap">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={detail.history}
                  margin={{ left: 0, right: 6, top: 10, bottom: 2 }}
                >
                  <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
                  <XAxis
                    dataKey="year"
                    tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                    tickFormatter={(v: number) => String(v).slice(2)}
                  />
                  <YAxis
                    width={48}
                    tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                    tickFormatter={fmtAxisAmount}
                  />
                  <YAxis
                    yAxisId="share"
                    orientation="right"
                    width={42}
                    tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                    tickFormatter={(v: number) => `${v}%`}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as
                        | FiscalDrilldownHistoryPoint
                        | undefined;
                      if (!active || !row) return null;
                      return (
                        <RealEstateTooltipCard
                          title={detail.name}
                          date={`${row.year} 年`}
                          rows={[
                            {
                              label: '年度规模',
                              value: row.amount != null ? fmtAmount(row.amount) : '当年未单列',
                              color: detail.color,
                            },
                            {
                              label: '占财政总盘',
                              value:
                                row.shareOfFlow != null ? `${row.shareOfFlow.toFixed(1)}%` : '—',
                            },
                            ...(row.yoy != null || row.yoyLabel
                              ? [
                                  {
                                    label: '官方同比',
                                    value: fmtYoy(row.yoy, row.yoyLabel),
                                    tone: signedTone(row.yoy),
                                  },
                                ]
                              : []),
                          ]}
                          note={row.amount != null ? '点击柱子切换到该年份' : undefined}
                        />
                      );
                    }}
                  />
                  <Bar
                    dataKey="amount"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={22}
                    isAnimationActive={false}
                    cursor="pointer"
                    onClick={(barItem: { payload?: FiscalDrilldownHistoryPoint }) => {
                      const pt = barItem?.payload;
                      if (pt && pt.amount != null && pt.year !== detail.selectedYear) {
                        onSelectYear(pt.year);
                      }
                    }}
                  >
                    {detail.history.map((entry) => (
                      <Cell
                        key={entry.year}
                        fill={detail.color}
                        fillOpacity={entry.year === detail.selectedYear ? 0.95 : 0.34}
                      />
                    ))}
                  </Bar>
                  <Line
                    yAxisId="share"
                    type="monotone"
                    dataKey="shareOfFlow"
                    stroke="#64748b"
                    strokeWidth={1.8}
                    dot={{ r: 2.2, fill: '#64748b' }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          {detail.note || safeSourceUrl ? (
            <div className="re-drill-foot">
              {detail.note ? <p className="re-drill-note">{detail.note}</p> : null}
              {safeSourceUrl ? (
                <a
                  href={safeSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="re-source-link"
                >
                  财政部 · {detail.selectedYear} 年财政收支情况原文
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </Drawer>
  );
}
