'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { Empty, Segmented, Slider } from 'antd';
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
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyChartAmountFade } from '@/components/family/family-chart-amount-fade';
import { useFamilyChartAnimate } from '@/components/family/family-motion';

const Line = dynamic(() => import('@ant-design/charts').then(mod => mod.Line), {
  ssr: false,
  loading: () => <div className="motion-skeleton h-[260px] rounded-lg" />,
});

type ChartMetric = 'monthly' | 'remaining';

interface SeriesPoint {
  monthIdx: number;
  ym: string;
  value: number;
  series: string;
}

interface MortgageComparisonChartProps {
  prepayDate: string;
  basePortfolio: PortfolioSimulation;
  reducePortfolio: PortfolioSimulation;
  shortenPortfolio: PortfolioSimulation;
  baseRows: CombinedMonthlyRow[];
  reduceRows: CombinedMonthlyRow[];
  shortenRows: CombinedMonthlyRow[];
}

const SERIES_LABELS = ['不提前还', '减少月供', '缩短期限'] as const;
const SERIES_COLORS = ['#94a3b8', '#6366f1', '#10b981'] as const;

/** 对超长序列抽样渲染，强制保留首月、末月及所有提前还款/调息事件月（配合数值横轴不扭曲时间间距）。 */
function downsampleEntries(
  entries: ComparisonMonthLookupEntry[],
  maxPoints = 96
): ComparisonMonthLookupEntry[] {
  if (entries.length <= maxPoints) return entries;
  const keepIdx = new Set<number>([0, entries.length - 1]);
  entries.forEach((entry, idx) => {
    if (entry.isEventMonth) keepIdx.add(idx);
  });
  const step = (entries.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    keepIdx.add(Math.round(i * step));
  }
  return Array.from(keepIdx)
    .sort((a, b) => a - b)
    .map(i => entries[i]);
}

/** 折线本体：使用连续数值横轴 monthIdx 避免非均匀采样扭曲时间距离，隐藏瞬间同步关闭 tooltip。 */
function ComparisonLineBody({
  data,
  startYM,
  liveVisible,
}: {
  data: SeriesPoint[];
  startYM: string;
  liveVisible: boolean;
}) {
  const fadedVisible = useFamilyAmountVisibility();
  const chartAnimate = useFamilyChartAnimate();

  return (
    <Line
      data={data}
      xField="monthIdx"
      yField="value"
      seriesField="series"
      colorField="series"
      height={260}
      autoFit
      animate={chartAnimate}
      paddingLeft={64}
      paddingRight={20}
      scale={{
        x: { type: 'linear', nice: false },
        y: { nice: true },
        color: {
          domain: [...SERIES_LABELS],
          range: [...SERIES_COLORS],
        },
      }}
      axis={{
        x: {
          title: false,
          labelAutoHide: true,
          labelFormatter: (v: number) => {
            const idx = Math.round(Number(v));
            return Number.isFinite(idx)
              ? addMonthsYM(startYM, idx).slice(0, 4)
              : '';
          },
        },
        y: {
          title: false,
          labelFormatter: (v: number) =>
            formatCompactCny(Number(v), {
              visible: fadedVisible && liveVisible,
            }),
        },
      }}
      style={{
        lineWidth: 2,
        lineDash: (datum: SeriesPoint) =>
          datum.series === '不提前还' ? [4, 4] : undefined,
      }}
      legend={{
        color: {
          position: 'top',
          layout: { justifyContent: 'flex-start' },
        },
      }}
      tooltip={
        liveVisible
          ? {
              title: (datum: SeriesPoint) =>
                formatYMCN(
                  datum.ym || addMonthsYM(startYM, Math.round(datum.monthIdx))
                ),
              items: [
                (datum: SeriesPoint) => ({
                  name: datum.series,
                  value: liveVisible ? formatCny(datum.value) : MASKED_AMOUNT,
                }),
              ],
            }
          : false
      }
    />
  );
}

