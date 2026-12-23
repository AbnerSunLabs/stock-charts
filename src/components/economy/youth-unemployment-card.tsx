'use client';

import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  buildYouthUnemploymentSummary,
  filterByDateSpan,
} from '@/lib/economy/analytics';
import { YOUTH_UNEMPLOYMENT_DATA } from '@/lib/economy/macro-dataset';
import type {
  EconomySpanOption,
  YouthUnemploymentPoint,
  YouthUnemploymentSummary,
} from '@/lib/economy/types';

import { EconomyChartCard } from './economy-chart-card';
import { EconomyTooltipCard } from './economy-tooltip';

type YouthKey = 'cn' | 'eu' | 'uk' | 'us' | 'kr' | 'jp';

const YOUTH_SPAN_OPTIONS: readonly { value: EconomySpanOption; label: string }[] = [
  { value: '1y', label: '1 年' },
  { value: '3y', label: '3 年' },
  { value: 'all', label: '全部' },
];

const YOUTH_SERIES_META: readonly { key: YouthKey; label: string; color: string }[] = [
  { key: 'cn', label: '中国', color: '#dc2626' },
  { key: 'eu', label: '欧盟', color: '#7c3aed' },
  { key: 'uk', label: '英国', color: '#db2777' },
  { key: 'us', label: '美国', color: '#2563eb' },
  { key: 'kr', label: '韩国', color: '#d97706' },
  { key: 'jp', label: '日本', color: '#0f9d7a' },
];

function fmtRate(val: number | null): string {
  return val == null ? '未发布' : `${val.toFixed(1)}%`;
}

