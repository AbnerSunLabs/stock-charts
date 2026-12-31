'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { Empty, Segmented, Slider } from 'antd';
import type { CombinedMonthlyRow } from '@/types/family-mortgage';
import { formatCompactCny, formatCny, MASKED_AMOUNT } from '@/lib/family-finance/format';
import { formatYMCN, ymKey } from '@/lib/family-finance/mortgage-date';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyChartAmountFade } from '@/components/family/family-chart-amount-fade';
import { useFamilyChartAnimate } from '@/components/family/family-motion';

const Line = dynamic(() => import('@ant-design/charts').then(mod => mod.Line), {
  ssr: false,
  loading: () => <div className="motion-skeleton h-[260px] rounded-lg" />,
});

type ChartMetric = 'monthly' | 'remaining';

interface SeriesPoint {
  ym: string;
  value: number;
  series: string;
}

interface LookupMonthEntry {
  ym: string;
  base: number;
  reduce: number;
  shorten: number;
}

interface MortgageComparisonChartProps {
  prepayDate: string;
  baseRows: CombinedMonthlyRow[];
  reduceRows: CombinedMonthlyRow[];
  shortenRows: CombinedMonthlyRow[];
}

const SERIES_LABELS = ['不提前还', '减少月供', '缩短期限'] as const;
const SERIES_COLORS = ['#94a3b8', '#6366f1', '#10b981'] as const;

/** 构建全量自然月查数表（支持鼠标、触屏、键盘精确查任意月，不受采样影响）。 */
function buildFullMonthLookup(
  prepayDate: string,
  metric: ChartMetric,
  baseRows: CombinedMonthlyRow[],
  reduceRows: CombinedMonthlyRow[],
  shortenRows: CombinedMonthlyRow[]
): LookupMonthEntry[] {
  const startYM = ymKey(prepayDate);
  const ymSet = new Set<string>();
  const toMap = (rows: CombinedMonthlyRow[]) => {
    const map = new Map<string, CombinedMonthlyRow>();
    rows.forEach(r => {
      if (r.ym >= startYM) {
        ymSet.add(r.ym);
        map.set(r.ym, r);
      }
    });
    return map;
  };
  const bMap = toMap(baseRows);
  const rMap = toMap(reduceRows);
  const sMap = toMap(shortenRows);

  const pickVal = (row: CombinedMonthlyRow | undefined): number => {
    if (!row) return 0;
    return metric === 'monthly' ? row.regularPayment : row.remainingPrincipal;
  };

  return Array.from(ymSet)
    .sort()
    .map(ym => ({
      ym,
      base: pickVal(bMap.get(ym)),
      reduce: pickVal(rMap.get(ym)),
      shorten: pickVal(sMap.get(ym)),
    }));
}

/** 对超长序列等步长抽样（保留首尾）供折线渲染，保持 30 年走势流畅可读。 */
function downsampleEntries(
  entries: LookupMonthEntry[],
  maxPoints = 96
): LookupMonthEntry[] {
  if (entries.length <= maxPoints) return entries;
  const step = (entries.length - 1) / (maxPoints - 1);
  const out: LookupMonthEntry[] = [];
  for (let i = 0; i < maxPoints; i++) {
    out.push(entries[Math.round(i * step)]);
  }
  return out;
}

/** 折线本体：独立读取 FamilyChartAmountFade 提供的延迟可见性，避免重挂载闪烁。 */
function ComparisonLineBody({
  data,
}: {
  data: SeriesPoint[];
}) {
  const amountsVisible = useFamilyAmountVisibility();
  const chartAnimate = useFamilyChartAnimate();

  return (
    <Line
      data={data}
      xField="ym"
      yField="value"
      seriesField="series"
      colorField="series"
      height={260}
      autoFit
      animate={chartAnimate}
      paddingLeft={64}
      paddingRight={20}
      scale={{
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
          labelFormatter: (v: string) => (v ? v.slice(0, 4) : ''),
        },
        y: {
          title: false,
          labelFormatter: (v: number) =>
            formatCompactCny(Number(v), { visible: amountsVisible }),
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
      tooltip={{
        title: (datum: SeriesPoint) => formatYMCN(datum.ym),
        items: [
          (datum: SeriesPoint) => ({
            name: datum.series,
            value: amountsVisible ? formatCny(datum.value) : MASKED_AMOUNT,
          }),
        ],
      }}
    />
  );
}

/** 三方案双视角对比折线图 + 键盘/触屏全量月份查数器。 */
export function MortgageComparisonChart({
  prepayDate,
  baseRows,
  reduceRows,
  shortenRows,
}: MortgageComparisonChartProps) {
  const amountsVisible = useFamilyAmountVisibility();
  const [metric, setMetric] = useState<ChartMetric>('monthly');
  const [inspectIdx, setInspectIdx] = useState<number | null>(null);

  const fullLookup = useMemo(
    () =>
      buildFullMonthLookup(
        prepayDate,
        metric,
        baseRows,
        reduceRows,
        shortenRows
      ),
    [prepayDate, metric, baseRows, reduceRows, shortenRows]
  );

  // 金额隐藏时立刻收起查数浮层，确保不泄露任何旧明文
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
        { ym: item.ym, value: item.base, series: '不提前还' },
        { ym: item.ym, value: item.reduce, series: '减少月供' },
        { ym: item.ym, value: item.shorten, series: '缩短期限' }
      );
    }
    return points;
  }, [fullLookup]);

  const activeEntry =
    inspectIdx !== null && fullLookup[inspectIdx] ? fullLookup[inspectIdx] : null;

  return (
    <div className="mt-4 rounded-xl border border-slate-200/80 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="m-0 text-sm font-semibold text-slate-800">
            三方案走势对比
          </h4>
          <span className="text-xs text-slate-500">
            {metric === 'monthly'
              ? '按自然月展示后续合计常规月供变化'
              : '按自然月展示剩余总本金下降轨迹'}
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
              <ComparisonLineBody data={seriesData} />
            </FamilyChartAmountFade>
          </div>

          {/* 键盘与触屏全量月份精确查数器（不受抽样影响） */}
          <div className="mt-3 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>全量月份精确查数（支持拖动与方向键）</span>
              <span className="font-mono text-slate-700">
                {activeEntry
                  ? formatYMCN(activeEntry.ym)
                  : `${formatYMCN(fullLookup[0].ym)} — ${formatYMCN(fullLookup[fullLookup.length - 1].ym)}`}
              </span>
            </div>
            <Slider
              min={0}
              max={Math.max(0, fullLookup.length - 1)}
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
                    {formatCny(activeEntry.base, { visible: amountsVisible })}
                  </strong>
                </span>
                <span className="text-indigo-600">
                  减少月供：
                  <strong>
                    {formatCny(activeEntry.reduce, { visible: amountsVisible })}
                  </strong>
                </span>
                <span className="text-emerald-600">
                  缩短期限：
                  <strong>
                    {formatCny(activeEntry.shorten, { visible: amountsVisible })}
                  </strong>
                </span>
              </div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
