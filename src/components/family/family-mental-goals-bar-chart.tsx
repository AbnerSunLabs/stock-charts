'use client';

import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { formatCompactCny, formatCny } from '@/lib/family-finance/format';
import { FAMILY_MENTAL_GOAL_COLORS } from '@/lib/family-finance/chart-colors';
import {
  SHARP_BAR_CURSOR,
  SHARP_BAR_RADIUS,
  SHARP_GRID_PROPS,
  SHARP_X_AXIS_PROPS,
  SHARP_Y_AXIS_PROPS,
} from '@/lib/charts/sharp-chart-theme';
import type { MentalGoalPriorityAggregate } from '@/types/family-finance';

type GoalSeriesKey = 'targetSum' | 'currentSum';

const GOAL_SERIES = [
  { key: 'targetSum' as const, label: '目标合计', color: FAMILY_MENTAL_GOAL_COLORS[0] },
  { key: 'currentSum' as const, label: '已达成', color: FAMILY_MENTAL_GOAL_COLORS[1] },
] as const;

interface FamilyMentalGoalsBarChartProps {
  aggregates: MentalGoalPriorityAggregate[];
  height?: number;
}

/** 刊物白纸风 Tooltip（对齐楼市观察 .re-tooltip，隐藏态不泄露量级与完成率）。 */
function MentalGoalsTooltip({
  active,
  payload,
  hidden,
  amountsVisible,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: MentalGoalPriorityAggregate }>;
  hidden: Record<GoalSeriesKey, boolean>;
  amountsVisible: boolean;
}) {
  if (!active) return null;
  const row = payload?.[0]?.payload;
  if (!row) return null;

  const visibleSeries = GOAL_SERIES.filter(item => !hidden[item.key]);
  if (visibleSeries.length === 0) return null;

  const rate =
    row.targetSum > 0 ? `${((row.currentSum / row.targetSum) * 100).toFixed(1)}%` : '—';

  return (
    <div
      className="family-editorial-tooltip"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="family-editorial-tooltip__head">
        <span>心理账户目标</span>
        <span className="family-editorial-tooltip__date">{row.priority}</span>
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
            {formatCny(row[item.key], { visible: amountsVisible })}
          </span>
        </div>
      ))}
      {amountsVisible ? (
        <div className="family-editorial-tooltip__note">当前完成率 {rate}</div>
      ) : null}
    </div>
  );
}

/**
 * 心理账户目标总览：按 P0/P1/P2 分组柱对比目标合计与已达成（对齐「楼市观察」刊物白纸风）。
 */
export function FamilyMentalGoalsBarChart({
  aggregates,
  height = 280,
}: FamilyMentalGoalsBarChartProps) {
  const amountsVisible = useFamilyAmountVisibility();
  const [hidden, setHidden] = useState<Record<GoalSeriesKey, boolean>>({
    targetSum: false,
    currentSum: false,
  });

  const toggleSeries = (key: GoalSeriesKey) => {
    setHidden(prev => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="family-mental-goals-chart-root">
      <div
        className="family-editorial-legend-row mb-2 justify-end"
        role="group"
        aria-label="目标柱图系列开关"
      >
        {GOAL_SERIES.map(item => (
          <button
            key={item.key}
            type="button"
            className={`family-editorial-legend-btn${hidden[item.key] ? ' is-off' : ''}`}
            aria-pressed={!hidden[item.key]}
            onClick={() => toggleSeries(item.key)}
          >
            <span
              className="family-editorial-legend-swatch"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div
        className="family-editorial-chart-wrap w-full"
        style={{ height: Math.max(220, height - 32) }}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={aggregates}
            margin={{ top: 10, right: 12, left: 2, bottom: 4 }}
            barGap={4}
          >
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis dataKey="priority" {...SHARP_X_AXIS_PROPS} />
            <YAxis
              width={56}
              domain={[0, 'auto']}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) =>
                formatCompactCny(Number(v), { visible: amountsVisible })
              }
            />
            <Tooltip
              cursor={SHARP_BAR_CURSOR}
              wrapperStyle={{ zIndex: 1100 }}
              content={props => (
                <MentalGoalsTooltip
                  active={props.active}
                  payload={
                    props.payload as
                      | ReadonlyArray<{ payload?: MentalGoalPriorityAggregate }>
                      | undefined
                  }
                  hidden={hidden}
                  amountsVisible={amountsVisible}
                />
              )}
            />
            {!hidden.targetSum ? (
              <Bar
                dataKey="targetSum"
                name="目标合计"
                fill={FAMILY_MENTAL_GOAL_COLORS[0]}
                fillOpacity={0.78}
                radius={SHARP_BAR_RADIUS}
                maxBarSize={24}
                isAnimationActive={false}
              />
            ) : null}
            {!hidden.currentSum ? (
              <Bar
                dataKey="currentSum"
                name="已达成"
                fill={FAMILY_MENTAL_GOAL_COLORS[1]}
                fillOpacity={0.86}
                radius={SHARP_BAR_RADIUS}
                maxBarSize={24}
                isAnimationActive={false}
              />
            ) : null}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
