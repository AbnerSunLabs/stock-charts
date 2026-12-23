'use client';

import { useMemo, useState } from 'react';
import { Select } from 'antd';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  SHARP_BAR_CURSOR,
  SHARP_BAR_RADIUS,
  SHARP_BENCHMARK_LINE_PROPS,
  SHARP_CROSSHAIR_CURSOR,
  SHARP_GRID_PROPS,
  SHARP_PALETTE,
  SHARP_STROKE,
  SHARP_X_AXIS_PROPS,
  SHARP_Y_AXIS_PROPS,
  SHARP_ZERO_LINE_PROPS,
  sharpActiveDot,
} from '@/lib/charts/sharp-chart-theme';
import {
  buildDevInvestSummary,
  buildDsrSummary,
  buildLeverageSummary,
  buildSameMonthLoanSummary,
  filterDevInvestBySpan,
  filterLeverageBySpan,
  type MacroSpanOption,
} from '@/lib/real-estate/macro-analytics';
import {
  BIS_HOUSEHOLD_LEVERAGE_DATA,
  BIS_PRIVATE_DSR_ALIGNED_DATA,
  PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA,
  REAL_ESTATE_DEV_INVEST_DATA,
  type HouseholdLeveragePoint,
  type HouseholdMonthlyLoanPoint,
  type PrivateDsrAlignedPoint,
  type RealEstateDevInvestPoint,
} from '@/lib/real-estate/macro-real-estate-dataset';

import { RealEstateChartCard } from './real-estate-chart-card';
import {
  RealEstateTooltipCard,
  type TooltipRowItem,
  formatSignedPct,
  signedTone,
} from './tooltip-card';

type LeverageKey = 'cn' | 'developed' | 'euro' | 'emerging';

const DEV_SPAN_OPTIONS: readonly { value: MacroSpanOption; label: string }[] = [
  { value: '3y', label: '3 年' },
  { value: '5y', label: '5 年' },
  { value: 'all', label: '全部' },
];

const LEV_SPAN_OPTIONS: readonly { value: MacroSpanOption; label: string }[] = [
  { value: '5y', label: '5 年' },
  { value: '10y', label: '10 年' },
  { value: 'all', label: '全部' },
];

const LEV_SERIES_META: readonly { key: LeverageKey; label: string; color: string }[] = [
  { key: 'developed', label: '发达经济体', color: SHARP_PALETTE.crimson },
  { key: 'cn', label: '中国', color: SHARP_PALETTE.cobalt },
  { key: 'euro', label: '欧元区', color: SHARP_PALETTE.violet },
  { key: 'emerging', label: '新兴市场', color: SHARP_PALETTE.amber },
];

const DEV_INVEST_NEG_GRADIENT_ID = 're-dev-invest-neg-grad';

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, idx) => ({
  value: idx + 1,
  label: `${idx + 1} 月`,
}));

function fmtSignedYi(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${Math.round(val).toLocaleString('zh-CN')} 亿元`;
}

function fmtPctOrDash(val: number | null): string {
  return val != null && Number.isFinite(val) ? `${val.toFixed(1)}%` : '暂无数据';
}

function fmtSignedPp(val: number | null): string {
  if (val == null || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1)} 个百分点`;
}

