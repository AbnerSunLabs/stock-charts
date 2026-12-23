'use client';

import { useMemo, useState } from 'react';
import { Select } from 'antd';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  DEFAULT_HIGHLIGHT_CITIES,
  buildAll70CityTrendSeries,
  buildXianVs70Series,
  type City70ChartMode,
} from '@/lib/real-estate/analytics';
import type { Nbs70CityRow, NbsScopeOption, TimeSpanOption } from '@/lib/real-estate/types';

import { NationalFiscalSankeyChart } from './national-fiscal-sankey-chart';
import { NationalMacroCharts } from './national-macro-charts';
import { RealEstateChartCard } from './real-estate-chart-card';
import { RealEstateTooltipCard, formatSignedPct, signedTone } from './tooltip-card';

const SPAN_OPTIONS: readonly { value: TimeSpanOption; label: string }[] = [
  { value: '1y', label: '1 年' },
  { value: '3y', label: '3 年' },
  { value: '5y', label: '5 年' },
  { value: 'all', label: '全部' },
];

const HIGHLIGHT_PALETTE: readonly string[] = [
  '#2563eb',
  '#dc2626',
  '#0f9d7a',
  '#d97706',
  '#7c3aed',
  '#db2777',
  '#0284c7',
  '#475569',
];

export interface NationalSectionProps {
  nbs70: Nbs70CityRow[];
}

