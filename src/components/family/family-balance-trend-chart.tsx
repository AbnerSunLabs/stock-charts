'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button, Card, Empty } from 'antd';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildBalanceTrendWindow,
  shanghaiTodayIso,
} from '@/lib/family-finance/balance-trend';
import { msUntilNextLocalMidnight } from '@/lib/family-finance/mortgage-date';
import {
  formatCompactCny,
  formatCny,
  MASKED_AMOUNT,
} from '@/lib/family-finance/format';
import {
  buildTimeAxisTicks,
  formatTimeAxisTick,
  timeAxisDomain,
  timestampsSpanCalendarYears,
  withShanghaiTimestamp,
} from '@/lib/family-finance/chart-time-axis';
import {
  SHARP_CROSSHAIR_CURSOR,
  SHARP_GRID_PROPS,
  SHARP_PALETTE,
  SHARP_STROKE,
  SHARP_X_AXIS_PROPS,
  SHARP_Y_AXIS_PROPS,
  computeZeroGradientOffset,
  sharpActiveDot,
} from '@/lib/charts/sharp-chart-theme';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyChartAmountFade } from '@/components/family/family-chart-amount-fade';
import type { BalanceTrendLiveTotals } from '@/lib/family-finance/balance-trend';
import type {
  BalanceTrendRange,
  FamilyBalanceSnapshot,
} from '@/types/family-finance';

const RANGE_OPTIONS: { label: string; value: BalanceTrendRange }[] = [
  { label: '近 90 天', value: '90d' },
  { label: '近 1 年', value: '1y' },
  { label: '全部', value: 'all' },
];

const NET_WORTH_GRADIENT_ID = 'family-balance-networth-grad';

type TrendSeriesKey = 'netWorth' | 'totalLiabilities' | 'totalAssets';

/** 像素级对齐经济观察「M1 − M2 剪刀差」三色结构：松青 0 轴阴影（净资产）+ 深绯红（总负债）+ 深钴蓝（总资产）。 */
const TREND_SERIES: readonly {
  key: TrendSeriesKey;
  label: string;
  color: string;
  legendColor: string;
  isArea?: boolean;
}[] = [
  {
    key: 'netWorth',
    label: '净资产（资产 − 负债）',
    color: SHARP_PALETTE.teal,
    legendColor: 'rgba(15, 118, 110, 0.42)',
    isArea: true,
  },
  {
    key: 'totalLiabilities',
    label: '总负债',
    color: SHARP_PALETTE.crimson,
    legendColor: SHARP_PALETTE.crimson,
  },
  {
    key: 'totalAssets',
    label: '总资产',
    color: SHARP_PALETTE.cobalt,
    legendColor: SHARP_PALETTE.cobalt,
  },
];

interface FamilyBalanceTrendChartProps {
  points: FamilyBalanceSnapshot[];
  loading: boolean;
  liveTotals?: BalanceTrendLiveTotals;
}

function formatSignedCompact(val: number, visible: boolean): string {
  if (!visible) return MASKED_AMOUNT;
  const prefix = val > 0 ? '+' : val < 0 ? '−' : '';
  return `${prefix}${formatCompactCny(Math.abs(val), { visible: true })}`;
}

/** 刊物白纸风 Tooltip（对齐经济观察 M1-M2 剪刀差 & 楼市观察 .re-tooltip）。 */
function BalanceTrendTooltip({
  active,
  payload,
  visibleKeys,
  amountsVisible,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: FamilyBalanceSnapshot }>;
  visibleKeys: Record<TrendSeriesKey, boolean>;
  amountsVisible: boolean;
}) {
  if (!active) return null;
  const row = payload?.[0]?.payload;
  if (!row) return null;

  const activeSeries = TREND_SERIES.filter(item => visibleKeys[item.key]);
  if (activeSeries.length === 0) return null;

  const coveragePct =
    row.totalLiabilities > 0
      ? ((row.totalAssets / row.totalLiabilities) * 100).toFixed(1)
      : null;

  return (
    <div
      className="family-editorial-tooltip"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="family-editorial-tooltip__head">
        <span>资产负债快照</span>
        <span className="family-editorial-tooltip__date">{row.date}</span>
      </div>
      {activeSeries.map(item => (
        <div key={item.key} className="family-editorial-tooltip__row">
          <span className="family-editorial-tooltip__label">
            <span
              className="family-editorial-tooltip__chip"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
            {item.key === 'netWorth' ? '净资产' : item.label}
          </span>
          <span className="family-editorial-tooltip__val">
            {formatCny(row[item.key], { visible: amountsVisible })}
          </span>
        </div>
      ))}
      {amountsVisible && coveragePct !== null ? (
        <div className="family-editorial-tooltip__note">
          资产覆盖负债 {coveragePct}%
        </div>
      ) : null}
    </div>
  );
}

