'use client';

import { useMemo, useState } from 'react';
import {
  Area,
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
  buildMoneySupplySummary,
  filterByDateSpan,
  formatSignedNumber,
} from '@/lib/economy/analytics';
import { MONEY_SUPPLY_DATA } from '@/lib/economy/macro-dataset';
import type {
  EconomySpanOption,
  MoneySupplyPoint,
  MoneySupplySummary,
} from '@/lib/economy/types';

import { EconomyChartCard } from './economy-chart-card';
import { EconomyTooltipCard } from './economy-tooltip';

type MoneySeriesKey = 'scissors' | 'm1' | 'm2';

const MONEY_SPAN_OPTIONS: readonly { value: EconomySpanOption; label: string }[] = [
  { value: '1y', label: '1 年' },
  { value: '3y', label: '3 年' },
  { value: '5y', label: '5 年' },
  { value: 'all', label: '全部' },
];

const SCISSORS_GRADIENT_ID = 'eco-m1m2-scissors-grad';

const MONEY_SERIES_META: readonly {
  key: MoneySeriesKey;
  label: string;
  color: string;
  isArea?: boolean;
}[] = [
  { key: 'scissors', label: 'M1 − M2 剪刀差', color: 'rgba(15, 118, 110, 0.42)', isArea: true },
  { key: 'm1', label: 'M1 同比', color: SHARP_PALETTE.crimson },
  { key: 'm2', label: 'M2 同比', color: SHARP_PALETTE.cobalt },
];