function MacroSpanBar({
  options,
  value,
  onChange,
}: {
  options: readonly { value: MacroSpanOption; label: string }[];
  value: MacroSpanOption;
  onChange: (next: MacroSpanOption) => void;
}) {
  return (
    <div className="re-segmented" role="group" aria-label="时间范围">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className="re-seg-btn"
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

interface DevInvestChartDatum extends RealEstateDevInvestPoint {
  negYoy: number;
}

/** 1. 全国房地产开发投资累计同比（2014-02 至今）。 */
function RealEstateDevInvestCard() {
  const [span, setSpan] = useState<MacroSpanOption>('all');
  const summary = useMemo(() => buildDevInvestSummary(REAL_ESTATE_DEV_INVEST_DATA), []);
  const chartData = useMemo<DevInvestChartDatum[]>(
    () =>
      filterDevInvestBySpan(REAL_ESTATE_DEV_INVEST_DATA, span).map((r) => ({
        ...r,
        negYoy: Math.min(r.yoy, 0),
      })),
    [span]
  );

  if (!summary) return null;

  return (
    <RealEstateChartCard
      anchorId="devInvestHeading"
      title="全国房地产开发投资累计同比"
      subtitle="全国房地产开发投资按可比口径计算的年内累计同比增速（%），反映房企开工与供给端收缩深度"
      asOfDate={`${summary.latest.ym}（每年 2—12 月共 11 期）`}
      controls={<MacroSpanBar options={DEV_SPAN_OPTIONS} value={span} onChange={setSpan} />}
      notes={
        <>
          <p>
            数据源自国家统计局月度《全国房地产市场基本情况》公报，增速为官方按可比口径计算的年内累计同比。
          </p>
          <p>
            2020 年 2 月受疫情冲击触及 −16.3%，2021 年 2 月低基数反弹至 +38.3%，2022 年 4 月转负以来持续下行。
          </p>
        </>
      }
    >
      <div className="re-kpi-grid">
        <div className="re-kpi-card">
          <span className="re-meta">{summary.latest.ym} 房地产开发投资同比</span>
          <span
            className={`re-kpi-val ${
              signedTone(summary.latest.yoy) ? `re-${signedTone(summary.latest.yoy)}` : ''
            }`}
          >
            {formatSignedPct(summary.latest.yoy)}
          </span>
          <span className="re-meta">
            {summary.previous
              ? `前值（${summary.previous.ym}）${formatSignedPct(summary.previous.yoy)} · 变化 ${fmtSignedPp(summary.deltaPp)}`
              : '—'}
          </span>
        </div>
        <div className="re-kpi-card">
          <span className="re-meta">{summary.latest.ym} 年内累计开发投资额</span>
          <span className="re-kpi-val">
            {summary.latest.amountYi != null
              ? `${Math.round(summary.latest.amountYi).toLocaleString('zh-CN')} 亿`
              : '—'}
          </span>
          <span className="re-meta">
            历史峰值 {formatSignedPct(summary.peak.yoy)}（{summary.peak.ym}）
          </span>
        </div>
      </div>

      <div className="re-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ left: 0, right: 16, top: 14, bottom: 4 }}>
            <defs>
              <linearGradient id={DEV_INVEST_NEG_GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SHARP_PALETTE.crimson} stopOpacity={0.03} />
                <stop offset="100%" stopColor={SHARP_PALETTE.crimson} stopOpacity={0.22} />
              </linearGradient>
            </defs>
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis dataKey="ym" {...SHARP_X_AXIS_PROPS} minTickGap={26} />
            <YAxis
              width={44}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => `${v}%`}
            />
            <ReferenceLine y={0} {...SHARP_ZERO_LINE_PROPS} />
            <Tooltip
              cursor={SHARP_CROSSHAIR_CURSOR}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as DevInvestChartDatum | undefined;
                if (!active || !row) return null;
                const monthNum = Number.parseInt(row.ym.slice(5), 10);
                const rows: TooltipRowItem[] = [
                  {
                    label: '开发投资累计同比',
                    value: formatSignedPct(row.yoy),
                    color: SHARP_PALETTE.crimson,
                    tone: signedTone(row.yoy),
                  },
                ];
                if (row.amountYi != null) {
                  rows.push({
                    label: '累计开发投资额',
                    value: `${Math.round(row.amountYi).toLocaleString('zh-CN')} 亿`,
                    color: SHARP_PALETTE.slate,
                    tone: '',
                  });
                }
                return (
                  <RealEstateTooltipCard
                    title="全国房地产开发投资"
                    date={`${row.ym}（1—${monthNum} 月）`}
                    rows={rows}
                  />
                );
              }}
            />
            <Area
              type="linear"
              dataKey="negYoy"
              fill={`url(#${DEV_INVEST_NEG_GRADIENT_ID})`}
              stroke="none"
              baseValue={0}
              activeDot={false}
              isAnimationActive={false}
            />
            <Line
              type="linear"
              dataKey="yoy"
              name="开发投资累计同比"
              stroke={SHARP_PALETTE.crimson}
              strokeWidth={SHARP_STROKE.primary}
              dot={false}
              activeDot={sharpActiveDot(SHARP_PALETTE.crimson)}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </RealEstateChartCard>
  );
}

