'use client';

import { useMemo, useState } from 'react';
import { Empty } from 'antd';
import {
  Bar,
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
import type {
  CombinedMonthlyRow,
  PortfolioSimulation,
} from '@/types/family-mortgage';
import {
  formatCompactCny,
  formatCny,
  MASKED_AMOUNT,
} from '@/lib/family-finance/format';
import { round2, ymKey } from '@/lib/family-finance/mortgage-date';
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
  sharpActiveDot,
} from '@/lib/charts/sharp-chart-theme';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyChartAmountFade } from '@/components/family/family-chart-amount-fade';

type ChartMetric = 'annual' | 'remaining';
type SeriesKey = 'base' | 'reduce' | 'shorten';

interface MortgageComparisonChartProps {
  prepayDate: string;
  basePortfolio: PortfolioSimulation;
  reducePortfolio: PortfolioSimulation;
  shortenPortfolio: PortfolioSimulation;
  baseRows: CombinedMonthlyRow[];
  reduceRows: CombinedMonthlyRow[];
  shortenRows: CombinedMonthlyRow[];
}

interface AnnualComparisonRow {
  year: string;
  baseAnnual: number;
  reduceAnnual: number;
  shortenAnnual: number;
  baseRem: number;
  reduceRem: number;
  shortenRem: number;
}

const CHART_SERIES = [
  {
    key: 'base' as const,
    label: '不提前还',
    color: SHARP_PALETTE.slate,
    dashed: true,
  },
  {
    key: 'reduce' as const,
    label: '减少月供',
    color: SHARP_PALETTE.cobalt,
    dashed: false,
  },
  {
    key: 'shorten' as const,
    label: '缩短期限',
    color: SHARP_PALETTE.teal,
    dashed: false,
  },
] as const;

/** 将三方案月度明细按自然年聚合为年度常规还款额与年末剩余本金。 */
function buildAnnualComparisonRows(
  startYM: string,
  baseRows: readonly CombinedMonthlyRow[],
  reduceRows: readonly CombinedMonthlyRow[],
  shortenRows: readonly CombinedMonthlyRow[]
): {
  rows: AnnualComparisonRow[];
  shortenPayoffYear: string | null;
  basePayoffYear: string | null;
} {
  const startYear = Number(startYM.slice(0, 4));
  let maxYear = startYear;
  let hasAny = false;

  const scanMax = (list: readonly CombinedMonthlyRow[]): string | null => {
    let lastYear: string | null = null;
    for (const r of list) {
      if (r.ym < startYM) continue;
      hasAny = true;
      const yStr = r.ym.slice(0, 4);
      const yNum = Number(yStr);
      if (yNum > maxYear) maxYear = yNum;
      if (r.regularPayment > 0.005 || r.principal > 0.005 || r.remainingPrincipal > 0.005) {
        lastYear = yStr;
      }
    }
    return lastYear;
  };

  const basePayoffYear = scanMax(baseRows);
  scanMax(reduceRows);
  const shortenPayoffYear = scanMax(shortenRows);

  if (!hasAny) {
    return { rows: [], shortenPayoffYear: null, basePayoffYear: null };
  }

  const indexPlan = (list: readonly CombinedMonthlyRow[]) => {
    const annualSum = new Map<string, number>();
    const yearEndRem = new Map<string, number>();
    let firstYearWithData: number | null = null;
    let firstRem = 0;

    for (const r of list) {
      if (r.ym < startYM) continue;
      const yStr = r.ym.slice(0, 4);
      const yNum = Number(yStr);
      if (firstYearWithData === null) {
        firstYearWithData = yNum;
        firstRem = r.remainingPrincipal;
      }
      annualSum.set(yStr, round2((annualSum.get(yStr) ?? 0) + r.regularPayment));
      yearEndRem.set(yStr, round2(r.remainingPrincipal));
    }
    return { annualSum, yearEndRem, firstYearWithData, firstRem };
  };

  const bIdx = indexPlan(baseRows);
  const rIdx = indexPlan(reduceRows);
  const sIdx = indexPlan(shortenRows);

  const resolveRem = (
    idx: ReturnType<typeof indexPlan>,
    yrNum: number,
    prevRem: number | null
  ): number => {
    const key = String(yrNum);
    const exact = idx.yearEndRem.get(key);
    if (exact !== undefined) return exact;
    if (idx.firstYearWithData !== null && yrNum < idx.firstYearWithData) {
      return idx.firstRem;
    }
    return prevRem !== null ? 0 : 0;
  };

  const rows: AnnualComparisonRow[] = [];
  let prevB: number | null = null;
  let prevR: number | null = null;
  let prevS: number | null = null;

  for (let yr = startYear; yr <= maxYear; yr += 1) {
    const key = String(yr);
    const baseRem = resolveRem(bIdx, yr, prevB);
    const reduceRem = resolveRem(rIdx, yr, prevR);
    const shortenRem = resolveRem(sIdx, yr, prevS);
    prevB = baseRem;
    prevR = reduceRem;
    prevS = shortenRem;

    rows.push({
      year: key,
      baseAnnual: bIdx.annualSum.get(key) ?? 0,
      reduceAnnual: rIdx.annualSum.get(key) ?? 0,
      shortenAnnual: sIdx.annualSum.get(key) ?? 0,
      baseRem,
      reduceRem,
      shortenRem,
    });
  }

  return { rows, shortenPayoffYear, basePayoffYear };
}

