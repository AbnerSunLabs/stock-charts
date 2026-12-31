'use client';

import { useMemo, useState } from 'react';
import { Empty, Segmented } from 'antd';
import {
  CartesianGrid,
  Line,
  LineChart,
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
import {
  addMonthsYM,
  formatYMCN,
  ymKey,
} from '@/lib/family-finance/mortgage-date';
import {
  buildComparisonMonthLookup,
  type ComparisonMonthLookupEntry,
} from '@/lib/family-finance/mortgage-engine';
import {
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

type ChartMetric = 'monthly' | 'remaining';

interface MortgageComparisonChartProps {
  prepayDate: string;
  basePortfolio: PortfolioSimulation;
  reducePortfolio: PortfolioSimulation;
  shortenPortfolio: PortfolioSimulation;
  baseRows: CombinedMonthlyRow[];
  reduceRows: CombinedMonthlyRow[];
  shortenRows: CombinedMonthlyRow[];
}

const CHART_SERIES = [
  {
    key: 'base' as const,
    label: '不提前还',
    color: SHARP_PALETTE.slate,
    strokeWidth: SHARP_STROKE.reference,
    dashed: true,
  },
  {
    key: 'reduce' as const,
    label: '减少月供',
    color: '#4f46e5',
    strokeWidth: SHARP_STROKE.primary,
    dashed: false,
  },
  {
    key: 'shorten' as const,
    label: '缩短期限',
    color: SHARP_PALETTE.teal,
    strokeWidth: SHARP_STROKE.primary,
    dashed: false,
  },
] as const;

/** 计算横轴均匀年份刻度（对齐楼市观察锐利投研风 X 轴节奏）。 */
function buildYearTicks(entries: readonly ComparisonMonthLookupEntry[]): number[] {
  if (entries.length === 0) return [];
  const lastIdx = entries[entries.length - 1].monthIdx;
  if (lastIdx <= 12) {
    return entries.map(e => e.monthIdx);
  }
  const totalYears = Math.max(1, Math.ceil(lastIdx / 12));
  const yearStep = totalYears <= 8 ? 1 : totalYears <= 16 ? 2 : totalYears <= 25 ? 4 : 5;

  const ticks: number[] = [];
  for (const entry of entries) {
    const year = Number(entry.ym.slice(0, 4));
    const month = entry.ym.slice(5, 7);
    if (entry.monthIdx === 0 || (month === '01' && year % yearStep === 0)) {
      if (ticks.length === 0 || entry.monthIdx - ticks[ticks.length - 1] >= Math.max(6, yearStep * 6)) {
        ticks.push(entry.monthIdx);
      }
    }
  }
  if (ticks.length === 0) ticks.push(0);
  return ticks;
}

/** 锐利投研风 Tooltip（对齐楼市观察 .re-tooltip 样式，隐藏态立即返回 null 不泄露金额）。 */
function MortgageChartTooltip({
  active,
  payload,
  metric,
  liveVisible,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ComparisonMonthLookupEntry }>;
  metric: ChartMetric;
  liveVisible: boolean;
}) {
  if (!active || !liveVisible) return null;
  const entry = payload?.[0]?.payload;
  if (!entry) return null;

  return (
    <div className="mortgage-editorial-tooltip" role="status" aria-live="polite" aria-atomic="true">
      <div className="mortgage-editorial-tooltip__head">
        <span>{metric === 'monthly' ? '月供对比' : '剩余本金对比'}</span>
        <span>{formatYMCN(entry.ym)}</span>
      </div>
      {CHART_SERIES.map(item => (
        <div key={item.key} className="mortgage-editorial-tooltip__row">
          <span className="mortgage-editorial-tooltip__label">
            <span
              className="mortgage-editorial-tooltip__chip"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
            {item.label}
          </span>
          <span className="mortgage-editorial-tooltip__val">
            {liveVisible ? formatCny(entry[item.key]) : MASKED_AMOUNT}
          </span>
        </div>
      ))}
    </div>
  );
}

/** 折线本体：完全复用楼市观察 Recharts + sharp-chart-theme 视觉规范。 */
function ComparisonLineBody({
  entries,
  startYM,
  metric,
  liveVisible,
}: {
  entries: readonly ComparisonMonthLookupEntry[];
  startYM: string;
  metric: ChartMetric;
  liveVisible: boolean;
}) {
  const fadedVisible = useFamilyAmountVisibility();
  const xTicks = useMemo(() => buildYearTicks(entries), [entries]);
  const lastMonthIdx = entries.length > 0 ? entries[entries.length - 1].monthIdx : 0;

  return (
    <div className="h-[268px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={entries as ComparisonMonthLookupEntry[]}
          margin={{ top: 10, right: 14, left: 4, bottom: 4 }}
        >
          <CartesianGrid {...SHARP_GRID_PROPS} />
          <XAxis
            dataKey="monthIdx"
            type="number"
            domain={[0, Math.max(1, lastMonthIdx)]}
            ticks={xTicks}
            allowDecimals={false}
            {...SHARP_X_AXIS_PROPS}
            tickFormatter={(v: number) => {
              const idx = Math.round(Number(v));
              return Number.isFinite(idx)
                ? addMonthsYM(startYM, idx).slice(0, 4)
                : '';
            }}
          />
          <YAxis
            width={62}
            domain={[0, 'auto']}
            {...SHARP_Y_AXIS_PROPS}
            tickFormatter={(v: number) =>
              formatCompactCny(Number(v), {
                visible: fadedVisible && liveVisible,
              })
            }
          />
          <Tooltip
            cursor={liveVisible ? SHARP_CROSSHAIR_CURSOR : false}
            content={props => (
              <MortgageChartTooltip
                active={props.active}
                payload={props.payload as ReadonlyArray<{ payload?: ComparisonMonthLookupEntry }> | undefined}
                metric={metric}
                liveVisible={liveVisible}
              />
            )}
          />
          {CHART_SERIES.map(item => (
            <Line
              key={item.key}
              type="linear"
              dataKey={item.key}
              name={item.label}
              stroke={item.color}
              strokeWidth={item.strokeWidth}
              strokeDasharray={item.dashed ? '4 3' : undefined}
              dot={false}
              activeDot={
                liveVisible
                  ? sharpActiveDot(item.color, item.dashed ? 3 : 3.5)
                  : false
              }
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** 三方案双视角对比折线图（遵循楼市观察刊物白纸风图表样式）。 */
export function MortgageComparisonChart({
  prepayDate,
  basePortfolio,
  reducePortfolio,
  shortenPortfolio,
  baseRows,
  reduceRows,
  shortenRows,
}: MortgageComparisonChartProps) {
  const amountsVisible = useFamilyAmountVisibility();
  const [metric, setMetric] = useState<ChartMetric>('monthly');
  const startYM = ymKey(prepayDate);

  const fullLookup = useMemo(
    () =>
      buildComparisonMonthLookup(
        prepayDate,
        metric,
        basePortfolio,
        reducePortfolio,
        shortenPortfolio,
        baseRows,
        reduceRows,
        shortenRows
      ),
    [
      prepayDate,
      metric,
      basePortfolio,
      reducePortfolio,
      shortenPortfolio,
      baseRows,
      reduceRows,
      shortenRows,
    ]
  );

  return (
    <div className="mt-4 rounded-xl border border-slate-200/80 bg-white px-6 py-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="m-0 text-base font-bold tracking-tight text-slate-900">
            三方案走势对比
          </h4>
          <p className="mt-1 mb-0 text-xs text-slate-500">
            {metric === 'monthly'
              ? '按连续自然月展示后续合计常规月供变化'
              : '按连续自然月展示剩余总本金下降轨迹'}
          </p>
        </div>

        <Segmented
          value={metric}
          onChange={v => setMetric(v as ChartMetric)}
          options={[
            { label: '后续合计月供', value: 'monthly' },
            { label: '剩余总本金', value: 'remaining' },
          ]}
        />
      </div>

      {/* 无框单行图例：对齐楼市观察刊物白纸风 */}
      <div className="mb-2 flex flex-wrap items-center justify-end gap-4 text-xs text-slate-600">
        {CHART_SERIES.map(item => (
          <span key={item.key} className="inline-flex items-center gap-1.5 font-medium">
            <span
              className="inline-block h-2 w-2 rounded-[1.5px]"
              style={{
                backgroundColor: item.dashed ? 'transparent' : item.color,
                borderTop: item.dashed ? `2px dashed ${item.color}` : undefined,
                height: item.dashed ? 2 : 8,
                width: item.dashed ? 12 : 8,
              }}
              aria-hidden="true"
            />
            {item.label}
          </span>
        ))}
      </div>

      {fullLookup.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="所选日期后已无剩余期次可绘制走势"
        />
      ) : (
        <FamilyChartAmountFade>
          <ComparisonLineBody
            entries={fullLookup}
            startYM={startYM}
            metric={metric}
            liveVisible={amountsVisible}
          />
        </FamilyChartAmountFade>
      )}
    </div>
  );
}
