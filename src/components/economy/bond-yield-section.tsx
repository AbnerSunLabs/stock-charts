'use client';

import { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  SHARP_CROSSHAIR_CURSOR,
  SHARP_GRID_PROPS,
  SHARP_PALETTE,
  SHARP_STROKE,
  SHARP_X_AXIS_PROPS,
  SHARP_Y_AXIS_PROPS,
  SHARP_ZERO_LINE_PROPS,
  computeZeroGradientOffset,
  sharpActiveDot,
} from '@/lib/charts/sharp-chart-theme';
import {
  buildBondYieldSummary,
  buildSpreadSeries,
  buildSpreadSummary,
  filterByDateSpan,
  formatBp,
  formatSignedNumber,
} from '@/lib/economy/analytics';
import { BOND_YIELD_DATA } from '@/lib/economy/macro-dataset';
import type {
  BondYieldPoint,
  EconomySpanOption,
  UsChinaSpreadPoint,
} from '@/lib/economy/types';

import { EconomyChartCard } from './economy-chart-card';
import { EconomyLayerHeader } from './economy-layer-header';
import { EconomyTooltipCard } from './economy-tooltip';

const BOND_SPAN_OPTIONS: readonly { value: EconomySpanOption; label: string }[] = [
  { value: '1y', label: '1 年' },
  { value: '3y', label: '3 年' },
  { value: '5y', label: '5 年' },
  { value: 'all', label: '全部' },
];

type BondSeriesKey = 'us' | 'cn' | 'jp';

const BOND_SERIES_META: readonly { key: BondSeriesKey; label: string; color: string }[] = [
  { key: 'us', label: '美国 10Y', color: SHARP_PALETTE.cobalt },
  { key: 'cn', label: '中国 10Y', color: SHARP_PALETTE.crimson },
  { key: 'jp', label: '日本 10Y', color: SHARP_PALETTE.teal },
];

const COLOR_SPREAD_LINE = SHARP_PALETTE.slate;
const COLOR_US_SPREAD = SHARP_PALETTE.cobalt;
const COLOR_CN_SPREAD = SHARP_PALETTE.crimson;
const SPREAD_GRADIENT_ID = 'eco-us-cn-spread-grad';

function formatRate(val: number | null): string {
  return val == null ? '休市' : `${val.toFixed(2)}%`;
}

function formatCommonDiffLabel(bp: number, commonDate: string): string {
  const dir = bp > 0 ? '高出' : bp < 0 ? '低于' : '持平';
  if (bp === 0) return `同日（${commonDate}）与中国持平`;
  const sign = bp > 0 ? '+' : '-';
  return `同日（${commonDate}）较中国${dir} ${sign}${Math.abs(bp)} BP`;
}