/** 计算带呼吸边距的纵轴上下限，确保 0 轴完整呈现且折线与阴影绝不贴边压轴。 */
function computePaddedDomain(
  data: readonly FamilyBalanceSnapshot[],
  visibleKeys: Record<TrendSeriesKey, boolean>
): [number, number] {
  const vals: number[] = [0];
  for (const row of data) {
    if (visibleKeys.totalAssets) vals.push(row.totalAssets);
    if (visibleKeys.totalLiabilities) vals.push(row.totalLiabilities);
    if (visibleKeys.netWorth) vals.push(row.netWorth);
  }
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const span = Math.max(10_000, rawMax - rawMin);
  const pad = span * 0.16;
  return [
    rawMin < 0 ? Math.floor((rawMin - pad) / 10_000) * 10_000 : 0,
    Math.ceil((rawMax + pad) / 10_000) * 10_000,
  ];
}

/** 顶部无框三列刊物 KPI 摘要条（完全复刻 M1-M2 剪刀差 .eco-kpi-grid）。 */
function TrendKpiStrip({
  data,
}: {
  data: readonly FamilyBalanceSnapshot[];
}) {
  const amountsVisible = useFamilyAmountVisibility();
  if (data.length === 0) return null;
  const first = data[0];
  const latest = data[data.length - 1];
  const dateTag = latest.date;
  const netDelta = latest.netWorth - first.netWorth;
  const assetDelta = latest.totalAssets - first.totalAssets;
  const liabDelta = latest.totalLiabilities - first.totalLiabilities;
  const coveragePct =
    latest.totalLiabilities > 0
      ? `${((latest.totalAssets / latest.totalLiabilities) * 100).toFixed(1)}%`
      : null;

  return (
    <div className="family-editorial-kpi-grid">
      <div className="family-editorial-kpi-card">
        <span className="family-editorial-kpi-meta">
          {dateTag} 净资产（资产 − 负债）
        </span>
        <span
          className="family-editorial-kpi-val"
          style={{ color: SHARP_PALETTE.teal }}
        >
          {formatSignedCompact(latest.netWorth, amountsVisible)}
        </span>
        <span className="family-editorial-kpi-meta">
          {amountsVisible
            ? Math.abs(netDelta) >= 1
              ? `较期初（${first.date}）变化 ${formatSignedCompact(netDelta, true)}`
              : coveragePct
                ? `资产覆盖负债 ${coveragePct}`
                : '窗口内保持平稳'
            : '资产覆盖负债 ****'}
        </span>
      </div>

      <div className="family-editorial-kpi-card">
        <span className="family-editorial-kpi-meta">{dateTag} 总负债</span>
        <span
          className="family-editorial-kpi-val"
          style={{ color: SHARP_PALETTE.crimson }}
        >
          {formatCompactCny(latest.totalLiabilities, {
            visible: amountsVisible,
          })}
        </span>
        <span className="family-editorial-kpi-meta">
          {amountsVisible && Math.abs(liabDelta) >= 1
            ? `较期初变化 ${formatSignedCompact(liabDelta, true)}`
            : '家庭共同负债合计'}
        </span>
      </div>

      <div className="family-editorial-kpi-card">
        <span className="family-editorial-kpi-meta">{dateTag} 总资产</span>
        <span className="family-editorial-kpi-val">
          {formatCompactCny(latest.totalAssets, { visible: amountsVisible })}
        </span>
        <span className="family-editorial-kpi-meta">
          {amountsVisible && Math.abs(assetDelta) >= 1
            ? `较期初变化 ${formatSignedCompact(assetDelta, true)}`
            : '家庭资产合计'}
        </span>
      </div>
    </div>
  );
}

/**
 * 剪刀差复合图本体（对齐 M1-M2 剪刀差）：
 * 单独成组件以读取 FamilyChartAmountFade 提供的延迟金额可见性，显隐切换不重挂载。
 */
