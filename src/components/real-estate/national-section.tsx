'use client';

import { useMemo, useState } from 'react';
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
  FOCUS_16_CITIES,
  build16CityRanking,
  build16CityTrendSeries,
  buildXianVs70Series,
  toSafeExternalUrl,
} from '@/lib/real-estate/analytics';
import type { Nbs70CityRow, NbsScopeOption, TimeSpanOption } from '@/lib/real-estate/types';

import { RealEstateTooltipCard, formatSignedPct, signedTone } from './tooltip-card';

const SPAN_OPTIONS: Array<{ value: TimeSpanOption; label: string }> = [
  { value: '1y', label: '1 年' },
  { value: '3y', label: '3 年' },
  { value: '5y', label: '5 年' },
  { value: 'all', label: '全部' },
];

export interface NationalSectionProps {
  nbs70: Nbs70CityRow[];
}

/** 全国层：西安与 70 城同比 + 16 城房价走势与同比排名。 */
export function NationalSection({ nbs70 }: NationalSectionProps) {
  const [span, setSpan] = useState<TimeSpanOption>('all');
  const [scope, setScope] = useState<NbsScopeOption>('all');
  const [peerCity, setPeerCity] = useState<string>('成都');

  const availableMonths = useMemo(
    () => Array.from(new Set(nbs70.map((r) => r.ym))).sort().reverse(),
    [nbs70]
  );
  const [selectedYm, setSelectedYm] = useState<string>('');
  const activeYm = selectedYm || availableMonths[0] || '';

  const xianVs70 = useMemo(() => buildXianVs70Series(nbs70, span), [nbs70, span]);
  const trend16 = useMemo(
    () => build16CityTrendSeries(nbs70, scope, span),
    [nbs70, scope, span]
  );
  const ranking = useMemo(
    () => build16CityRanking(nbs70, activeYm, scope),
    [nbs70, activeYm, scope]
  );

  const latestVs70 = xianVs70[xianVs70.length - 1];
  const dateRangeText =
    xianVs70.length >= 2
      ? `${xianVs70[0].ym} 至 ${xianVs70[xianVs70.length - 1].ym}`
      : '暂无数据';

  return (
    <>
      <section className="re-surface" aria-label="西安与 70 城同比">
        <div className="re-head">
          <div>
            <h2 id="compareHeading" className="re-section-title re-jump">
              西安与 70 城同比
            </h2>
            <p className="re-meta" style={{ margin: '4px 0 0' }}>
              {dateRangeText} · 国家统计局二手住宅销售价格同比涨跌幅（上年同月 = 0%）
            </p>
          </div>
          <div className="re-controls">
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
          </div>
        </div>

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

        <div className="re-note">
          二手住宅价格同比以去年同月为基准，70 城均值取各市二手住宅总指数的简单平均。国家统计局调查市辖区不含县，二手住宅采用重点调查与典型调查。
        </div>
      </section>

      <section className="re-surface" aria-label="16 城房价走势与排名">
        <div className="re-head">
          <div>
            <h2 id="cityTitle" className="re-section-title re-jump">
              16 城房价走势
            </h2>
            <p className="re-meta" style={{ margin: '4px 0 0' }}>
              对比北上广深和 12 座新一线城市的二手住宅同比涨跌幅（苏州、东莞、佛山不在 70 城样本内）。
            </p>
          </div>
          <div className="re-controls">
            <select
              className="re-select"
              aria-label="对比城市"
              value={peerCity}
              onChange={(e) => setPeerCity(e.target.value)}
            >
              {FOCUS_16_CITIES.filter((c) => c !== '西安').map((city) => (
                <option key={city} value={city}>
                  对比：{city}
                </option>
              ))}
            </select>
            <select
              className="re-select"
              aria-label="排名月份"
              value={activeYm}
              onChange={(e) => setSelectedYm(e.target.value)}
            >
              {availableMonths.map((ym) => (
                <option key={ym} value={ym}>
                  {ym}
                </option>
              ))}
            </select>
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
          </div>
        </div>

        <div className="re-legend-row">
          <span className="re-legend-dot" style={{ ['--dot' as string]: '#3b73f0' }}>
            西安
          </span>
          <span className="re-legend-dot" style={{ ['--dot' as string]: '#d96b27' }}>
            {peerCity}
          </span>
          <span className="re-legend-dot" style={{ ['--dot' as string]: '#cbd5e1' }}>
            其余 14 城
          </span>
          {ranking.xianRank != null ? (
            <span className="re-meta" style={{ marginLeft: 'auto' }}>
              {activeYm} 西安排第 {ranking.xianRank} / {ranking.items.length} 位（
              {formatSignedPct(ranking.xianYoy)}）
            </span>
          ) : null}
        </div>

        <div className="re-chart-wrap">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trend16} margin={{ left: 0, right: 16, top: 14, bottom: 4 }}>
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
                  const row = payload?.[0]?.payload as
                    | Record<string, string | number | null>
                    | undefined;
                  if (!active || !row) return null;
                  const xaVal = typeof row['西安'] === 'number' ? row['西安'] : null;
                  const peerVal = typeof row[peerCity] === 'number' ? row[peerCity] : null;
                  return (
                    <RealEstateTooltipCard
                      title="16 城同比走势"
                      date={String(row.ym ?? '')}
                      rows={[
                        {
                          label: '西安',
                          value: formatSignedPct(xaVal),
                          color: '#3b73f0',
                          tone: signedTone(xaVal),
                        },
                        {
                          label: peerCity,
                          value: formatSignedPct(peerVal),
                          color: '#d96b27',
                          tone: signedTone(peerVal),
                        },
                      ]}
                      note={scope === 'mid' ? '90–144㎡ 分类同比' : '二手住宅全部面积同比'}
                    />
                  );
                }}
              />
              {FOCUS_16_CITIES.filter((c) => c !== '西安' && c !== peerCity).map((city) => (
                <Line
                  key={city}
                  type="linear"
                  dataKey={city}
                  stroke="#cbd5e1"
                  strokeWidth={1.1}
                  dot={false}
                  isAnimationActive={false}
                />
              ))}
              <Line
                type="linear"
                dataKey={peerCity}
                stroke="#d96b27"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="linear"
                dataKey="西安"
                stroke="#3b73f0"
                strokeWidth={2.6}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="re-table-block">
          <div className="re-head">
            <div className="re-table-head">
              <h3 id="rankHeading" className="re-compact-title re-jump">
                16 城同比排名
              </h3>
              <span className="re-meta">
                {activeYm} · 涨 {ranking.upCount} / 平 {ranking.flatCount} / 跌{' '}
                {ranking.downCount}
              </span>
            </div>
            {toSafeExternalUrl(ranking.sourceUrl) ? (
              <a
                href={toSafeExternalUrl(ranking.sourceUrl) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="re-source-link"
              >
                查看当月原表
              </a>
            ) : null}
          </div>
          <p className="re-meta" style={{ margin: '6px 0 0' }}>
            点击任意城市切换为上方对比线；涨跌幅相同的城市并列。
          </p>
          <div className="re-rank-grid">
            {ranking.items.map((item) => {
              const isXian = item.city === '西安';
              const isPeer = item.city === peerCity;
              return (
                <button
                  key={item.city}
                  type="button"
                  className={`re-rank-row ${isXian ? 'is-xian' : ''} ${
                    isPeer ? 'is-active' : ''
                  }`}
                  onClick={() => {
                    if (!isXian) setPeerCity(item.city);
                  }}
                >
                  <span className="re-rank-num">#{item.rank}</span>
                  <span className="re-rank-city">{item.city}</span>
                  <span className="re-meta">环比 {formatSignedPct(item.mom)}</span>
                  <span
                    className={`re-rank-val ${
                      item.yoy > 0 ? 're-rise' : item.yoy < 0 ? 're-fall' : ''
                    }`}
                  >
                    {formatSignedPct(item.yoy)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