/** 全国层：国家财政收支结构、全国楼市宏观 4 图、西安与 70 城同比、70 城全量房价走势（无明细表）。 */
export function NationalSection({ nbs70 }: NationalSectionProps) {
  const [span, setSpan] = useState<TimeSpanOption>('all');
  const [citySpan, setCitySpan] = useState<TimeSpanOption>('all');
  const [scope, setScope] = useState<NbsScopeOption>('all');
  const [chartMode, setChartMode] = useState<City70ChartMode>('index');
  const [highlightCities, setHighlightCities] = useState<string[]>([
    ...DEFAULT_HIGHLIGHT_CITIES,
  ]);

  const availableMonths = useMemo(
    () => Array.from(new Set(nbs70.map((r) => r.ym))).sort().reverse(),
    [nbs70]
  );

  const xianVs70 = useMemo(() => buildXianVs70Series(nbs70, span), [nbs70, span]);
  const all70 = useMemo(
    () => buildAll70CityTrendSeries(nbs70, scope, chartMode, citySpan),
    [nbs70, scope, chartMode, citySpan]
  );

  const activeHighlights = useMemo(
    () => highlightCities.filter((c) => all70.cities.includes(c)),
    [highlightCities, all70.cities]
  );
  const bgCities = useMemo(
    () => all70.cities.filter((c) => !activeHighlights.includes(c)),
    [all70.cities, activeHighlights]
  );

  const latestVs70 = xianVs70[xianVs70.length - 1];
  const latestAsOf = availableMonths[0] ?? '暂无';
  const scopeLabel = scope === 'mid' ? '90–144㎡' : '全部面积';

  return (
    <>
      <NationalFiscalSankeyChart />
      <NationalMacroCharts />

      <RealEstateChartCard
        anchorId="compareHeading"
        title="西安与 70 城同比"
        subtitle="西安二手住宅销售价格同比涨跌幅与 70 城简单均值对比（上年同月 = 0%）"
        asOfDate={latestAsOf}
        controls={
          <div className="re-segmented" role="group" aria-label="时间范围">
            {SPAN_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className="re-seg-btn"
                aria-pressed={span === opt.value}
                onClick={() => setSpan(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        }
        notes={
          <>
            <p>
              二手住宅价格同比以去年同月为基准，70 城均值取各市二手住宅总指数的简单平均，每座城市权重相同。
            </p>
            <p>
              国家统计局调查范围仅覆盖市辖区不含县，二手住宅采用重点调查与典型调查；2016、2021、2026 年起分别更换过基期与权重。
            </p>
          </>
        }
      >
        {latestVs70 ? (
          <div className="re-kpi-grid">
            <div className="re-kpi-card">
              <span className="re-meta">{latestVs70.ym} 西安二手同比</span>
              <span
                className={`re-kpi-val ${
                  signedTone(latestVs70.xianYoy) ? `re-${signedTone(latestVs70.xianYoy)}` : ''
                }`}
              >
                {formatSignedPct(latestVs70.xianYoy)}
              </span>
              <span className="re-meta">当月环比 {formatSignedPct(latestVs70.xianMom)}</span>
            </div>
            <div className="re-kpi-card">
              <span className="re-meta">{latestVs70.ym} 70 城简单平均同比</span>
              <span
                className={`re-kpi-val ${
                  signedTone(latestVs70.avg70Yoy) ? `re-${signedTone(latestVs70.avg70Yoy)}` : ''
                }`}
              >
                {formatSignedPct(latestVs70.avg70Yoy)}
              </span>
              <span className="re-meta">
                西安较 70 城均值 {formatSignedPct(latestVs70.diff)}
              </span>
            </div>
          </div>
        ) : null}

        <div className="re-legend-row">
          <span className="re-legend-dot" style={{ ['--dot' as string]: '#3b73f0' }}>
            西安二手住宅同比
          </span>
          <span className="re-legend-dot" style={{ ['--dot' as string]: '#64748b' }}>
            70 城均值同比
          </span>
        </div>

        <div className="re-chart-wrap">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={xianVs70} margin={{ left: 0, right: 16, top: 14, bottom: 4 }}>
              <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
              <XAxis
                dataKey="ym"
                tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                tickFormatter={(v: string) => v.slice(2)}
                minTickGap={20}
              />
              <YAxis
                width={46}
                tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                tickFormatter={(v: number) => `${v}%`}
              />
              <ReferenceLine y={0} stroke="var(--border-muted)" strokeDasharray="3 3" />
              <Tooltip
                content={({ active, payload }) => {
                  const row = payload?.[0]?.payload as (typeof xianVs70)[number] | undefined;
                  if (!active || !row) return null;
                  return (
                    <RealEstateTooltipCard
                      title="西安与 70 城同比"
                      date={row.ym}
                      rows={[
                        {
                          label: '西安二手同比',
                          value: formatSignedPct(row.xianYoy),
                          color: '#3b73f0',
                          tone: signedTone(row.xianYoy),
                        },
                        {
                          label: '70 城均值同比',
                          value: formatSignedPct(row.avg70Yoy),
                          tone: signedTone(row.avg70Yoy),
                        },
                        {
                          label: '西安相对均值',
                          value: formatSignedPct(row.diff),
                          tone: signedTone(row.diff),
                        },
                      ]}
                      note={`基期 ${row.baseYear} 年 · 统计局市辖区口径`}
                    />
                  );
                }}
              />
              <Line
                type="linear"
                dataKey="avg70Yoy"
                stroke="#64748b"
                strokeWidth={1.6}
                strokeDasharray="4 3"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="linear"
                dataKey="xianYoy"
                stroke="#3b73f0"
                strokeWidth={2.4}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </RealEstateChartCard>

      <RealEstateChartCard
        anchorId="cityTitle"
        title="70 城二手住宅房价走势"
        subtitle={
          chartMode === 'index'
            ? `国家统计局 70 城二手住宅（${scopeLabel}）历期环比连乘定基指数（所选窗口起点 = 100），一图看清全城分化与高点回撤`
            : `国家统计局 70 城二手住宅（${scopeLabel}）同比涨跌幅同图对比（上年同月 = 0%）`
        }
        asOfDate={`${latestAsOf} · ${scopeLabel}（共 ${all70.cities.length} 城同图）`}
        controls={
          <>
            <div className="re-segmented" role="group" aria-label="价格口径">
              <button
                type="button"
                className="re-seg-btn"
                aria-pressed={chartMode === 'index'}
                onClick={() => setChartMode('index')}
              >
                定基指数
              </button>
              <button
                type="button"
                className="re-seg-btn"
                aria-pressed={chartMode === 'yoy'}
                onClick={() => setChartMode('yoy')}
              >
                同比涨跌
              </button>
            </div>
            <div className="re-segmented" role="group" aria-label="时间范围">
              {SPAN_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="re-seg-btn"
                  aria-pressed={citySpan === opt.value}
                  onClick={() => setCitySpan(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="re-segmented" role="group" aria-label="面积口径">
              <button
                type="button"
                className="re-seg-btn"
                aria-pressed={scope === 'all'}
                onClick={() => setScope('all')}
              >
                全部面积
              </button>
              <button
                type="button"
                className="re-seg-btn"
                aria-pressed={scope === 'mid'}
                onClick={() => setScope('mid')}
              >
                90–144㎡
              </button>
            </div>
            <Select<string[]>
              mode="multiple"
              showSearch
              maxTagCount="responsive"
              aria-label="高亮对比城市"
              placeholder="选择高亮城市（最多 8 城）"
              value={activeHighlights}
              style={{ minWidth: 220, maxWidth: 340 }}
              options={all70.cities.map((city) => ({
                value: city,
                label: city,
                disabled:
                  activeHighlights.length >= HIGHLIGHT_PALETTE.length &&
                  !activeHighlights.includes(city),
              }))}
              onChange={(vals) => {
                setHighlightCities(vals.slice(0, HIGHLIGHT_PALETTE.length));
              }}
            />
          </>
        }
        legend={
          <div className="re-legend-toggle-row">
            {activeHighlights.map((city, idx) => (
              <span key={city} className="re-legend-pill">
                <span
                  className="re-legend-swatch"
                  style={{ backgroundColor: HIGHLIGHT_PALETTE[idx % HIGHLIGHT_PALETTE.length] }}
                  aria-hidden="true"
                />
                {city}
              </span>
            ))}
            {bgCities.length > 0 ? (
              <span className="re-legend-pill">
                <span
                  className="re-legend-swatch"
                  style={{ backgroundColor: 'var(--border-muted)' }}
                  aria-hidden="true"
                />
                其余 {bgCities.length} 城
              </span>
            ) : null}
          </div>
        }
        notes={
          <>
            <p>
              全部 70 城均绘制在同一张图内：默认高亮西安及北上广深津 6 座代表城市，其余城市以浅灰细线展示整体分布区间，可通过上方搜索框增减高亮城市（最多同时高亮 8 城）。
            </p>
            <p>
              定基指数模式由国家统计局每月公布的环比指数连乘得到（以所选时间窗口首个有效月为 100），悬浮提示同步给出各高亮城市相对窗口高点的累计回撤；国家统计局口径整体较市场中介指数更平缓。
            </p>
          </>
        }
      >
        <div className="re-chart-wrap re-chart-wrap--tall">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={all70.series} margin={{ left: 0, right: 16, top: 14, bottom: 4 }}>
              <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
              <XAxis
                dataKey="ym"
                tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                tickFormatter={(v: string) => v.slice(2)}
                minTickGap={22}
              />
              <YAxis
                width={50}
                tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                tickFormatter={(v: number) => (chartMode === 'index' ? `${v}` : `${v}%`)}
              />
              <ReferenceLine
                y={chartMode === 'index' ? 100 : 0}
                stroke="var(--border-muted)"
                strokeDasharray="3 3"
              />
              <Tooltip
                content={({ active, payload }) => {
                  const row = payload?.[0]?.payload as
                    | Record<string, string | number | null>
                    | undefined;
                  if (!active || !row) return null;
                  const hoveredYm = String(row.ym ?? '');
                  const rows = activeHighlights.map((city, idx) => {
                    const raw = row[city];
                    const num = typeof raw === 'number' ? raw : null;
                    const dd = all70.drawdowns[city];
                    let value = formatSignedPct(num);
                    if (chartMode === 'index') {
                      if (num == null) {
                        value = '—';
                      } else if (dd && hoveredYm === dd.peakYm && all70.series.length > 1) {
                        value = `${num.toFixed(1)}（窗口高点）`;
                      } else if (dd && hoveredYm > dd.peakYm && dd.peakVal > 0) {
                        const pct = ((num - dd.peakVal) / dd.peakVal) * 100;
                        value = `${num.toFixed(1)}（较峰 ${pct.toFixed(1)}%）`;
                      } else {
                        value = num.toFixed(1);
                      }
                    }
                    return {
                      label: city,
                      value,
                      color: HIGHLIGHT_PALETTE[idx % HIGHLIGHT_PALETTE.length],
                      tone: chartMode === 'yoy' ? signedTone(num) : ('' as const),
                    };
                  });
                  return (
                    <RealEstateTooltipCard
                      title={chartMode === 'index' ? '70 城二手住宅定基指数' : '70 城二手住宅同比'}
                      date={String(row.ym ?? '')}
                      rows={rows}
                      note={
                        scope === 'mid'
                          ? '90–144㎡ 分类指数 · 其余城市见灰线背景'
                          : '全部面积指数 · 其余城市见灰线背景'
                      }
                    />
                  );
                }}
              />
              {bgCities.map((city) => (
                <Line
                  key={city}
                  type="linear"
                  dataKey={city}
                  stroke="var(--border-muted)"
                  strokeOpacity={0.62}
                  strokeWidth={1}
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
              {activeHighlights.map((city, idx) => (
                <Line
                  key={city}
                  type="linear"
                  dataKey={city}
                  stroke={HIGHLIGHT_PALETTE[idx % HIGHLIGHT_PALETTE.length]}
                  strokeWidth={city === '西安' ? 2.6 : 2}
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </RealEstateChartCard>
    </>
  );
}
