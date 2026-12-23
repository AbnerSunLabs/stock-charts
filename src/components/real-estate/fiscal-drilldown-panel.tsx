'use client';

import { useEffect, useRef } from 'react';
import { Tooltip as AntTooltip } from 'antd';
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

import { CloseIcon } from '@/components/icons/line-icon';
import {
  SHARP_BAR_RADIUS,
  SHARP_CROSSHAIR_CURSOR,
  SHARP_GRID_PROPS,
  SHARP_PALETTE,
  SHARP_X_AXIS_PROPS,
  SHARP_Y_AXIS_PROPS,
  sharpActiveDot,
  sharpHollowDot,
} from '@/lib/charts/sharp-chart-theme';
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

export interface FiscalDrilldownPanelProps {
  detail: FiscalDrilldownDetail;
  autoFocusClose?: boolean;
  onBack: () => void;
  onSelectYear: (year: number) => void;
}

/** 国家财政收支桑基图原地宽屏下钻视图：直接替换桑基图区块，支持一键返回全景与 PNG 导出。 */
export function FiscalDrilldownPanel({
  detail,
  autoFocusClose = false,
  onBack,
  onSelectYear,
}: FiscalDrilldownPanelProps) {
  const backBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (autoFocusClose) {
      backBtnRef.current?.focus({ preventScroll: true });
    }
  }, [autoFocusClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !document.querySelector('.ant-select-open')
      ) {
        onBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  const safeSourceUrl = toSafeExternalUrl(detail.sourceUrl);
  const isPeakYear =
    detail.peakYear != null &&
    detail.peakAmount != null &&
    Math.abs(detail.amount - detail.peakAmount) < 0.5;

  const hasBreakdown = detail.breakdownItems.length > 0;

  return (
    <div
      className="re-drill-panel"
      role="region"
      aria-label={`${detail.name}下钻详情`}
    >
      <div className="re-drill-topbar">
        <div className="re-drill-topbar-left">
          <AntTooltip title="返回收支全景">
            <button
              ref={backBtnRef}
              type="button"
              className="re-drill-close-btn"
              aria-label="返回收支全景"
              data-export-ignore="true"
              onClick={onBack}
            >
              <CloseIcon style={{ fontSize: 16 }} />
            </button>
          </AntTooltip>
          <div className="re-drill-title-text">
            <h3 className="re-drill-name">{detail.name}</h3>
            <span className="re-drill-badges">
              <span>{detail.selectedYear} 年</span>
              <span>·</span>
              <span>{detail.directionLabel}</span>
              <span>·</span>
              <span>{detail.budgetLabel}</span>
            </span>
          </div>
        </div>
      </div>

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

      <div className={`re-drill-grid${hasBreakdown ? ' re-drill-grid--split' : ''}`}>
        {hasBreakdown ? (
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
                          <span className={`re-drill-yoy ${tone ? `re-${tone}` : ''}`}>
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
            <span className="re-meta" data-export-ignore="true">
              点击柱子或顶部下拉切换年份
            </span>
          </div>
          {detail.historyNote ? (
            <p className="re-drill-caliber-note">{detail.historyNote}</p>
          ) : null}
          <div className="re-drill-legend">
            <span className="re-legend-dot" style={{ ['--dot' as string]: detail.color }}>
              年度规模（左轴）
            </span>
            <span className="re-legend-dot" style={{ ['--dot' as string]: SHARP_PALETTE.slate }}>
              占财政总盘（右轴）
            </span>
          </div>
          <div className="re-drill-chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={detail.history}
                accessibilityLayer={false}
                margin={{ left: 0, right: 6, top: 10, bottom: 2 }}
              >
                <CartesianGrid {...SHARP_GRID_PROPS} />
                <XAxis
                  dataKey="year"
                  {...SHARP_X_AXIS_PROPS}
                  tickFormatter={(v: number) => String(v).slice(2)}
                />
                <YAxis
                  width={54}
                  {...SHARP_Y_AXIS_PROPS}
                  tickFormatter={fmtAxisAmount}
                />
                <YAxis
                  yAxisId="share"
                  orientation="right"
                  width={40}
                  {...SHARP_Y_AXIS_PROPS}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <Tooltip
                  cursor={SHARP_CROSSHAIR_CURSOR}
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
                            color: SHARP_PALETTE.slate,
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
                  radius={SHARP_BAR_RADIUS}
                  maxBarSize={26}
                  isAnimationActive={false}
                  cursor="pointer"
                  onClick={(barItem: { payload?: FiscalDrilldownHistoryPoint }) => {
                    const pt = barItem?.payload;
                    if (pt && pt.amount != null && pt.year !== detail.selectedYear) {
                      onSelectYear(pt.year);
                    }
                  }}
                >
                  {detail.history.map((entry) => {
                    const isSelected = entry.year === detail.selectedYear;
                    return (
                      <Cell
                        key={entry.year}
                        fill={isSelected ? detail.color : SHARP_PALETTE.barMuted}
                        fillOpacity={isSelected ? 1 : 0.88}
                      />
                    );
                  })}
                </Bar>
                <Line
                  yAxisId="share"
                  type="linear"
                  dataKey="shareOfFlow"
                  stroke={SHARP_PALETTE.slate}
                  strokeWidth={1.75}
                  dot={sharpHollowDot(SHARP_PALETTE.slate, 2.4)}
                  activeDot={sharpActiveDot(SHARP_PALETTE.slate, 3.8)}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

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
  );
}