/** 2. 中国与海外居民杠杆率对比（BIS 季度，2000-Q1 至 2026-Q2）。 */
function HouseholdLeverageCard() {
  const [span, setSpan] = useState<MacroSpanOption>('all');
  const [hidden, setHidden] = useState<Record<LeverageKey, boolean>>({
    developed: false,
    cn: false,
    euro: false,
    emerging: false,
  });

  const summary = useMemo(() => buildLeverageSummary(BIS_HOUSEHOLD_LEVERAGE_DATA), []);
  const chartData = useMemo(
    () => filterLeverageBySpan(BIS_HOUSEHOLD_LEVERAGE_DATA, span),
    [span]
  );

  if (!summary) return null;
  const toggleSeries = (key: LeverageKey): void => {
    setHidden((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <RealEstateChartCard
      anchorId="leverageHeading"
      title="中国与海外居民杠杆率对比"
      subtitle="居民部门债务占 GDP 比重（%），横向对比中国、发达经济体、欧元区与新兴市场负债水平"
      asOfDate={`${summary.latestQuarter}（BIS 国际清算银行季度数据）`}
      controls={<MacroSpanBar options={LEV_SPAN_OPTIONS} value={span} onChange={setSpan} />}
      legend={
        <div className="re-legend-toggle-row" role="group" aria-label="经济体开关">
          {LEV_SERIES_META.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`re-legend-btn${hidden[item.key] ? ' is-off' : ''}`}
              aria-pressed={!hidden[item.key]}
              data-export-ignore={hidden[item.key] ? 'true' : undefined}
              onClick={() => toggleSeries(item.key)}
            >
              <span
                className="re-legend-swatch"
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
            数据源自国际清算银行（BIS）Total Credit 数据库，口径为「居民及为居民服务的非营利机构总信贷占名义 GDP 比重（%）」。
          </p>
          <p>
            2006 年以来中国居民杠杆率随城镇化与按揭扩张快速抬升（2007Q1 因 BIS 住户信贷统计覆盖范围扩展出现一次性跳升）
            {summary.cnPeakQuarter && summary.cnPeakVal != null
              ? `，于 ${summary.cnPeakQuarter} 触及 ${summary.cnPeakVal.toFixed(1)}% 峰值后逐步回落`
              : ''}
            。
            {summary.cn != null &&
            summary.developed != null &&
            summary.euro != null &&
            summary.emerging != null
              ? `截至 ${summary.latestQuarter} 录得 ${summary.cn.toFixed(1)}%，${
                  summary.cn < summary.developed ? '低于' : '高于或持平于'
                }发达经济体均值（${summary.developed.toFixed(1)}%），${
                  summary.cn > summary.euro ? '高于' : '低于或持平于'
                }欧元区（${summary.euro.toFixed(1)}%），且${
                  summary.cn > summary.emerging ? '高于' : '低于或持平于'
                }新兴市场均值（${summary.emerging.toFixed(1)}%）。`
              : `截至 ${summary.latestQuarter} 部分经济体最新季度数据尚未发布。`}
          </p>
        </>
      }
    >
      <div className="re-kpi-grid">
        <div className="re-kpi-card">
          <span className="re-meta">{summary.latestQuarter} 中国居民杠杆率</span>
          <span className="re-kpi-val">{fmtPctOrDash(summary.cn)}</span>
          <span className="re-meta">
            {summary.cnPeakVal != null && summary.cnPeakQuarter
              ? `历史峰值 ${summary.cnPeakVal.toFixed(1)}%（${summary.cnPeakQuarter}）`
              : '暂无历史峰值'}
          </span>
        </div>
        <div className="re-kpi-card">
          <span className="re-meta">{summary.latestQuarter} 发达经济体 / 欧元区</span>
          <span className="re-kpi-val">
            {fmtPctOrDash(summary.developed)} / {fmtPctOrDash(summary.euro)}
          </span>
          <span className="re-meta">
            {summary.cn != null && summary.euro != null
              ? `中国较欧元区 ${fmtSignedPp(summary.cn - summary.euro)}`
              : '—'}
          </span>
        </div>
        <div className="re-kpi-card">
          <span className="re-meta">{summary.latestQuarter} 新兴市场均值</span>
          <span className="re-kpi-val">{fmtPctOrDash(summary.emerging)}</span>
          <span className="re-meta">
            {summary.cn != null && summary.emerging != null
              ? `中国较新兴市场 ${fmtSignedPp(summary.cn - summary.emerging)}`
              : '—'}
          </span>
        </div>
      </div>

      <div className="re-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ left: 0, right: 16, top: 14, bottom: 4 }}>
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis dataKey="quarter" {...SHARP_X_AXIS_PROPS} minTickGap={28} />
            <YAxis
              width={44}
              domain={[10, 90]}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => `${v}%`}
            />
            <Tooltip
              cursor={SHARP_CROSSHAIR_CURSOR}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as HouseholdLeveragePoint | undefined;
                if (!active || !row) return null;
                const visibleSeries = LEV_SERIES_META.filter((item) => !hidden[item.key]);
                return (
                  <RealEstateTooltipCard
                    title="居民部门杠杆率"
                    date={row.quarter}
                    rows={visibleSeries.map((item) => ({
                      label: item.label,
                      value: row[item.key] != null ? `${row[item.key]!.toFixed(1)}%` : '—',
                      color: item.color,
                    }))}
                  />
                );
              }}
            />
            {LEV_SERIES_META.map((item) =>
              hidden[item.key] ? null : (
                <Line
                  key={item.key}
                  type="linear"
                  dataKey={item.key}
                  name={item.label}
                  stroke={item.color}
                  strokeWidth={item.key === 'cn' ? SHARP_STROKE.primary : SHARP_STROKE.secondary}
                  dot={false}
                  activeDot={sharpActiveDot(item.color)}
                  connectNulls
                  isAnimationActive={false}
                />
              )
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </RealEstateChartCard>
  );
}

/** 3. 中美私营非金融部门偿债率（DSR）地产周期对齐对比。 */
function PrivateDsrCompareCard() {
  const summary = useMemo(() => buildDsrSummary(BIS_PRIVATE_DSR_ALIGNED_DATA), []);
  if (!summary) return null;

  return (
    <RealEstateChartCard
      anchorId="dsrHeading"
      title="中美私人部门偿债率（DSR）地产周期对比"
      subtitle="以地产去杠杆起点为 0 轴（中国 2020Q3 = 0，美国 2007Q4 = 0），对比前后 24 个季度还本付息压力"
      asOfDate={`中国截至 ${summary.latestCnQuarter}（+${summary.latestCnOffset} 季度 · BIS 官方 DSR）`}
      legend={
        <div className="re-legend-toggle-row">
          <span className="re-legend-pill">
            <span
              className="re-legend-swatch"
              style={{ backgroundColor: SHARP_PALETTE.cobalt }}
              aria-hidden="true"
            />
            中国（2020Q3 = 0）
          </span>
          <span className="re-legend-pill">
            <span
              className="re-legend-swatch"
              style={{ backgroundColor: SHARP_PALETTE.magenta }}
              aria-hidden="true"
            />
            美国（2007Q4 = 0）
          </span>
        </div>
      }
      notes={
        <>
          <p>
            偿债率（Debt Service Ratio, DSR）由国际清算银行（BIS）编制，衡量私营非金融部门（居民与非金融企业合计）还本付息支出占部门收入的比重。
          </p>
          <p>
            美国 2007Q4 次贷危机后通过大幅降息与债务出清，DSR 由 {summary.usOrigin.toFixed(1)}% 降至{' '}
            {fmtPctOrDash(summary.usAtEndVal)}（{summary.usAtEndQuarter ?? '+24Q'}，区间最低{' '}
            {fmtPctOrDash(summary.usPostOriginTrough)}
            {summary.usPostOriginTroughQuarter ? `，${summary.usPostOriginTroughQuarter}` : ''}）；中国自 2020Q3（
            {summary.cnOrigin.toFixed(1)}%）启动地产去杠杆后，截至 {summary.latestCnQuarter}（+
            {summary.latestCnOffset}Q）录得 {summary.latestCnVal.toFixed(1)}%，呈现截然不同的去杠杆路径。
          </p>
        </>
      }
    >
      <div className="re-kpi-grid">
        <div className="re-kpi-card">
          <span className="re-meta">中国最新偿债率（{summary.latestCnQuarter}，+{summary.latestCnOffset}Q）</span>
          <span className="re-kpi-val">{summary.latestCnVal.toFixed(1)}%</span>
          <span className="re-meta">
            较 2020Q3（{summary.cnOrigin.toFixed(1)}%）变化 {fmtSignedPp(summary.cnDeltaFromOriginPp)}
          </span>
        </div>
        <div className="re-kpi-card">
          <span className="re-meta">美国同阶段偿债率（{summary.matchingUsQuarter}，+{summary.latestCnOffset}Q）</span>
          <span className="re-kpi-val">
            {summary.matchingUsVal != null ? `${summary.matchingUsVal.toFixed(1)}%` : '—'}
          </span>
          <span className="re-meta">
            较 2007Q4（{summary.usOrigin.toFixed(1)}%）变化 {fmtSignedPp(summary.usDeltaFromOriginPp)}
          </span>
        </div>
      </div>

      <div className="re-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={[...BIS_PRIVATE_DSR_ALIGNED_DATA]}
            margin={{ left: 0, right: 16, top: 14, bottom: 4 }}
          >
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis
              dataKey="offset"
              {...SHARP_X_AXIS_PROPS}
              tickFormatter={(v: number) => (v === 0 ? '0(起点)' : v > 0 ? `+${v}Q` : `${v}Q`)}
              minTickGap={22}
            />
            <YAxis
              width={44}
              domain={[14, 20]}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => `${v}%`}
            />
            <ReferenceLine x={0} {...SHARP_BENCHMARK_LINE_PROPS} />
            <Tooltip
              cursor={SHARP_CROSSHAIR_CURSOR}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as PrivateDsrAlignedPoint | undefined;
                if (!active || !row) return null;
                const tag = row.offset === 0 ? '起点 T=0' : row.offset > 0 ? `T+${row.offset} 季度` : `T${row.offset} 季度`;
                return (
                  <RealEstateTooltipCard
                    title="私营非金融部门偿债率 (DSR)"
                    date={tag}
                    rows={[
                      {
                        label: `中国（${row.cnQuarter}）`,
                        value: row.cn != null ? `${row.cn.toFixed(1)}%` : '待发布',
                        color: SHARP_PALETTE.cobalt,
                      },
                      {
                        label: `美国（${row.usQuarter}）`,
                        value: row.us != null ? `${row.us.toFixed(1)}%` : '—',
                        color: SHARP_PALETTE.magenta,
                      },
                    ]}
                  />
                );
              }}
            />
            <Line
              type="linear"
              dataKey="us"
              name="美国"
              stroke={SHARP_PALETTE.magenta}
              strokeWidth={SHARP_STROKE.secondary}
              dot={false}
              activeDot={sharpActiveDot(SHARP_PALETTE.magenta)}
              isAnimationActive={false}
            />
            <Line
              type="linear"
              dataKey="cn"
              name="中国"
              stroke={SHARP_PALETTE.cobalt}
              strokeWidth={SHARP_STROKE.primary}
              dot={false}
              activeDot={sharpActiveDot(SHARP_PALETTE.cobalt)}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </RealEstateChartCard>
  );
}