/** 刊物白纸风 Tooltip（对齐楼市观察 .re-tooltip，含底部差额注脚，隐藏态立即返回 null）。 */
function MortgageAnnualTooltip({
  active,
  payload,
  metric,
  hidden,
  liveVisible,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: AnnualComparisonRow }>;
  metric: ChartMetric;
  hidden: Record<SeriesKey, boolean>;
  liveVisible: boolean;
}) {
  if (!active || !liveVisible) return null;
  const entry = payload?.[0]?.payload;
  if (!entry) return null;

  const isAnnual = metric === 'annual';
  const valOf = (k: SeriesKey): number => {
    if (isAnnual) {
      return k === 'base'
        ? entry.baseAnnual
        : k === 'reduce'
          ? entry.reduceAnnual
          : entry.shortenAnnual;
    }
    return k === 'base'
      ? entry.baseRem
      : k === 'reduce'
        ? entry.reduceRem
        : entry.shortenRem;
  };

  const baseVal = valOf('base');
  const redDiff = round2(Math.max(0, baseVal - valOf('reduce')));
  const shoDiff = round2(Math.max(0, baseVal - valOf('shorten')));

  const visibleSeries = CHART_SERIES.filter(item => !hidden[item.key]);
  if (visibleSeries.length === 0) return null;

  return (
    <div
      className="family-editorial-tooltip"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="family-editorial-tooltip__head">
        <span>{isAnnual ? '年度还款额' : '年末剩余本金'}</span>
        <span className="family-editorial-tooltip__date">{entry.year} 年</span>
      </div>
      {visibleSeries.map(item => (
        <div key={item.key} className="family-editorial-tooltip__row">
          <span className="family-editorial-tooltip__label">
            <span
              className="family-editorial-tooltip__chip"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
            {item.label}
          </span>
          <span className="family-editorial-tooltip__val">
            {liveVisible ? formatCny(valOf(item.key)) : MASKED_AMOUNT}
          </span>
        </div>
      ))}
      <div className="family-editorial-tooltip__note">
        {isAnnual ? '较基准当年少付' : '较基准少欠本金'}：减少月供{' '}
        {formatCompactCny(redDiff, { visible: liveVisible })} · 缩短期限{' '}
        {formatCompactCny(shoDiff, { visible: liveVisible })}
      </div>
    </div>
  );
}