function TrendLineChart({
  data,
  visibleKeys,
}: {
  data: FamilyBalanceSnapshot[];
  visibleKeys: Record<TrendSeriesKey, boolean>;
}) {
  const amountsVisible = useFamilyAmountVisibility();
  const chartData = useMemo(() => data.map(withShanghaiTimestamp), [data]);
  const timestamps = useMemo(
    () => chartData.map(row => row.timestamp),
    [chartData]
  );
  const xDomain = useMemo(() => timeAxisDomain(timestamps), [timestamps]);
  const xTicks = useMemo(() => buildTimeAxisTicks(timestamps), [timestamps]);
  const includeYear = timestampsSpanCalendarYears(timestamps);

  const zeroOffset = useMemo(
    () => computeZeroGradientOffset(data.map(r => r.netWorth)),
    [data]
  );

  const yDomain = useMemo(
    () => computePaddedDomain(data, visibleKeys),
    [data, visibleKeys]
  );

  return (
    <div className="family-editorial-chart-wrap h-[256px] w-full">
      <ResponsiveContainer width="100%" height="100%" minHeight={240}>
        <ComposedChart
          data={chartData}
          margin={{ top: 14, right: 16, left: 4, bottom: 4 }}
        >
          <defs>
            <linearGradient
              id={NET_WORTH_GRADIENT_ID}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop
                offset="0%"
                stopColor={SHARP_PALETTE.teal}
                stopOpacity={0.22}
              />
              <stop
                offset={`${(zeroOffset * 100).toFixed(1)}%`}
                stopColor={SHARP_PALETTE.teal}
                stopOpacity={0.03}
              />
              <stop
                offset="100%"
                stopColor={SHARP_PALETTE.teal}
                stopOpacity={0.22}
              />
            </linearGradient>
          </defs>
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
            width={62}
            domain={yDomain}
            {...SHARP_Y_AXIS_PROPS}
            tickFormatter={(v: number) =>
              formatCompactCny(Number(v), { visible: amountsVisible })
            }
          />
          <Tooltip
            cursor={SHARP_CROSSHAIR_CURSOR}
            content={props => (
              <BalanceTrendTooltip
                active={props.active}
                payload={
                  props.payload as
                    | ReadonlyArray<{ payload?: FamilyBalanceSnapshot }>
                    | undefined
                }
                visibleKeys={visibleKeys}
                amountsVisible={amountsVisible}
              />
            )}
          />
          {visibleKeys.netWorth ? (
            <Area
              type="linear"
              dataKey="netWorth"
              name="净资产"
              fill={`url(#${NET_WORTH_GRADIENT_ID})`}
              stroke={SHARP_PALETTE.teal}
              strokeWidth={SHARP_STROKE.reference}
              baseValue={0}
              dot={false}
              activeDot={sharpActiveDot(SHARP_PALETTE.teal, 3)}
              isAnimationActive={false}
            />
          ) : null}
          {visibleKeys.totalLiabilities ? (
            <Line
              type="linear"
              dataKey="totalLiabilities"
              name="总负债"
              stroke={SHARP_PALETTE.crimson}
              strokeWidth={SHARP_STROKE.primary}
              dot={false}
              activeDot={sharpActiveDot(SHARP_PALETTE.crimson, 3.5)}
              isAnimationActive={false}
            />
          ) : null}
          {visibleKeys.totalAssets ? (
            <Line
              type="linear"
              dataKey="totalAssets"
              name="总资产"
              stroke={SHARP_PALETTE.cobalt}
              strokeWidth={SHARP_STROKE.secondary}
              dot={false}
              activeDot={sharpActiveDot(SHARP_PALETTE.cobalt, 3.5)}
              isAnimationActive={false}
            />
          ) : null}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * 总览 KPI 区资产负债趋势：像素级对齐「经济观察 · M1 与 M2 同比及剪刀差」卡片结构——
 * 标题副标题与数据截至日期 + 左分段右图例工具栏 + 无框三列 KPI 摘要条 + 0 轴剪刀差复合图 + 底部折叠看板说明。
 */
export function FamilyBalanceTrendChart({
  points,
  loading,
  liveTotals,
}: FamilyBalanceTrendChartProps) {
  const [range, setRange] = useState<BalanceTrendRange>('90d');
  const [notesOpen, setNotesOpen] = useState(false);
  // 对齐 M1-M2 剪刀差：默认同时展示净资产 0 轴阴影、总负债与总资产，均可点选开关
  const [visibleKeys, setVisibleKeys] = useState<Record<TrendSeriesKey, boolean>>({
    netWorth: true,
    totalLiabilities: true,
    totalAssets: true,
  });
  const [asOfDate, setAsOfDate] = useState(() => shanghaiTodayIso());

  // 随上海日历今日推进：覆盖不关页跨天、休眠唤醒与切回标签页
  useEffect(() => {
    let timer: number | null = null;
    const syncToday = () => {
      const next = shanghaiTodayIso();
      setAsOfDate(prev => (prev === next ? prev : next));
    };
    const scheduleMidnight = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        syncToday();
        scheduleMidnight();
      }, msUntilNextLocalMidnight());
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncToday();
        scheduleMidnight();
      }
    };
    scheduleMidnight();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', syncToday);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', syncToday);
    };
  }, []);

  const windowResult = useMemo(
    () => buildBalanceTrendWindow(points, range, asOfDate, liveTotals),
    [points, range, asOfDate, liveTotals]
  );
  const filtered = windowResult.points;
  const latestDate =
    filtered.length > 0 ? filtered[filtered.length - 1].date : asOfDate;

  const emptyDescription =
    points.length === 0
      ? '暂无历史趋势，更新资产后将按日累计'
      : '该范围内暂无数据';

  const hasData = filtered.length > 0;

  const toggleSeries = (key: TrendSeriesKey) => {
    setVisibleKeys(prev => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <Card
      loading={loading}
      className="family-finance-section-card family-balance-trend-card"
    >
      <div className="family-balance-trend-chart-body flex h-full flex-col">
        <div>
          <h2 className="m-0 text-xl font-bold tracking-tight text-[#1a1a1a]">
            资产负债趋势及净值剪刀差
          </h2>
          <p className="mt-1 mb-0 text-xs leading-relaxed text-[#525866]">
            对比家庭总资产与总负债变化，阴影展示净资产（资产 − 负债）剪刀差，观察财务安全边际
          </p>
          <p className="mt-1 mb-0 text-[11.5px] text-[#858c99] tabular-nums">
            {hasData
              ? `数据截至 ${latestDate}（日频快照）`
              : '更新资产或负债后按日记录快照'}
          </p>
        </div>

        <div className="family-editorial-toolbar mt-3.5">
          <div
            className="family-editorial-segmented"
            role="group"
            aria-label="资产负债趋势时间范围"
          >
            {RANGE_OPTIONS.map(opt => (
              <button
                key={opt.value}
                type="button"
                className="family-editorial-seg-btn"
                aria-pressed={range === opt.value}
                onClick={() => setRange(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            className="family-editorial-legend-row"
            role="group"
            aria-label="资产负债系列开关"
          >
            {TREND_SERIES.map(item => {
              const isOn = visibleKeys[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`family-editorial-legend-btn${isOn ? '' : ' is-off'}`}
                  aria-pressed={isOn}
                  onClick={() => toggleSeries(item.key)}
                >
                  <span
                    className={
                      item.isArea
                        ? 'family-editorial-legend-area'
                        : 'family-editorial-legend-swatch'
                    }
                    style={{ backgroundColor: item.legendColor }}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {hasData ? (
          <div
            key="trend-chart"
            className="flex flex-1 flex-col"
            style={{
              animationName: 'viewFadeIn',
              animationDuration: 'var(--motion-duration-small)',
              animationTimingFunction: 'var(--motion-ease-out)',
            }}
          >
            <FamilyChartAmountFade>
              <TrendKpiStrip data={filtered} />
              <div className="mt-3">
                <TrendLineChart data={filtered} visibleKeys={visibleKeys} />
              </div>
            </FamilyChartAmountFade>
          </div>
        ) : (
          <div
            key="trend-empty"
            className="flex flex-1 min-h-[280px] items-center justify-center"
            style={{
              animationName: 'viewFadeIn',
              animationDuration: 'var(--motion-duration-small)',
              animationTimingFunction: 'var(--motion-ease-out)',
            }}
          >
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={emptyDescription}
            >
              {points.length > 0 && range !== 'all' ? (
                <Button size="small" onClick={() => setRange('all')}>
                  查看全部历史
                </Button>
              ) : points.length === 0 ? (
                <Link href="/view/family/ledger">
                  <Button type="primary" size="small">
                    前往更新资产
                  </Button>
                </Link>
              ) : null}
            </Empty>
          </div>
        )}

        <div className="family-editorial-notes-footer">
          <button
            type="button"
            className="family-editorial-notes-toggle"
            aria-expanded={notesOpen}
            onClick={() => setNotesOpen(prev => !prev)}
          >
            <span
              className={`family-editorial-notes-caret${notesOpen ? ' is-open' : ''}`}
              aria-hidden="true"
            >
              ▶
            </span>
            <span>看板说明</span>
          </button>
          {notesOpen ? (
            <div className="family-editorial-notes-body">
              <p>
                每次在「资产记账」中更新资产或负债时，系统按当日记录一次家庭资产负债汇总；阴影区域表示净资产（总资产 − 总负债），位于 0 轴上方表示净资产为正，位于 0 轴下方表示总负债高于总资产。
              </p>
              <p>
                当「近 90 天 / 近 1 年」内未调整账目时，图表会自动沿用该时段之前最近一次的记录延续至今日，以反映期间存量状态。
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
