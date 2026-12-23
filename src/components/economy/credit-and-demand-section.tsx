'use client';

import { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceDot,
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
  sharpActiveDot,
} from '@/lib/charts/sharp-chart-theme';
import {
  buildFaiSummary,
  buildRetailSummary,
  buildTsfSummary,
  filterByDateSpan,
  formatSignedNumber,
} from '@/lib/economy/analytics';
import {
  FIXED_ASSET_INVEST_DATA,
  RETAIL_SALES_DATA,
  TSF_SECTOR_DATA,
} from '@/lib/economy/macro-dataset';
import type {
  EconomySpanOption,
  FixedAssetInvestPoint,
  RetailSalesPoint,
  TsfSectorPoint,
} from '@/lib/economy/types';

import { EconomyChartCard } from './economy-chart-card';
import { EconomyLayerHeader } from './economy-layer-header';
import { EconomyTooltipCard, type EconomyTooltipRow } from './economy-tooltip';
import { MoneySupplyCard } from './money-supply-card';
import { YouthUnemploymentCard } from './youth-unemployment-card';

type TsfSeriesKey = 'corp' | 'gov' | 'household';

const TSF_SPAN_OPTIONS: readonly { value: EconomySpanOption; label: string }[] = [
  { value: '3y', label: '3 年' },
  { value: '5y', label: '5 年' },
  { value: 'all', label: '全部' },
];

const MONTHLY_SPAN_OPTIONS: readonly { value: EconomySpanOption; label: string }[] = [
  { value: '1y', label: '1 年' },
  { value: '3y', label: '3 年' },
  { value: 'all', label: '全部' },
];

const TSF_SERIES_META: readonly { key: TsfSeriesKey; label: string; color: string }[] = [
  { key: 'corp', label: '企业部门', color: SHARP_PALETTE.cobalt },
  { key: 'gov', label: '政府部门', color: SHARP_PALETTE.crimson },
  { key: 'household', label: '居民部门', color: SHARP_PALETTE.teal },
];

const RETAIL_NEG_GRADIENT_ID = 'eco-retail-neg-grad';
const FAI_NEG_GRADIENT_ID = 'eco-fai-neg-grad';

