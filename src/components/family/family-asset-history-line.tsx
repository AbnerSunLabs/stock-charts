'use client';

import { useMemo, useState } from 'react';
import { Empty } from 'antd';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  FOUR_POT_LABELS,
  STRUCTURE_FOUR_POTS,
  type AssetHistoryPoint,
} from '@/types/family-finance';
import {
  formatCompactCny,
  formatCny,
  formatSharePercent,
} from '@/lib/family-finance/format';
import {
  buildTimeAxisTicks,
  formatTimeAxisTick,
  isoDateToShanghaiMs,
  timeAxisDomain,
  timestampsSpanCalendarYears,
} from '@/lib/family-finance/chart-time-axis';
import { FAMILY_STRUCTURE_COLORS } from '@/lib/family-finance/chart-colors';
import {
  SHARP_CROSSHAIR_CURSOR,
  SHARP_GRID_PROPS,
  SHARP_STROKE,
  SHARP_X_AXIS_PROPS,
  SHARP_Y_AXIS_PROPS,
  sharpActiveDot,
  sharpHollowDot,
} from '@/lib/charts/sharp-chart-theme';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyAmountText } from '@/components/family/family-amount-text';
import { FamilyChartAmountFade } from '@/components/family/family-chart-amount-fade';

interface FamilyAssetHistoryLineProps {
  title: string;
  points: AssetHistoryPoint[];
}

type StructurePot = (typeof STRUCTURE_FOUR_POTS)[number];

interface PivotedHistoryRow {
  date: string;
  timestamp: number;
  liquid?: number;
  stable?: number;
  long_term?: number;
  shareByPot: Partial<Record<StructurePot, number | null>>;
}

const HISTORY_SERIES = STRUCTURE_FOUR_POTS.map((pot, idx) => ({
  pot,
  label: FOUR_POT_LABELS[pot],
  color: FAMILY_STRUCTURE_COLORS[idx],
}));