function SpanSegment({
  value,
  onChange,
}: {
  value: EconomySpanOption;
  onChange: (next: EconomySpanOption) => void;
}) {
  return (
    <div className="eco-segmented" role="group" aria-label="时间范围">
      {BOND_SPAN_OPTIONS.map((opt) => (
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

/** 图 1：中 / 美 / 日 10 年期国债收益率日频对比。 */
function ThreeCountryYieldCard() {
  const [span, setSpan] = useState<EconomySpanOption>('all');
  const [hidden, setHidden] = useState<Record<BondSeriesKey, boolean>>({
    us: false,
    cn: false,
    jp: false,
  });

  const summary = useMemo(() => buildBondYieldSummary(BOND_YIELD_DATA), []);
  const chartData = useMemo(
    () => filterByDateSpan(BOND_YIELD_DATA, (r) => r.date, span),
    [span]
  );

  const toggleSeries = (key: BondSeriesKey): void => {
    setHidden((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <EconomyChartCard
      anchorId="bondYieldHeading"
      title="中 / 美 / 日 10 年期国债收益率"
      subtitle="三国无风险利率锚日频走势对比（%），反映市场对经济增长、通胀与避险需求的定价"
      asOfDate={`${summary.cn.date}（美 ${summary.us.date} · 日 ${summary.jp.date}）`}
      controls={<SpanSegment value={span} onChange={setSpan} />}
      legend={
        <div className="eco-legend-row" role="group" aria-label="国家系列开关">
          {BOND_SERIES_META.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`eco-legend-btn${hidden[item.key] ? ' is-off' : ''}`}
              aria-pressed={!hidden[item.key]}
              data-export-ignore={hidden[item.key] ? 'true' : undefined}
              onClick={() => toggleSeries(item.key)}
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
      }
      notes={
        <>
          <p>
            10 年期国债收益率与国债价格呈反向关系：机构抢配安全资产推高债价，收益率随之走低。银行在信贷需求偏弱时增配国债，会使长端利率持续下行。
          </p>
          <p>
            数据口径：中国 10Y 取中债国债收益率曲线（东方财富同步），美国 10Y 取美国财政部收益率，日本 10Y 取日本财务省（MOF）每日 JGB 利率；跨国休市日留空不断线。
          </p>
        </>
      }
    >
      <div className="eco-kpi-grid">
        <div className="eco-kpi-card">
          <span className="eco-meta">{summary.cn.date} 中国 10 年期国债</span>
          <span className="eco-kpi-val eco-kpi-val--cn">{summary.cn.value.toFixed(2)}%</span>
          <span className="eco-meta">
            历史低点 {summary.cnLow.value.toFixed(2)}%（{summary.cnLow.date}）
          </span>
        </div>
        <div className="eco-kpi-card">
          <span className="eco-meta">{summary.us.date} 美国 10 年期国债</span>
          <span className="eco-kpi-val">{summary.us.value.toFixed(2)}%</span>
          <span className="eco-meta">
            {formatCommonDiffLabel(summary.usMinusCnBp, summary.usCnCommonDate)}
          </span>
        </div>
        <div className="eco-kpi-card">
          <span className="eco-meta">{summary.jp.date} 日本 10 年期国债</span>
          <span className="eco-kpi-val eco-kpi-val--jp">{summary.jp.value.toFixed(2)}%</span>
          <span className="eco-meta">
            {formatCommonDiffLabel(summary.jpMinusCnBp, summary.jpCnCommonDate)}
          </span>
        </div>
      </div>

      <div className="eco-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ left: 0, right: 16, top: 14, bottom: 4 }}>
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis
              dataKey="date"
              {...SHARP_X_AXIS_PROPS}
              tickFormatter={(v: string) => v.slice(0, 7)}
              minTickGap={32}
            />
            <YAxis
              width={44}
              domain={[-1, 6]}
              ticks={[-1, 0, 1, 2, 3, 4, 5, 6]}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => `${v}%`}
            />
            <ReferenceLine y={0} {...SHARP_ZERO_LINE_PROPS} />
            <Tooltip
              cursor={SHARP_CROSSHAIR_CURSOR}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as BondYieldPoint | undefined;
                if (!active || !row) return null;
                return (
                  <EconomyTooltipCard
                    title={row.date}
                    rows={[
                      { label: '美国 10Y', value: formatRate(row.us), color: SHARP_PALETTE.cobalt },
                      { label: '中国 10Y', value: formatRate(row.cn), color: SHARP_PALETTE.crimson },
                      { label: '日本 10Y', value: formatRate(row.jp), color: SHARP_PALETTE.teal },
                    ]}
                  />
                );
              }}
            />
            {!hidden.us ? (
              <Line
                type="linear"
                dataKey="us"
                name="美国 10Y"
                stroke={SHARP_PALETTE.cobalt}
                strokeWidth={SHARP_STROKE.secondary}
                dot={false}
                activeDot={sharpActiveDot(SHARP_PALETTE.cobalt)}
                connectNulls
                isAnimationActive={false}
              />
            ) : null}
            {!hidden.cn ? (
              <Line
                type="linear"
                dataKey="cn"
                name="中国 10Y"
                stroke={SHARP_PALETTE.crimson}
                strokeWidth={SHARP_STROKE.primary}
                dot={false}
                activeDot={sharpActiveDot(SHARP_PALETTE.crimson)}
                connectNulls
                isAnimationActive={false}
              />
            ) : null}
            {!hidden.jp ? (
              <Line
                type="linear"
                dataKey="jp"
                name="日本 10Y"
                stroke={SHARP_PALETTE.teal}
                strokeWidth={SHARP_STROKE.secondary}
                dot={false}
                activeDot={sharpActiveDot(SHARP_PALETTE.teal)}
                connectNulls
                isAnimationActive={false}
              />
            ) : null}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </EconomyChartCard>
  );
}

/** 图 2：中美 10 年期国债收益率差（左轴美中双线 + 右轴利差阴影）。 */
function UsChinaSpreadCard() {
  const [span, setSpan] = useState<EconomySpanOption>('all');
  const summary = useMemo(() => buildSpreadSummary(BOND_YIELD_DATA), []);
  const chartData = useMemo(() => buildSpreadSeries(BOND_YIELD_DATA, span), [span]);
  const zeroOffset = useMemo(
    () => computeZeroGradientOffset(chartData.map((d) => d.spread)),
    [chartData]
  );

  if (!summary) return null;

  return (
    <EconomyChartCard
      anchorId="spreadHeading"
      title="中美 10 年期国债收益率差"
      subtitle="左轴展示美、中 10 年期国债收益率（%），右轴阴影展示中美利差（美 10Y − 中 10Y）"
      asOfDate={`${summary.latest.date}（中美共同交易日）`}
      controls={<SpanSegment value={span} onChange={setSpan} />}
      legend={
        <div className="eco-legend-row">
          <span className="eco-legend-tag">
            <span
              className="eco-legend-area"
              style={{ backgroundColor: 'rgba(71, 85, 105, 0.35)' }}
              aria-hidden="true"
            />
            中美利差（右轴）
          </span>
          <span className="eco-legend-tag">
            <span
              className="eco-legend-dot"
              style={{ backgroundColor: COLOR_US_SPREAD }}
              aria-hidden="true"
            />
            美国 10Y（左轴）
          </span>
          <span className="eco-legend-tag">
            <span
              className="eco-legend-dot"
              style={{ backgroundColor: COLOR_CN_SPREAD }}
              aria-hidden="true"
            />
            中国 10Y（左轴）
          </span>
        </div>
      }
      notes={
        <>
          <p>
            利差按「美国 10 年期国债收益率 − 中国 10 年期国债收益率」计算（1 个百分点 = 100 BP）：2022 年 4 月以前多为负值（中债高于美债），2022 年 4 月后持续走扩为正值。
          </p>
          <p>
            中美利差扩大反映两国货币政策与通胀周期分化，对人民币汇率与跨境资金配置具有直接约束。
          </p>
        </>
      }
    >
      <div className="eco-kpi-grid">
        <div className="eco-kpi-card">
          <span className="eco-meta">{summary.latest.date} 最新中美利差</span>
          <span className="eco-kpi-val eco-kpi-val--cn">
            {formatSignedNumber(summary.latest.spread, 2, '%')}
          </span>
          <span className="eco-meta">
            {formatBp(summary.latest.spread)}（美 {summary.latest.us.toFixed(2)}% − 中{' '}
            {summary.latest.cn.toFixed(3)}%）
          </span>
        </div>
        <div className="eco-kpi-card">
          <span className="eco-meta">2018 年以来历史峰值</span>
          <span className="eco-kpi-val">
            {formatSignedNumber(summary.peak.spread, 2, '%')}
          </span>
          <span className="eco-meta">
            {summary.peak.date}（{formatBp(summary.peak.spread)}）
          </span>
        </div>
        <div className="eco-kpi-card">
          <span className="eco-meta">2018 年以来利差低点</span>
          <span className="eco-kpi-val eco-kpi-val--accent">
            {formatSignedNumber(summary.trough.spread, 2, '%')}
          </span>
          <span className="eco-meta">
            {summary.trough.date}（{formatBp(summary.trough.spread)}）
          </span>
        </div>
      </div>

      <div className="eco-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ left: 0, right: 8, top: 14, bottom: 4 }}>
            <defs>
              <linearGradient id={SPREAD_GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={COLOR_SPREAD_LINE} stopOpacity={0.24} />
                <stop offset={`${(zeroOffset * 100).toFixed(1)}%`} stopColor={COLOR_SPREAD_LINE} stopOpacity={0.03} />
                <stop offset="100%" stopColor={COLOR_SPREAD_LINE} stopOpacity={0.2} />
              </linearGradient>
            </defs>
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis
              dataKey="date"
              {...SHARP_X_AXIS_PROPS}
              tickFormatter={(v: string) => v.slice(0, 7)}
              minTickGap={32}
            />
            <YAxis
              yAxisId="left"
              width={44}
              domain={[0, 6]}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => `${v}%`}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              width={48}
              domain={[-3, 4]}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => `${v > 0 ? '+' : ''}${v}%`}
            />
            <ReferenceLine yAxisId="right" y={0} {...SHARP_ZERO_LINE_PROPS} />
            <Tooltip
              cursor={SHARP_CROSSHAIR_CURSOR}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as UsChinaSpreadPoint | undefined;
                if (!active || !row) return null;
                return (
                  <EconomyTooltipCard
                    title={row.date}
                    rows={[
                      {
                        label: '中美利差',
                        value: `${formatSignedNumber(row.spread, 2, '%')} (${formatBp(row.spread)})`,
                        color: COLOR_SPREAD_LINE,
                      },
                      { label: '美国 10Y', value: `${row.us.toFixed(2)}%`, color: COLOR_US_SPREAD },
                      { label: '中国 10Y', value: `${row.cn.toFixed(2)}%`, color: COLOR_CN_SPREAD },
                    ]}
                  />
                );
              }}
            />
            <Area
              yAxisId="right"
              type="linear"
              dataKey="spread"
              name="中美利差"
              fill={`url(#${SPREAD_GRADIENT_ID})`}
              stroke={COLOR_SPREAD_LINE}
              strokeWidth={1}
              strokeOpacity={0.45}
              activeDot={sharpActiveDot(COLOR_SPREAD_LINE, 3)}
              baseValue={0}
              isAnimationActive={false}
            />
            <Line
              yAxisId="left"
              type="linear"
              dataKey="us"
              name="美国 10Y"
              stroke={COLOR_US_SPREAD}
              strokeWidth={SHARP_STROKE.primary}
              dot={false}
              activeDot={sharpActiveDot(COLOR_US_SPREAD)}
              isAnimationActive={false}
            />
            <Line
              yAxisId="left"
              type="linear"
              dataKey="cn"
              name="中国 10Y"
              stroke={COLOR_CN_SPREAD}
              strokeWidth={SHARP_STROKE.primary}
              dot={false}
              activeDot={sharpActiveDot(COLOR_CN_SPREAD)}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </EconomyChartCard>
  );
}

/** 第一层（资金价格）：三国 10 年期国债收益率 + 中美 10 年期利差。 */
export function BondYieldSection() {
  return (
    <div className="eco-layer" aria-labelledby="layerRates">
      <EconomyLayerHeader
        id="layerRates"
        step="01"
        title="资金价格 · 利率与外部约束"
        description="一切资产定价的锚，先看国内无风险利率中枢与全球利差约束"
      />
      <ThreeCountryYieldCard />
      <UsChinaSpreadCard />
    </div>
  );
}