function SpanToggle({
  options,
  value,
  onChange,
}: {
  options: readonly { value: EconomySpanOption; label: string }[];
  value: EconomySpanOption;
  onChange: (next: EconomySpanOption) => void;
}) {
  return (
    <div className="eco-segmented" role="group" aria-label="时间范围">
      {options.map((opt) => (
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

/** 图 3：政府、非金融企业与居民部门社融增量（12 个月滚动求和）。 */
function TsfSectorCard() {
  const [span, setSpan] = useState<EconomySpanOption>('all');
  const [hidden, setHidden] = useState<Record<TsfSeriesKey, boolean>>({
    corp: false,
    gov: false,
    household: false,
  });

  const summary = useMemo(() => buildTsfSummary(TSF_SECTOR_DATA), []);
  const chartData = useMemo(
    () => filterByDateSpan(TSF_SECTOR_DATA, (r) => r.ym, span),
    [span]
  );

  if (!summary) return null;
  const visibleYms = new Set(chartData.map((r) => r.ym));

  const toggleSeries = (key: TsfSeriesKey): void => {
    setHidden((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <EconomyChartCard
      anchorId="tsfHeading"
      title="政府、非金融企业与居民部门社融增量"
      subtitle="按过往 12 个月滚动求和（万亿元），剥离季节波动，对比三部门加杠杆与去杠杆节奏"
      asOfDate={`${summary.latest.ym}（过往 12 个月滚动和）`}
      controls={<SpanToggle options={TSF_SPAN_OPTIONS} value={span} onChange={setSpan} />}
      legend={
        <div className="eco-legend-row" role="group" aria-label="部门系列开关">
          {TSF_SERIES_META.map((item) => (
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
            数据源自中国人民银行《社会融资规模增量统计表》与《金融机构人民币信贷收支表》，采用过去 12 个月滚动求和消除春节与季末冲量效应。
          </p>
          <p>
            拆解口径：政府部门 = 社融政府债券净融资 12 个月滚动和；居民部门 = 住户人民币贷款余额较上年同月净增量（转负代表居民整体净偿还）；非金融企业部门 = 社融总增量扣除政府债券、住户贷款及银行端贷款核销与资产支持证券后的实体企业净融资。
          </p>
        </>
      }
    >
      <div className="eco-kpi-grid">
        <div className="eco-kpi-card">
          <span className="eco-meta">{summary.latest.ym} 非金融企业部门</span>
          <span className="eco-kpi-val">{summary.latest.corp.toFixed(2)} 万亿</span>
          <span className="eco-meta">
            历史峰值 {summary.corpPeak.value.toFixed(2)} 万亿（{summary.corpPeak.ym}）
          </span>
        </div>
        <div className="eco-kpi-card">
          <span className="eco-meta">{summary.latest.ym} 政府部门（政府债券）</span>
          <span className="eco-kpi-val eco-kpi-val--cn">
            {summary.latest.gov.toFixed(2)} 万亿
          </span>
          <span className="eco-meta">
            历史峰值 {summary.govPeak.value.toFixed(2)} 万亿（{summary.govPeak.ym}）
          </span>
        </div>
        <div className="eco-kpi-card">
          <span className="eco-meta">{summary.latest.ym} 居民部门（住户贷款）</span>
          <span
            className={`eco-kpi-val ${summary.latest.household < 0 ? 'eco-kpi-val--neg' : ''}`}
          >
            {summary.latest.household.toFixed(2)} 万亿
          </span>
          <span className="eco-meta">
            峰值 {summary.householdPeak.value.toFixed(2)} 万亿（{summary.householdPeak.ym}）
            {summary.latest.household < 0 ? '，现已转负' : ''}
          </span>
        </div>
      </div>

      <div className="eco-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ left: 4, right: 16, top: 18, bottom: 4 }}>
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis dataKey="ym" {...SHARP_X_AXIS_PROPS} minTickGap={28} />
            <YAxis
              width={50}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => `${v}万亿`}
            />
            <ReferenceLine y={0} {...SHARP_ZERO_LINE_PROPS} />
            <Tooltip
              cursor={SHARP_CROSSHAIR_CURSOR}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as TsfSectorPoint | undefined;
                if (!active || !row) return null;
                const visibleRows = TSF_SERIES_META.filter((item) => !hidden[item.key]).map(
                  (item) => ({
                    label: item.label,
                    value: `${row[item.key].toFixed(2)} 万亿`,
                    color: item.color,
                  })
                );
                return (
                  <EconomyTooltipCard
                    title={row.ym}
                    subtitle="12 个月滚动和"
                    rows={visibleRows}
                    note={`全口径社融 12 个月增量合计：${row.total.toFixed(2)} 万亿`}
                  />
                );
              }}
            />
            {!hidden.corp ? (
              <Line
                type="linear"
                dataKey="corp"
                name="企业部门"
                stroke={SHARP_PALETTE.cobalt}
                strokeWidth={SHARP_STROKE.primary}
                dot={false}
                activeDot={sharpActiveDot(SHARP_PALETTE.cobalt)}
                isAnimationActive={false}
              />
            ) : null}
            {!hidden.gov ? (
              <Line
                type="linear"
                dataKey="gov"
                name="政府部门"
                stroke={SHARP_PALETTE.crimson}
                strokeWidth={SHARP_STROKE.primary}
                dot={false}
                activeDot={sharpActiveDot(SHARP_PALETTE.crimson)}
                isAnimationActive={false}
              />
            ) : null}
            {!hidden.household ? (
              <Line
                type="linear"
                dataKey="household"
                name="居民部门"
                stroke={SHARP_PALETTE.teal}
                strokeWidth={SHARP_STROKE.primary}
                dot={false}
                activeDot={sharpActiveDot(SHARP_PALETTE.teal)}
                isAnimationActive={false}
              />
            ) : null}
            {!hidden.corp && visibleYms.has(summary.corpPeak.ym) ? (
              <ReferenceDot
                x={summary.corpPeak.ym}
                y={summary.corpPeak.value}
                r={3.5}
                fill={SHARP_PALETTE.cobalt}
                stroke="var(--bg-card)"
                strokeWidth={1.5}
              />
            ) : null}
            {!hidden.gov && visibleYms.has(summary.govPeak.ym) ? (
              <ReferenceDot
                x={summary.govPeak.ym}
                y={summary.govPeak.value}
                r={3.5}
                fill={SHARP_PALETTE.crimson}
                stroke="var(--bg-card)"
                strokeWidth={1.5}
              />
            ) : null}
            {!hidden.household && visibleYms.has(summary.householdPeak.ym) ? (
              <ReferenceDot
                x={summary.householdPeak.ym}
                y={summary.householdPeak.value}
                r={3.5}
                fill={SHARP_PALETTE.teal}
                stroke="var(--bg-card)"
                strokeWidth={1.5}
              />
            ) : null}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </EconomyChartCard>
  );
}

interface RetailChartDatum extends RetailSalesPoint {
  negYoy: number;
}

/** 图 4：中国社会消费品零售总额当月同比。 */
function RetailSalesCard() {
  const [span, setSpan] = useState<EconomySpanOption>('all');
  const summary = useMemo(() => buildRetailSummary(RETAIL_SALES_DATA), []);
  const chartData = useMemo<RetailChartDatum[]>(
    () =>
      filterByDateSpan(RETAIL_SALES_DATA, (r) => r.ym, span).map((r) => ({
        ...r,
        negYoy: Math.min(r.yoy, 0),
      })),
    [span]
  );

  if (!summary) return null;

  return (
    <EconomyChartCard
      anchorId="retailHeading"
      title="中国社会消费品零售总额当月同比"
      subtitle="反映居民终端消费景气度的月度名义同比增速（%），0% 虚线为荣枯分界"
      asOfDate={`${summary.latest.ym}（月频）`}
      controls={
        <SpanToggle options={MONTHLY_SPAN_OPTIONS} value={span} onChange={setSpan} />
      }
      notes={
        <>
          <p>
            数据源自国家统计局月度《社会消费品零售总额》公报（经东方财富宏观数据中心同步）。
          </p>
          <p>
            按照国家统计局制度，每年 1 月不单独发布社零数据，1—2 月合并发布，因此每年 2 月节点取 1—2 月累计同比。
          </p>
        </>
      }
    >
      <div className="eco-kpi-grid">
        <div className="eco-kpi-card">
          <span className="eco-meta">{summary.latest.ym} 社零当月同比</span>
          <span className="eco-kpi-val eco-kpi-val--accent">
            {formatSignedNumber(summary.latest.yoy, 1, '%')}
          </span>
          <span className="eco-meta">
            {summary.previous
              ? `前值（${summary.previous.ym}）${formatSignedNumber(summary.previous.yoy, 1, '%')}`
              : '—'}
          </span>
        </div>
        <div className="eco-kpi-card">
          <span className="eco-meta">{summary.latest.ym} 当月零售总额</span>
          <span className="eco-kpi-val">
            {summary.latest.total != null
              ? `${summary.latest.total.toLocaleString('zh-CN', { maximumFractionDigits: 1 })} 亿`
              : '—'}
          </span>
          <span className="eco-meta">
            年内累计同比 {formatSignedNumber(summary.latest.accYoy, 1, '%')}
          </span>
        </div>
      </div>

      <div className="eco-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ left: 0, right: 16, top: 14, bottom: 4 }}>
            <defs>
              <linearGradient id={RETAIL_NEG_GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SHARP_PALETTE.crimson} stopOpacity={0.03} />
                <stop offset="100%" stopColor={SHARP_PALETTE.crimson} stopOpacity={0.22} />
              </linearGradient>
            </defs>
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis dataKey="ym" {...SHARP_X_AXIS_PROPS} minTickGap={24} />
            <YAxis
              width={44}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => `${v}%`}
            />
            <ReferenceLine y={0} {...SHARP_ZERO_LINE_PROPS} />
            <Tooltip
              cursor={SHARP_CROSSHAIR_CURSOR}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as RetailChartDatum | undefined;
                if (!active || !row) return null;
                const rows: EconomyTooltipRow[] = [
                  {
                    label: '社零当月同比',
                    value: formatSignedNumber(row.yoy, 1, '%'),
                    color: SHARP_PALETTE.violet,
                  },
                ];
                if (row.total != null) {
                  rows.push({
                    label: '当月零售额',
                    value: `${row.total.toLocaleString('zh-CN', { maximumFractionDigits: 1 })} 亿`,
                    color: SHARP_PALETTE.slate,
                  });
                }
                if (row.accYoy != null) {
                  rows.push({
                    label: '年内累计同比',
                    value: formatSignedNumber(row.accYoy, 1, '%'),
                    color: '#94a3b8',
                  });
                }
                return (
                  <EconomyTooltipCard
                    title={row.ym}
                    subtitle={row.isCombinedJanFeb ? '1—2 月合并' : undefined}
                    rows={rows}
                  />
                );
              }}
            />
            <Area
              type="linear"
              dataKey="negYoy"
              fill={`url(#${RETAIL_NEG_GRADIENT_ID})`}
              stroke="none"
              baseValue={0}
              activeDot={false}
              isAnimationActive={false}
            />
            <Line
              type="linear"
              dataKey="yoy"
              name="社零当月同比"
              stroke={SHARP_PALETTE.violet}
              strokeWidth={SHARP_STROKE.primary}
              dot={false}
              activeDot={sharpActiveDot(SHARP_PALETTE.violet)}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </EconomyChartCard>
  );
}

interface FaiChartDatum extends FixedAssetInvestPoint {
  negYoy: number;
}

/** 图 5：中国固定资产投资累计同比。 */
function FixedAssetInvestCard() {
  const [span, setSpan] = useState<EconomySpanOption>('all');
  const summary = useMemo(() => buildFaiSummary(FIXED_ASSET_INVEST_DATA), []);
  const chartData = useMemo<FaiChartDatum[]>(
    () =>
      filterByDateSpan(FIXED_ASSET_INVEST_DATA, (r) => r.ym, span).map((r) => ({
        ...r,
        negYoy: Math.min(r.yoy, 0),
      })),
    [span]
  );

  if (!summary) return null;

  return (
    <EconomyChartCard
      anchorId="faiHeading"
      title="中国固定资产投资累计同比"
      subtitle="全国固定资产投资（不含农户）按可比口径计算的年内累计同比增速（%）"
      asOfDate={`${summary.latest.ym}（每年 2—12 月共 11 期）`}
      controls={
        <SpanToggle options={MONTHLY_SPAN_OPTIONS} value={span} onChange={setSpan} />
      }
      notes={
        <>
          <p>
            数据源自国家统计局月度《全国固定资产投资（不含农户）基本情况》公报，增速均为官方按可比口径发布的年内累计同比。
          </p>
          <p>
            固定资产投资覆盖制造业、基础设施与房地产开发三大板块，累计同比持续转负反映企业扩产与地产投资意愿偏弱。
          </p>
        </>
      }
    >
      <div className="eco-kpi-grid">
        <div className="eco-kpi-card">
          <span className="eco-meta">{summary.latest.ym} 固定资产投资累计同比</span>
          <span
            className={`eco-kpi-val ${summary.latest.yoy < 0 ? 'eco-kpi-val--neg' : 'eco-kpi-val--accent'}`}
          >
            {formatSignedNumber(summary.latest.yoy, 1, '%')}
          </span>
          <span className="eco-meta">
            {summary.previous && summary.deltaPp != null
              ? `较前值（${summary.previous.ym} ${formatSignedNumber(summary.previous.yoy, 1, '%')}）变化 ${formatSignedNumber(summary.deltaPp, 1, ' 个百分点')}`
              : '—'}
          </span>
        </div>
        <div className="eco-kpi-card">
          <span className="eco-meta">{summary.latest.ym} 年内累计完成额</span>
          <span className="eco-kpi-val">
            {summary.latest.amount != null
              ? `${Math.round(summary.latest.amount).toLocaleString('zh-CN')} 亿`
              : '—'}
          </span>
          <span className="eco-meta">全国固定资产投资（不含农户）</span>
        </div>
      </div>

      <div className="eco-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ left: 0, right: 16, top: 14, bottom: 4 }}>
            <defs>
              <linearGradient id={FAI_NEG_GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SHARP_PALETTE.crimson} stopOpacity={0.03} />
                <stop offset="100%" stopColor={SHARP_PALETTE.crimson} stopOpacity={0.22} />
              </linearGradient>
            </defs>
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis dataKey="ym" {...SHARP_X_AXIS_PROPS} minTickGap={24} />
            <YAxis
              width={44}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => `${v}%`}
            />
            <ReferenceLine y={0} {...SHARP_ZERO_LINE_PROPS} />
            <Tooltip
              cursor={SHARP_CROSSHAIR_CURSOR}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as FaiChartDatum | undefined;
                if (!active || !row) return null;
                const monthNum = Number.parseInt(row.ym.slice(5), 10);
                const rows: EconomyTooltipRow[] = [
                  {
                    label: '固定资产投资同比',
                    value: formatSignedNumber(row.yoy, 1, '%'),
                    color: SHARP_PALETTE.cobalt,
                  },
                ];
                if (row.amount != null) {
                  rows.push({
                    label: '累计完成额',
                    value: `${Math.round(row.amount).toLocaleString('zh-CN')} 亿`,
                    color: SHARP_PALETTE.slate,
                  });
                }
                return (
                  <EconomyTooltipCard
                    title={row.ym}
                    subtitle={`1—${monthNum} 月累计`}
                    rows={rows}
                  />
                );
              }}
            />
            <Area
              type="linear"
              dataKey="negYoy"
              fill={`url(#${FAI_NEG_GRADIENT_ID})`}
              stroke="none"
              baseValue={0}
              activeDot={false}
              isAnimationActive={false}
            />
            <Line
              type="linear"
              dataKey="yoy"
              name="固定资产投资累计同比"
              stroke={SHARP_PALETTE.cobalt}
              strokeWidth={SHARP_STROKE.primary}
              dot={false}
              activeDot={sharpActiveDot(SHARP_PALETTE.cobalt)}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </EconomyChartCard>
  );
}

/**
 * 宏观传导链第 2—4 层（方案 A）：
 * 02 货币与信用（M1/M2 → 社融分部门）→ 03 实体需求（固定资产投资 → 社零消费）→ 04 就业与预期（青年失业率）。
 */
export function CreditAndDemandSection() {
  return (
    <>
      <div className="eco-layer" aria-labelledby="layerMoneyCredit">
        <EconomyLayerHeader
          id="layerMoneyCredit"
          step="02"
          title="货币与信用 · 钱活不活、谁在借钱"
          description="看宽货币是否转化为活钱与实体融资，区分政府托底与私营缩表"
        />
        <MoneySupplyCard />
        <TsfSectorCard />
      </div>

      <div className="eco-layer" aria-labelledby="layerDemand">
        <EconomyLayerHeader
          id="layerDemand"
          step="03"
          title="实体需求 · 钱有没有变成支出"
          description="从企业投资扩产到居民终端消费，观察内需引擎真实冷暖"
        />
        <FixedAssetInvestCard />
        <RetailSalesCard />
      </div>

      <div className="eco-layer" aria-labelledby="layerLabor">
        <EconomyLayerHeader
          id="layerLabor"
          step="04"
          title="就业与预期 · 周期的落脚点"
          description="对照全球主要经济体青年就业温度，回看居民借贷与消费意愿根源"
        />
        <YouthUnemploymentCard />
      </div>
    </>
  );
}