function MoneySpanSegment({
  value,
  onChange,
}: {
  value: EconomySpanOption;
  onChange: (next: EconomySpanOption) => void;
}) {
  return (
    <div className="eco-segmented" role="group" aria-label="时间范围">
      {MONEY_SPAN_OPTIONS.map((opt) => (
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

function MoneyLegendBar({
  hidden,
  onToggle,
}: {
  hidden: Record<MoneySeriesKey, boolean>;
  onToggle: (key: MoneySeriesKey) => void;
}) {
  return (
    <div className="eco-legend-row" role="group" aria-label="货币供应系列开关">
      {MONEY_SERIES_META.map((item) => (
        <button
          key={item.key}
          type="button"
          className={`eco-legend-btn${hidden[item.key] ? ' is-off' : ''}`}
          aria-pressed={!hidden[item.key]}
          data-export-ignore={hidden[item.key] ? 'true' : undefined}
          onClick={() => onToggle(item.key)}
        >
          <span
            className={item.isArea ? 'eco-legend-area' : 'eco-legend-dot'}
            style={{ backgroundColor: item.color }}
            aria-hidden="true"
          />
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}

function MoneyKpiStrip({ summary }: { summary: MoneySupplySummary }) {
  const { latest, previous, scissorsDeltaPp } = summary;
  return (
    <div className="eco-kpi-grid">
      <div className="eco-kpi-card">
        <span className="eco-meta">{latest.ym} M1 − M2 剪刀差</span>
        <span
          className={`eco-kpi-val ${latest.scissors < 0 ? 'eco-kpi-val--neg' : 'eco-kpi-val--cn'}`}
        >
          {formatSignedNumber(latest.scissors, 1, ' 个百分点')}
        </span>
        <span className="eco-meta">
          {previous && scissorsDeltaPp != null
            ? `较前值（${previous.ym} ${formatSignedNumber(previous.scissors, 1, ' 个百分点')}）变化 ${formatSignedNumber(scissorsDeltaPp, 1, ' 个百分点')}`
            : '—'}
        </span>
      </div>
      <div className="eco-kpi-card">
        <span className="eco-meta">{latest.ym} M1 同比</span>
        <span className="eco-kpi-val eco-kpi-val--cn">
          {formatSignedNumber(latest.m1Yoy, 1, '%')}
        </span>
        <span className="eco-meta">
          {latest.m1Balance != null ? `M1 余额 ${latest.m1Balance.toFixed(2)} 万亿` : '狭义货币'}
        </span>
      </div>
      <div className="eco-kpi-card">
        <span className="eco-meta">{latest.ym} M2 同比</span>
        <span className="eco-kpi-val">{formatSignedNumber(latest.m2Yoy, 1, '%')}</span>
        <span className="eco-meta">
          {latest.m2Balance != null ? `M2 余额 ${latest.m2Balance.toFixed(2)} 万亿` : '广义货币'}
        </span>
      </div>
    </div>
  );
}

function MoneySupplyTooltip({ row }: { row: MoneySupplyPoint }) {
  const note =
    row.m1Balance != null && row.m2Balance != null
      ? `M1 余额 ${row.m1Balance.toFixed(2)} 万亿 · M2 余额 ${row.m2Balance.toFixed(2)} 万亿`
      : undefined;
  const caliberLabel =
    row.ym >= '2025-01'
      ? '央行新 M1 口径'
      : row.ym >= '2024-01'
        ? '央行新口径回溯'
        : undefined;
  return (
    <EconomyTooltipCard
      title={row.ym}
      subtitle={caliberLabel}
      rows={[
        {
          label: 'M1 − M2 剪刀差',
          value: formatSignedNumber(row.scissors, 1, ' 个百分点'),
          color: SHARP_PALETTE.teal,
        },
        { label: 'M1 同比', value: formatSignedNumber(row.m1Yoy, 1, '%'), color: SHARP_PALETTE.crimson },
        { label: 'M2 同比', value: formatSignedNumber(row.m2Yoy, 1, '%'), color: SHARP_PALETTE.cobalt },
      ]}
      note={note}
    />
  );
}

/** 货币供应量 M1 / M2 同比及剪刀差图表卡。 */
export function MoneySupplyCard() {
  const [span, setSpan] = useState<EconomySpanOption>('all');
  const [hidden, setHidden] = useState<Record<MoneySeriesKey, boolean>>({
    scissors: false,
    m1: false,
    m2: false,
  });

  const summary = useMemo(() => buildMoneySupplySummary(MONEY_SUPPLY_DATA), []);
  const chartData = useMemo(
    () => filterByDateSpan(MONEY_SUPPLY_DATA, (r) => r.ym, span),
    [span]
  );
  const zeroOffset = useMemo(
    () => computeZeroGradientOffset(chartData.map((r) => r.scissors)),
    [chartData]
  );

  if (!summary) return null;
  const toggleSeries = (key: MoneySeriesKey): void => {
    setHidden((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <EconomyChartCard
      anchorId="m1m2Heading"
      title="M1 与 M2 同比及剪刀差"
      subtitle="对比狭义货币 M1、广义货币 M2 同比增速（%），阴影展示 M1 − M2 剪刀差（百分点），观察资金活化程度"
      asOfDate={`${summary.latest.ym}（月频 · 2025-01 启用新 M1 口径，2024 全年按央行回溯衔接）`}
      controls={<MoneySpanSegment value={span} onChange={setSpan} />}
      legend={<MoneyLegendBar hidden={hidden} onToggle={toggleSeries} />}
      notes={
        <>
          <p>
            M1 反映随时可用于支付和投资的活期资金，M2 涵盖定期存款等广义货币。M1 − M2 剪刀差走高或转正，通常意味着企业与居民活化资金、扩大交易与投资的意愿回升；持续处于负区间则反映资金偏向定期沉淀。
          </p>
          <p>
            数据源自中国人民银行《货币供应量统计表》（2024 年可比回溯口径直接采自央行公告，其余月份经东方财富同步）。2025 年 1 月起中国人民银行启用新修订 M1 口径（纳入个人活期存款与非银行支付机构客户备付金），并官方回溯了 2024 年 1—12 月可比余额与同比增速；2023 年及以前沿用修订前口径。
          </p>
        </>
      }
    >
      <MoneyKpiStrip summary={summary} />

      <div className="eco-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ left: 0, right: 16, top: 14, bottom: 4 }}>
            <defs>
              <linearGradient id={SCISSORS_GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SHARP_PALETTE.teal} stopOpacity={0.22} />
                <stop
                  offset={`${(zeroOffset * 100).toFixed(1)}%`}
                  stopColor={SHARP_PALETTE.teal}
                  stopOpacity={0.03}
                />
                <stop offset="100%" stopColor={SHARP_PALETTE.teal} stopOpacity={0.22} />
              </linearGradient>
            </defs>
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis dataKey="ym" {...SHARP_X_AXIS_PROPS} minTickGap={28} />
            <YAxis
              width={44}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => `${v}%`}
            />
            <ReferenceLine y={0} {...SHARP_ZERO_LINE_PROPS} />
            <Tooltip
              cursor={SHARP_CROSSHAIR_CURSOR}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as MoneySupplyPoint | undefined;
                return active && row ? <MoneySupplyTooltip row={row} /> : null;
              }}
            />
            {!hidden.scissors ? (
              <Area
                type="linear"
                dataKey="scissors"
                name="M1 − M2 剪刀差"
                fill={`url(#${SCISSORS_GRADIENT_ID})`}
                stroke={SHARP_PALETTE.teal}
                strokeWidth={SHARP_STROKE.reference}
                activeDot={sharpActiveDot(SHARP_PALETTE.teal, 3)}
                baseValue={0}
                isAnimationActive={false}
              />
            ) : null}
            {!hidden.m1 ? (
              <Line
                type="linear"
                dataKey="m1Yoy"
                name="M1 同比"
                stroke={SHARP_PALETTE.crimson}
                strokeWidth={SHARP_STROKE.primary}
                dot={false}
                activeDot={sharpActiveDot(SHARP_PALETTE.crimson)}
                isAnimationActive={false}
              />
            ) : null}
            {!hidden.m2 ? (
              <Line
                type="linear"
                dataKey="m2Yoy"
                name="M2 同比"
                stroke={SHARP_PALETTE.cobalt}
                strokeWidth={SHARP_STROKE.secondary}
                dot={false}
                activeDot={sharpActiveDot(SHARP_PALETTE.cobalt)}
                isAnimationActive={false}
              />
            ) : null}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </EconomyChartCard>
  );
}
