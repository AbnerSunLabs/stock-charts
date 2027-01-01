'use client';

import { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  SHARP_BAR_RADIUS,
  SHARP_BENCHMARK_LINE_PROPS,
  SHARP_CROSSHAIR_CURSOR,
  SHARP_GRID_PROPS,
  SHARP_PALETTE,
  SHARP_STROKE,
  SHARP_X_AXIS_PROPS,
  SHARP_Y_AXIS_PROPS,
  sharpActiveDot,
} from '@/lib/charts/sharp-chart-theme';
import { buildZjjVolumeBuckets, countMissingCalendarMonths } from '@/lib/real-estate/analytics';
import type {
  LprMonthlyRow,
  TimeSpanOption,
  VolumeModeOption,
  XianZjjMonthlyRow,
} from '@/lib/real-estate/types';

import { RealEstateChartCard } from './real-estate-chart-card';
import { RealEstateTooltipCard, formatSignedPct } from './tooltip-card';

export interface CitySectionProps {
  zjjMonthly: XianZjjMonthlyRow[];
  lprMonthly: LprMonthlyRow[];
}

/** 城市层：西安二手住宅网签量与 5 年期以上 LPR。 */
export function CitySection({ zjjMonthly, lprMonthly }: CitySectionProps) {
  const [mode, setMode] = useState<VolumeModeOption>('monthly');
  const [span, setSpan] = useState<TimeSpanOption>('all');

  const buckets = useMemo(
    () => buildZjjVolumeBuckets(zjjMonthly, lprMonthly, mode, span),
    [zjjMonthly, lprMonthly, mode, span]
  );

  const latestZjj = zjjMonthly[zjjMonthly.length - 1];
  const latestLpr = lprMonthly[lprMonthly.length - 1];
  const latestBucket = buckets[buckets.length - 1];
  const lprMissingCount = useMemo(
    () => countMissingCalendarMonths(lprMonthly.map((r) => r.ym)),
    [lprMonthly]
  );
  const asOfDate = latestZjj?.ym ?? latestLpr?.published_date ?? '暂无';

  return (
    <RealEstateChartCard
      anchorId="volHeading"
      title="西安二手住宅网签"
      subtitle="柱子为月度二手住宅网签套数，折线为近 3 个月网签总量同比，附 5 年期以上 LPR"
      asOfDate={asOfDate}
      controls={
        <>
          <div className="re-segmented" role="group" aria-label="网签时间范围">
            {(['1y', '3y', 'all'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                className="re-seg-btn"
                aria-pressed={span === opt}
                onClick={() => setSpan(opt)}
              >
                {opt === '1y' ? '1 年' : opt === '3y' ? '3 年' : '全部'}
              </button>
            ))}
          </div>
          <div className="re-segmented" role="group" aria-label="网签分组方式">
            <button
              type="button"
              className="re-seg-btn"
              aria-pressed={mode === 'monthly'}
              onClick={() => setMode('monthly')}
            >
              按自然月
            </button>
            <button
              type="button"
              className="re-seg-btn"
              aria-pressed={mode === 'cny'}
              onClick={() => setMode('cny')}
            >
              合并 1–2 月
            </button>
          </div>
        </>
      }
      notes={
        <>
          <p>
            西安住建局官网自 2022 年 8 月起按月常态化公布二手房网签月报；全市存量房面积包含商铺等非住宅，计算住宅套均面积时严格使用住宅网签面积除以住宅网签套数。
          </p>
          <p>
            春节有时在 1 月、有时在 2 月，切换「合并 1–2 月」可消除春节错位；近 3 个月同比严格按连续 3 个自然月求和与上年同期对比。
          </p>
        </>
      }
    >

      <div className="re-kpi-grid">
        {latestZjj ? (
          <div className="re-kpi-card">
            <span className="re-meta">{latestZjj.ym} 二手住宅网签</span>
            <span className="re-kpi-val">
              {latestZjj.res_units.toLocaleString('zh-CN')} 套
            </span>
            <span className="re-meta">
              住宅面积 {latestZjj.res_area_wan_sqm.toFixed(2)} 万㎡ · 套均{' '}
              {((latestZjj.res_area_wan_sqm * 10000) / latestZjj.res_units).toFixed(1)} ㎡
              {latestBucket?.roll3Yoy != null
                ? ` · 近 3 个月同比 ${formatSignedPct(latestBucket.roll3Yoy)}`
                : ''}
            </span>
          </div>
        ) : null}

        {latestLpr ? (
          <div className="re-kpi-card">
            <span className="re-meta">5 年期以上 LPR（{latestLpr.published_date}）</span>
            <span className="re-kpi-val">{latestLpr.lpr_5y.toFixed(2)}%</span>
            <span className="re-meta">
              1 年期 LPR {latestLpr.lpr_1y.toFixed(2)}% · 收录自{' '}
              {lprMonthly[0]?.ym ?? '2019-08'} 起
            </span>
          </div>
        ) : null}
      </div>

      <div className="re-legend-row">
        <span className="re-legend-dot" style={{ ['--dot' as string]: SHARP_PALETTE.steelBlue }}>
          二手住宅网签套数（左轴）
        </span>
        <span className="re-legend-dot" style={{ ['--dot' as string]: SHARP_PALETTE.ink }}>
          近 3 个月总量同比（右轴）
        </span>
      </div>

      <div className="re-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={buckets} margin={{ left: 0, right: 8, top: 14, bottom: 4 }}>
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis
              dataKey="label"
              {...SHARP_X_AXIS_PROPS}
              tickFormatter={(v: string) =>
                v.includes('~') ? `${v.slice(2, 4)}年1-2月` : v.slice(2)
              }
              minTickGap={20}
            />
            <YAxis
              width={48}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => v.toLocaleString('zh-CN')}
            />
            <YAxis
              yAxisId="rate"
              orientation="right"
              width={44}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => `${v}%`}
            />
            <ReferenceLine yAxisId="rate" y={0} {...SHARP_BENCHMARK_LINE_PROPS} />
            <Tooltip
              cursor={SHARP_CROSSHAIR_CURSOR}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as (typeof buckets)[number] | undefined;
                if (!active || !row) return null;
                const isMerged = row.sumUnits != null;
                return (
                  <RealEstateTooltipCard
                    title={isMerged ? '住宅网签月均（1–2 月合并）' : '住宅网签'}
                    date={row.label}
                    rows={[
                      {
                        label: isMerged ? '月均套数' : '网签套数',
                        value: `${row.resUnits.toLocaleString('zh-CN')} 套`,
                        color: SHARP_PALETTE.steelBlue,
                      },
                      ...(row.sumUnits != null
                        ? [{ label: '1–2 月合计套数', value: `${row.sumUnits.toLocaleString('zh-CN')} 套` }]
                        : []),
                      {
                        label: '近 3 个月同比',
                        value: formatSignedPct(row.roll3Yoy),
                        color: SHARP_PALETTE.ink,
                        tone:
                          (row.roll3Yoy ?? 0) > 0
                            ? 'rise'
                            : (row.roll3Yoy ?? 0) < 0
                              ? 'fall'
                              : '',
                      },
                      {
                        label: isMerged ? '月均住宅面积' : '住宅面积',
                        value: `${row.resArea.toFixed(2)} 万㎡`,
                      },
                      { label: '住宅套均面积', value: `${row.avgSqm.toFixed(1)} ㎡` },
                      ...(row.totalArea != null
                        ? [
                            {
                              label: isMerged ? '月均全部存量房面积' : '全部存量房面积',
                              value: `${row.totalArea.toFixed(2)} 万㎡`,
                            },
                          ]
                        : []),
                      ...(row.lpr5y != null
                        ? [{ label: '5 年期以上 LPR', value: `${row.lpr5y.toFixed(2)}%` }]
                        : []),
                    ]}
                    note={
                      row.publishedDate ? `西安住建局 · ${row.publishedDate} 发布` : '西安住建局月报'
                    }
                  />
                );
              }}
            />
            <Bar
              dataKey="resUnits"
              fill={SHARP_PALETTE.steelBlue}
              fillOpacity={0.65}
              radius={SHARP_BAR_RADIUS}
              maxBarSize={28}
              isAnimationActive={false}
            />
            <Line
              yAxisId="rate"
              type="linear"
              dataKey="roll3Yoy"
              stroke={SHARP_PALETTE.ink}
              strokeWidth={SHARP_STROKE.primary}
              dot={false}
              activeDot={sharpActiveDot(SHARP_PALETTE.ink)}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="re-sub-bar">
        <strong id="lprHeading" className="re-jump">
          5 年期以上 LPR
        </strong>
        <span className="re-meta">
          {lprMonthly.length > 0
            ? `已收录 ${lprMonthly[0].ym} 至 ${lprMonthly[lprMonthly.length - 1].ym} 共 ${lprMonthly.length} 期${
                lprMissingCount > 0 ? `（中间缺 ${lprMissingCount} 期）` : '（连续完整）'
              }，最新 5 年期以上 ${lprMonthly[lprMonthly.length - 1].lpr_5y.toFixed(2)}%（1 年期 ${lprMonthly[lprMonthly.length - 1].lpr_1y.toFixed(2)}%）。`
            : '暂无 LPR 记录。'}
        </span>
      </div>
    </RealEstateChartCard>
  );
}