function YouthSpanBar({
  value,
  onChange,
}: {
  value: EconomySpanOption;
  onChange: (next: EconomySpanOption) => void;
}) {
  return (
    <div className="eco-segmented" role="group" aria-label="时间范围">
      {YOUTH_SPAN_OPTIONS.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className="eco-seg-btn"
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function YouthLegendBar({
  hidden,
  onToggle,
}: {
  hidden: Record<YouthKey, boolean>;
  onToggle: (key: YouthKey) => void;
}) {
  return (
    <div className="eco-legend-row" role="group" aria-label="经济体开关">
      {YOUTH_SERIES_META.map((item) => (
        <button
          key={item.key}
          type="button"
          className={`eco-legend-btn${hidden[item.key] ? ' is-off' : ''}`}
          aria-pressed={!hidden[item.key]}
          data-export-ignore={hidden[item.key] ? 'true' : undefined}
          onClick={() => onToggle(item.key)}
        >
          <span
            className="eco-legend-dot"
            style={{ backgroundColor: item.color }}
            aria-hidden="true"
          />
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}

function formatYouthAsOfDate(summary: YouthUnemploymentSummary): string {
  const entries: readonly { label: string; ym: string | null }[] = [
    { label: '中国', ym: summary.cn.ym },
    { label: '美国', ym: summary.us.ym },
    { label: '欧盟', ym: summary.eu.ym },
    { label: '日本', ym: summary.jp.ym },
    { label: '韩国', ym: summary.kr.ym },
    { label: '英国', ym: summary.uk.ym },
  ];
  const byYm = new Map<string, string[]>();
  for (const item of entries) {
    const key = item.ym ?? '暂无';
    const list = byYm.get(key);
    if (list) list.push(item.label);
    else byYm.set(key, [item.label]);
  }
  return Array.from(byYm.entries())
    .map(([ym, labels]) => `${labels.join(' / ')} ${ym}`)
    .join(' · ');
}

function YouthKpiStrip({ summary }: { summary: YouthUnemploymentSummary }) {
  const peak = summary.cnNewCaliberPeak;
  const peakText =
    peak.value != null && peak.yms.length > 0
      ? `新口径高点 ${peak.value.toFixed(1)}%（${peak.yms.join(' / ')}）`
      : '暂无新口径高点';
  return (
    <div className="eco-kpi-grid">
      <div className="eco-kpi-card">
        <span className="eco-meta">{summary.cn.ym ?? '暂无'} 中国（16–24 岁，不含在校生）</span>
        <span className="eco-kpi-val eco-kpi-val--cn">{fmtRate(summary.cn.value)}</span>
        <span className="eco-meta">{peakText}</span>
      </div>
      <div className="eco-kpi-card">
        <span className="eco-meta">
          {summary.us.ym ?? '暂无'} 美国 / {summary.eu.ym ?? '暂无'} 欧盟
        </span>
        <span className="eco-kpi-val">
          {fmtRate(summary.us.value)} / {fmtRate(summary.eu.value)}
        </span>
        <span className="eco-meta">
          英国 {fmtRate(summary.uk.value)}（{summary.uk.ym ?? '暂无'}）
        </span>
      </div>
      <div className="eco-kpi-card">
        <span className="eco-meta">
          {summary.jp.ym ?? '暂无'} 日本 / {summary.kr.ym ?? '暂无'} 韩国
        </span>
        <span className="eco-kpi-val eco-kpi-val--jp">
          {fmtRate(summary.jp.value)} / {fmtRate(summary.kr.value)}
        </span>
        <span className="eco-meta">东亚低失业参照（15–24 岁）</span>
      </div>
    </div>
  );
}

function YouthTooltipContent({
  row,
  hidden,
}: {
  row: YouthUnemploymentPoint;
  hidden: Record<YouthKey, boolean>;
}) {
  const isSuspended = row.ym >= '2023-07' && row.ym <= '2023-11';
  const note = isSuspended
    ? '2023-07 至 2023-11 中国暂停发布分年龄段失业率'
    : row.ym >= '2023-12'
      ? '中国自 2023-12 起采用不含在校生新口径'
      : '中国该阶段为含在校生旧口径';
  const visibleItems = YOUTH_SERIES_META.filter((item) => !hidden[item.key]);
  return (
    <EconomyTooltipCard
      title={row.ym}
      rows={visibleItems.map((item) => ({
        label: item.label,
        value: fmtRate(row[item.key]),
        color: item.color,
      }))}
      note={note}
    />
  );
}

/** 全球主要经济体青年失业率走势卡（2020-04 至今）。 */
export function YouthUnemploymentCard() {
  const [span, setSpan] = useState<EconomySpanOption>('all');
  const [hidden, setHidden] = useState<Record<YouthKey, boolean>>({
    cn: false,
    eu: false,
    uk: false,
    us: false,
    kr: false,
    jp: false,
  });

  const summary = useMemo(
    () => buildYouthUnemploymentSummary(YOUTH_UNEMPLOYMENT_DATA),
    []
  );
  const chartData = useMemo(
    () => filterByDateSpan(YOUTH_UNEMPLOYMENT_DATA, (r) => r.ym, span),
    [span]
  );

  const hasSuspendWindow = chartData.some((r) => r.ym === '2023-07');
  const toggleSeries = (key: YouthKey): void => {
    setHidden((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <EconomyChartCard
      anchorId="youthUnemploymentHeading"
      title="全球主要经济体青年失业率"
      subtitle="对比中、美、欧、英、韩、日青年群体月度失业率（%），观察居民就业与收入预期压力"
      asOfDate={formatYouthAsOfDate(summary)}
      controls={<YouthSpanBar value={span} onChange={setSpan} />}
      legend={<YouthLegendBar hidden={hidden} onToggle={toggleSeries} />}
      notes={
        <>
          <p>
            中国数据源自国家统计局城镇 16–24 岁调查失业率：2023 年 7–11 月官方暂停发布（图中灰色阴影段断线展示），2023 年 12 月恢复发布并修订口径为「不包含在校生」，因此前后两段不可直接做绝对值纵向比较。
          </p>
          <p>
            海外数据源自各国官方统计机构：美国（BLS 16–24 岁，经 FRED 同步；2025 年 10 月因联邦统计停摆未发布月度数据，图中如实留空断线）、欧盟 27 国（Eurostat 25 岁以下季调）、英国（ONS 16–24 岁）、日本与韩国（OECD/FRED 15–24 岁季调）。
          </p>
        </>
      }
    >
      <YouthKpiStrip summary={summary} />

      <div className="eco-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ left: 0, right: 16, top: 14, bottom: 4 }}>
            <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
            <XAxis
              dataKey="ym"
              tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
              minTickGap={24}
            />
            <YAxis
              width={46}
              domain={[0, 30]}
              tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
              tickFormatter={(v: number) => `${v}%`}
            />
            {hasSuspendWindow ? (
              <ReferenceArea
                x1="2023-07"
                x2="2023-11"
                fill="rgba(148, 163, 184, 0.18)"
                strokeOpacity={0}
              />
            ) : null}
            <Tooltip
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as YouthUnemploymentPoint | undefined;
                return active && row ? <YouthTooltipContent row={row} hidden={hidden} /> : null;
              }}
            />
            {YOUTH_SERIES_META.map((item) =>
              hidden[item.key] ? null : (
                <Line
                  key={item.key}
                  type="monotone"
                  dataKey={item.key}
                  name={item.label}
                  stroke={item.color}
                  strokeWidth={item.key === 'cn' ? 2.4 : 1.9}
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              )
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </EconomyChartCard>
  );
}