/** 4. 历年同月居民部门新增人民币贷款对比（支持自由切换 1–12 月）。 */
function HouseholdSameMonthLoanCard() {
  const [month, setMonth] = useState<number>(8);
  const summary = useMemo(
    () => buildSameMonthLoanSummary(PBOC_HOUSEHOLD_MONTHLY_LOAN_DATA, month),
    [month]
  );

  if (!summary) return null;

  return (
    <RealEstateChartCard
      anchorId="hhLoanHeading"
      title={`历年 ${month} 月居民部门新增贷款`}
      subtitle="按历年同一月份对比住户部门人民币贷款净增量（亿元），直观观察居民按揭与消费贷扩缩"
      asOfDate={`${summary.latest.ym}（央行《金融机构人民币信贷收支表》）`}
      controls={
        <Select<number>
          aria-label="选择对比月份"
          value={month}
          virtual={false}
          style={{ width: 112 }}
          options={MONTH_OPTIONS}
          onChange={(val) => setMonth(val)}
        />
      }
      notes={
        <>
          <p>
            数据由中国人民银行历年《金融机构人民币信贷收支表》住户贷款余额环比差值计算，正值代表居民当月净借入贷款，负值代表当月净偿还贷款（提前还贷与新增不足叠加）。
          </p>
          <p>
            默认展示 8 月历年同期（2026 年 8 月录得 −2,008 亿元，为 2015 年以来 8 月首次转负），可通过右上角下拉自由切换 1–12 月任意月份对比。
          </p>
        </>
      }
    >
      <div className="re-kpi-grid">
        <div className="re-kpi-card">
          <span className="re-meta">{summary.latest.ym} 居民新增贷款</span>
          <span className="re-kpi-val">{fmtSignedYi(summary.latest.incYi)}</span>
          <span className="re-meta">
            {summary.latest.incYi < 0 ? '当月居民整体净偿还债务' : '当月居民净增贷款'}
          </span>
        </div>
        <div className="re-kpi-card">
          <span className="re-meta">历年 {month} 月峰值</span>
          <span className="re-kpi-val">{fmtSignedYi(summary.peak.incYi)}</span>
          <span className="re-meta">出现于 {summary.peak.ym}</span>
        </div>
        <div className="re-kpi-card">
          <span className="re-meta">历年 {month} 月最低</span>
          <span className="re-kpi-val">{fmtSignedYi(summary.trough.incYi)}</span>
          <span className="re-meta">出现于 {summary.trough.ym}</span>
        </div>
      </div>

      <div className="re-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={summary.rows} margin={{ left: 4, right: 16, top: 14, bottom: 4 }}>
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis dataKey="ym" {...SHARP_X_AXIS_PROPS} />
            <YAxis
              width={54}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => `${v}`}
            />
            <ReferenceLine y={0} {...SHARP_ZERO_LINE_PROPS} />
            <Tooltip
              cursor={SHARP_BAR_CURSOR}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as HouseholdMonthlyLoanPoint | undefined;
                if (!active || !row) return null;
                return (
                  <RealEstateTooltipCard
                    title={`居民部门新增贷款（${month} 月）`}
                    date={row.ym}
                    rows={[
                      {
                        label: '当月净增量',
                        value: fmtSignedYi(row.incYi),
                        color: row.incYi < 0 ? SHARP_PALETTE.crimson : SHARP_PALETTE.cobalt,
                      },
                    ]}
                  />
                );
              }}
            />
            <Bar
              dataKey="incYi"
              radius={SHARP_BAR_RADIUS}
              maxBarSize={32}
              isAnimationActive={false}
            >
              {summary.rows.map((entry) => (
                <Cell
                  key={entry.ym}
                  fill={entry.incYi < 0 ? SHARP_PALETTE.crimson : SHARP_PALETTE.cobalt}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </RealEstateChartCard>
  );
}

/** 楼市观察全国宏观补充层：开发投资、居民杠杆率、中美 DSR 与历年同月居民新增贷款。 */
export function NationalMacroCharts() {
  return (
    <>
      <RealEstateDevInvestCard />
      <HouseholdLeverageCard />
      <PrivateDsrCompareCard />
      <HouseholdSameMonthLoanCard />
    </>
  );
}