/** 三方案双视角对比折线图 + 键盘/触屏连续全量月份查数器。 */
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
  const [inspectIdx, setInspectIdx] = useState<number | null>(null);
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

  // 金额隐藏时立刻收起查数读数，防止任何旧明文残留
  useEffect(() => {
    if (!amountsVisible) setInspectIdx(null);
  }, [amountsVisible]);

  // 序列长度变化时安全裁剪查数下标
  useEffect(() => {
    if (inspectIdx !== null && inspectIdx >= fullLookup.length) {
      setInspectIdx(fullLookup.length > 0 ? fullLookup.length - 1 : null);
    }
  }, [fullLookup.length, inspectIdx]);

  const seriesData = useMemo<SeriesPoint[]>(() => {
    const sampled = downsampleEntries(fullLookup);
    const points: SeriesPoint[] = [];
    for (const item of sampled) {
      points.push(
        {
          monthIdx: item.monthIdx,
          ym: item.ym,
          value: item.base,
          series: '不提前还',
        },
        {
          monthIdx: item.monthIdx,
          ym: item.ym,
          value: item.reduce,
          series: '减少月供',
        },
        {
          monthIdx: item.monthIdx,
          ym: item.ym,
          value: item.shorten,
          series: '缩短期限',
        }
      );
    }
    return points;
  }, [fullLookup]);

  const effectiveIdx = fullLookup.length === 1 ? 0 : inspectIdx;
  const activeEntry =
    effectiveIdx !== null && fullLookup[effectiveIdx]
      ? fullLookup[effectiveIdx]
      : null;

  return (
    <div className="mt-4 rounded-xl border border-slate-200/80 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="m-0 text-sm font-semibold text-slate-800">
            三方案走势对比
          </h4>
          <span className="text-xs text-slate-500">
            {metric === 'monthly'
              ? '按连续自然月展示后续合计常规月供变化'
              : '按连续自然月展示剩余总本金下降轨迹'}
          </span>
        </div>
        <Segmented
          size="small"
          value={metric}
          onChange={v => setMetric(v as ChartMetric)}
          options={[
            { label: '后续合计月供', value: 'monthly' },
            { label: '剩余总本金', value: 'remaining' },
          ]}
        />
      </div>

      {fullLookup.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无后续走势数据" />
      ) : (
        <>
          <div className="h-[260px] w-full">
            <FamilyChartAmountFade>
              <ComparisonLineBody
                data={seriesData}
                startYM={startYM}
                liveVisible={amountsVisible}
              />
            </FamilyChartAmountFade>
          </div>

          <div className="mt-3 border-t border-slate-100 pt-3">
            {!amountsVisible ? (
              <div className="text-xs text-slate-400">
                金额已隐藏，点击页头眼睛按钮恢复明文后可按月精确查数。
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>全量月份精确查数（支持拖动与方向键）</span>
                  <span className="font-mono text-slate-700">
                    {activeEntry
                      ? formatYMCN(activeEntry.ym)
                      : `${formatYMCN(fullLookup[0].ym)} — ${formatYMCN(fullLookup[fullLookup.length - 1].ym)}`}
                  </span>
                </div>
                {fullLookup.length > 1 ? (
                  <Slider
                    min={0}
                    max={fullLookup.length - 1}
                    value={inspectIdx ?? 0}
                    onChange={val => setInspectIdx(val)}
                    tooltip={{
                      formatter: idx =>
                        idx !== undefined && fullLookup[idx]
                          ? formatYMCN(fullLookup[idx].ym)
                          : '',
                    }}
                    aria-label="选择对比月份"
                    className="my-1"
                  />
                ) : null}
                {activeEntry ? (
                  <div
                    data-testid="chart-inspect-readout"
                    className="mt-1 flex flex-wrap gap-x-5 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-xs tabular-nums"
                  >
                    <span className="font-semibold text-slate-700">
                      {formatYMCN(activeEntry.ym)}
                    </span>
                    <span className="text-slate-500">
                      不提前还：
                      <strong className="text-slate-700">
                        {formatCny(activeEntry.base)}
                      </strong>
                    </span>
                    <span className="text-indigo-600">
                      减少月供：
                      <strong>{formatCny(activeEntry.reduce)}</strong>
                    </span>
                    <span className="text-emerald-600">
                      缩短期限：
                      <strong>{formatCny(activeEntry.shorten)}</strong>
                    </span>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