/** 柱线 / 折线画布本体：严格复用 sharp-chart-theme 视觉配置。 */
function ComparisonAnnualBody({
  rows,
  metric,
  hidden,
  shortenPayoffYear,
  showPayoffPin,
  liveVisible,
}: {
  rows: readonly AnnualComparisonRow[];
  metric: ChartMetric;
  hidden: Record<SeriesKey, boolean>;
  shortenPayoffYear: string | null;
  showPayoffPin: boolean;
  liveVisible: boolean;
}) {
  const fadedVisible = useFamilyAmountVisibility();
  const isAnnual = metric === 'annual';
  const yTickFormatter = (v: number) =>
    formatCompactCny(Number(v), { visible: fadedVisible && liveVisible });

  return (
    <div className="family-editorial-chart-wrap h-[272px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        {isAnnual ? (
          <ComposedChart
            data={rows as AnnualComparisonRow[]}
            margin={{ top: 18, right: 14, left: 4, bottom: 4 }}
            barGap={2}
          >
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis dataKey="year" {...SHARP_X_AXIS_PROPS} minTickGap={22} />
            <YAxis
              width={58}
              domain={[0, 'auto']}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={yTickFormatter}
            />
            {showPayoffPin && shortenPayoffYear && !hidden.shorten ? (
              <ReferenceLine
                x={shortenPayoffYear}
                {...SHARP_BENCHMARK_LINE_PROPS}
                label={{
                  value: `${shortenPayoffYear} 缩短期限结清`,
                  position: 'insideTopRight',
                  fill: '#525866',
                  fontSize: 11,
                }}
              />
            ) : null}
            <Tooltip
              cursor={liveVisible ? SHARP_BAR_CURSOR : false}
              content={props => (
                <MortgageAnnualTooltip
                  active={props.active}
                  payload={
                    props.payload as
                      | ReadonlyArray<{ payload?: AnnualComparisonRow }>
                      | undefined
                  }
                  metric="annual"
                  hidden={hidden}
                  liveVisible={liveVisible}
                />
              )}
            />
            {!hidden.reduce ? (
              <Bar
                dataKey="reduceAnnual"
                name="减少月供"
                fill={SHARP_PALETTE.cobalt}
                fillOpacity={0.78}
                radius={SHARP_BAR_RADIUS}
                maxBarSize={14}
                isAnimationActive={false}
              />
            ) : null}
            {!hidden.shorten ? (
              <Bar
                dataKey="shortenAnnual"
                name="缩短期限"
                fill={SHARP_PALETTE.teal}
                fillOpacity={0.82}
                radius={SHARP_BAR_RADIUS}
                maxBarSize={14}
                isAnimationActive={false}
              />
            ) : null}
            {!hidden.base ? (
              <Line
                type="linear"
                dataKey="baseAnnual"
                name="不提前还"
                stroke={SHARP_PALETTE.slate}
                strokeWidth={1.5}
                strokeDasharray="4 3"
                dot={false}
                activeDot={
                  liveVisible ? sharpActiveDot(SHARP_PALETTE.slate, 3) : false
                }
                isAnimationActive={false}
              />
            ) : null}
          </ComposedChart>
        ) : (
          <LineChart
            data={rows as AnnualComparisonRow[]}
            margin={{ top: 18, right: 14, left: 4, bottom: 4 }}
          >
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis dataKey="year" {...SHARP_X_AXIS_PROPS} minTickGap={22} />
            <YAxis
              width={58}
              domain={[0, 'auto']}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={yTickFormatter}
            />
            {showPayoffPin && shortenPayoffYear && !hidden.shorten ? (
              <ReferenceLine
                x={shortenPayoffYear}
                {...SHARP_BENCHMARK_LINE_PROPS}
                label={{
                  value: `${shortenPayoffYear} 缩短期限结清`,
                  position: 'insideTopRight',
                  fill: '#525866',
                  fontSize: 11,
                }}
              />
            ) : null}
            <Tooltip
              cursor={liveVisible ? SHARP_CROSSHAIR_CURSOR : false}
              content={props => (
                <MortgageAnnualTooltip
                  active={props.active}
                  payload={
                    props.payload as
                      | ReadonlyArray<{ payload?: AnnualComparisonRow }>
                      | undefined
                  }
                  metric="remaining"
                  hidden={hidden}
                  liveVisible={liveVisible}
                />
              )}
            />
            {!hidden.shorten ? (
              <Line
                type="linear"
                dataKey="shortenRem"
                name="缩短期限"
                stroke={SHARP_PALETTE.teal}
                strokeWidth={SHARP_STROKE.primary}
                dot={false}
                activeDot={
                  liveVisible ? sharpActiveDot(SHARP_PALETTE.teal, 3.5) : false
                }
                isAnimationActive={false}
              />
            ) : null}
            {!hidden.reduce ? (
              <Line
                type="linear"
                dataKey="reduceRem"
                name="减少月供"
                stroke={SHARP_PALETTE.cobalt}
                strokeWidth={SHARP_STROKE.primary}
                dot={false}
                activeDot={
                  liveVisible ? sharpActiveDot(SHARP_PALETTE.cobalt, 3.5) : false
                }
                isAnimationActive={false}
              />
            ) : null}
            {!hidden.base ? (
              <Line
                type="linear"
                dataKey="baseRem"
                name="不提前还"
                stroke={SHARP_PALETTE.slate}
                strokeWidth={SHARP_STROKE.reference}
                strokeDasharray="4 3"
                dot={false}
                activeDot={
                  liveVisible ? sharpActiveDot(SHARP_PALETTE.slate, 3) : false
                }
                isAnimationActive={false}
              />
            ) : null}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

/** 三方案刊物年度柱线对比图（完全对齐「楼市观察」白纸风规范）。 */
export function MortgageComparisonChart({
  prepayDate,
  baseRows,
  reduceRows,
  shortenRows,
}: MortgageComparisonChartProps) {
  const amountsVisible = useFamilyAmountVisibility();
  const [metric, setMetric] = useState<ChartMetric>('annual');
  const [hidden, setHidden] = useState<Record<SeriesKey, boolean>>({
    base: false,
    reduce: false,
    shorten: false,
  });
  const startYM = ymKey(prepayDate);

  const { rows, shortenPayoffYear, basePayoffYear } = useMemo(
    () => buildAnnualComparisonRows(startYM, baseRows, reduceRows, shortenRows),
    [startYM, baseRows, reduceRows, shortenRows]
  );

  const showPayoffPin = Boolean(
    shortenPayoffYear && basePayoffYear && shortenPayoffYear < basePayoffYear
  );

  const toggleSeries = (key: SeriesKey) => {
    setHidden(prev => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <section className="family-editorial-surface mt-4" aria-label="三方案走势对比">
      <div>
        <h4 className="m-0 text-base font-bold tracking-tight text-[#1a1a1a]">
          三方案走势对比
        </h4>
        <p className="mt-1 mb-0 text-xs text-[#525866]">
          {metric === 'annual'
            ? '按自然年汇总后续常规还款额（柱体为两提前还方案，虚线为不提前还基准）'
            : '按自然年末展示三方案剩余总本金下降轨迹'}
        </p>
      </div>

      <div className="family-editorial-toolbar mt-3 mb-2">
        <div
          className="family-editorial-segmented"
          role="group"
          aria-label="三方案对比视角切换"
        >
          <button
            type="button"
            className="family-editorial-seg-btn"
            aria-pressed={metric === 'annual'}
            onClick={() => setMetric('annual')}
          >
            年度还款额
          </button>
          <button
            type="button"
            className="family-editorial-seg-btn"
            aria-pressed={metric === 'remaining'}
            onClick={() => setMetric('remaining')}
          >
            年末剩余本金
          </button>
        </div>

        <div
          className="family-editorial-legend-row"
          role="group"
          aria-label="三方案系列开关"
        >
          {CHART_SERIES.map(item => (
            <button
              key={item.key}
              type="button"
              className={`family-editorial-legend-btn${hidden[item.key] ? ' is-off' : ''}`}
              aria-pressed={!hidden[item.key]}
              onClick={() => toggleSeries(item.key)}
            >
              {item.dashed ? (
                <span
                  className="family-editorial-legend-dash"
                  aria-hidden="true"
                />
              ) : (
                <span
                  className="family-editorial-legend-swatch"
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
              )}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="所选日期后已无剩余期次可绘制走势"
        />
      ) : (
        <FamilyChartAmountFade>
          <ComparisonAnnualBody
            rows={rows}
            metric={metric}
            hidden={hidden}
            shortenPayoffYear={shortenPayoffYear}
            showPayoffPin={showPayoffPin}
            liveVisible={amountsVisible}
          />
        </FamilyChartAmountFade>
      )}
    </section>
  );
}