/** 将按四笔钱展开的历史序列透视为按日期对齐的宽表，供 Recharts 多折线直连绘制。 */
function pivotHistoryPoints(points: readonly AssetHistoryPoint[]): PivotedHistoryRow[] {
  const byDate = new Map<string, PivotedHistoryRow>();
  for (const pt of points) {
    const pot = pt.fourPot as StructurePot;
    if (!STRUCTURE_FOUR_POTS.includes(pot)) continue;
    let row = byDate.get(pt.date);
    if (!row) {
      row = {
        date: pt.date,
        timestamp: isoDateToShanghaiMs(pt.date),
        shareByPot: {},
      };
      byDate.set(pt.date, row);
    }
    row[pot] = pt.amount;
    if (pt.latestShareRatio !== undefined) {
      row.shareByPot[pot] = pt.latestShareRatio;
    }
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/** 刊物白纸风 Tooltip（对齐楼市观察 .re-tooltip）。 */
function AssetHistoryTooltip({
  active,
  payload,
  hidden,
  amountsVisible,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: PivotedHistoryRow }>;
  hidden: Record<StructurePot, boolean>;
  amountsVisible: boolean;
}) {
  if (!active) return null;
  const row = payload?.[0]?.payload;
  if (!row) return null;

  const visibleSeries = HISTORY_SERIES.filter(
    item => !hidden[item.pot] && row[item.pot] !== undefined
  );
  if (visibleSeries.length === 0) return null;

  return (
    <div
      className="family-editorial-tooltip"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="family-editorial-tooltip__head">
        <span>资产分类走势</span>
        <span className="family-editorial-tooltip__date">{row.date}</span>
      </div>
      {visibleSeries.map(item => {
        const val = row[item.pot] ?? 0;
        const ratio = row.shareByPot[item.pot];
        const amountText = formatCny(val, { visible: amountsVisible });
        return (
          <div key={item.pot} className="family-editorial-tooltip__row">
            <span className="family-editorial-tooltip__label">
              <span
                className="family-editorial-tooltip__chip"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              {item.label}
            </span>
            <span className="family-editorial-tooltip__val">
              {ratio !== undefined
                ? `${amountText} · ${formatSharePercent(ratio)}`
                : amountText}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** 折线本体：单独成组件以读取 FamilyChartAmountFade 提供的延迟金额可见性。 */
function AssetHistoryLineChart({
  data,
  hidden,
}: {
  data: PivotedHistoryRow[];
  hidden: Record<StructurePot, boolean>;
}) {
  const amountsVisible = useFamilyAmountVisibility();
  const showSparseDots = data.length <= 12;
  const timestamps = data.map(row => row.timestamp);
  const xDomain = timeAxisDomain(timestamps);
  const xTicks = buildTimeAxisTicks(timestamps);
  const includeYear = timestampsSpanCalendarYears(timestamps);

  return (
    <div className="family-editorial-chart-wrap h-[248px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 12, right: 16, left: 4, bottom: 4 }}
        >
          <CartesianGrid {...SHARP_GRID_PROPS} />
          <XAxis
            type="number"
            dataKey="timestamp"
            scale="time"
            domain={xDomain}
            ticks={xTicks}
            {...SHARP_X_AXIS_PROPS}
            minTickGap={26}
            tickFormatter={(v: number) =>
              formatTimeAxisTick(Number(v), includeYear)
            }
          />
          <YAxis
            width={58}
            domain={['auto', 'auto']}
            {...SHARP_Y_AXIS_PROPS}
            tickFormatter={(v: number) =>
              formatCompactCny(Number(v), { visible: amountsVisible })
            }
          />
          <Tooltip
            cursor={SHARP_CROSSHAIR_CURSOR}
            content={props => (
              <AssetHistoryTooltip
                active={props.active}
                payload={
                  props.payload as
                    | ReadonlyArray<{ payload?: PivotedHistoryRow }>
                    | undefined
                }
                hidden={hidden}
                amountsVisible={amountsVisible}
              />
            )}
          />
          {HISTORY_SERIES.map(item =>
            hidden[item.pot] ? null : (
              <Line
                key={item.pot}
                type="linear"
                dataKey={item.pot}
                name={item.label}
                stroke={item.color}
                strokeWidth={SHARP_STROKE.primary}
                dot={showSparseDots ? sharpHollowDot(item.color) : false}
                activeDot={sharpActiveDot(item.color, 3.5)}
                connectNulls
                isAnimationActive={false}
              />
            )
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** 家庭或单个成员的独立资产历史折线图（对齐「楼市观察」刊物白纸风规范）。 */
export function FamilyAssetHistoryLine({
  title,
  points,
}: FamilyAssetHistoryLineProps) {
  const [hidden, setHidden] = useState<Record<StructurePot, boolean>>({
    liquid: false,
    stable: false,
    long_term: false,
  });

  const latestDate = points.reduce(
    (latest, point) => (point.date > latest ? point.date : latest),
    ''
  );
  const latest = points
    .filter(point => point.date === latestDate)
    .reduce((sum, point) => sum + point.amount, 0);
  const pivoted = useMemo(() => pivotHistoryPoints(points), [points]);

  const togglePot = (pot: StructurePot) => {
    setHidden(prev => ({ ...prev, [pot]: !prev[pot] }));
  };

  return (
    <div className="family-asset-history-card">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="m-0 text-sm font-semibold text-[#1a1a1a]">{title}</h3>
        {points.length > 0 ? (
          <div className="text-right">
            <div className="family-asset-history-card__summary-label text-xs">
              资产合计
            </div>
            <div className="family-asset-history-card__summary-value family-finance-monetary-value text-sm font-semibold">
              <FamilyAmountText amount={latest} />
            </div>
          </div>
        ) : null}
      </div>

      {pivoted.length === 0 ? (
        <div
          key="history-empty"
          className="flex h-[260px] items-center justify-center"
          style={{
            animationName: 'viewFadeIn',
            animationDuration: 'var(--motion-duration-small)',
            animationTimingFunction: 'var(--motion-ease-out)',
          }}
        >
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无历史数据" />
        </div>
      ) : (
        <div
          key="history-chart"
          style={{
            animationName: 'viewFadeIn',
            animationDuration: 'var(--motion-duration-small)',
            animationTimingFunction: 'var(--motion-ease-out)',
          }}
        >
          <div
            className="family-editorial-legend-row mb-1.5 justify-end"
            role="group"
            aria-label={`${title}系列开关`}
          >
            {HISTORY_SERIES.map(item => (
              <button
                key={item.pot}
                type="button"
                className={`family-editorial-legend-btn${hidden[item.pot] ? ' is-off' : ''}`}
                aria-pressed={!hidden[item.pot]}
                onClick={() => togglePot(item.pot)}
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
          <FamilyChartAmountFade>
            <AssetHistoryLineChart data={pivoted} hidden={hidden} />
          </FamilyChartAmountFade>
        </div>
      )}
    </div>
  );
}
