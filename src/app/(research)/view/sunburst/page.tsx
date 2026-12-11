'use client';

import { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { App } from 'antd';
import { PositionConfigForm } from '@/components/sunburst/position-config-form';
import { LazySunburstChart } from '@/components/sunburst/lazy-sunburst-chart';
import {
  buildSunburstChartDataFromNodes,
  canGenerateSunburstChart,
} from '@/lib/sunburst/build-sunburst-chart-data';
import type { ChartNode } from '@/lib/sunburst/sunburst-chart-data';
import {
  calculatePositionTree,
  roundAmount,
} from '@/lib/sunburst/calculate-position-tree';
import {
  buildSunburstExportUrl,
  buildSunburstInputSnapshot,
  formatDateYYYYMMDD,
  SUNBURST_EXPORT_FILE_EXT,
  SUNBURST_EXPORT_FILE_PREFIX,
} from '@/lib/sunburst/export-sunburst-png';
import { POSITION_CATEGORY_TREE } from '@/lib/sunburst/position-category-tree';
import { isReducedMotion } from '@/lib/motion-tokens';

/* 状态变化：按钮悬停/按压——只过渡颜色与 transform，按压走 press-scale token，
   时长曲线统一 micro 档，禁止 transition: all */
const SUNBURST_BTN_SHARED =
  'min-h-[36px] py-1.5 px-3 font-[var(--font-body)] text-[13px] font-medium rounded-[6px] cursor-pointer [transition:background-color,border-color,color,transform_var(--motion-duration-micro)_var(--motion-ease-out)] active:enabled:scale-[var(--motion-press-scale)] disabled:opacity-45 disabled:cursor-not-allowed';
const SUNBURST_BTN_SECONDARY = `${SUNBURST_BTN_SHARED} text-[var(--text-primary)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:bg-[var(--accent-soft)] hover:border-[var(--border-selected)] hover:text-[var(--text-accent)]`;
const SUNBURST_BTN_PRIMARY = `${SUNBURST_BTN_SHARED} text-white bg-[var(--accent)] border border-[var(--accent)] hover:bg-[var(--accent-active)] hover:border-[var(--accent-active)] hover:text-white`;

const SAMPLE_TOTAL_INVESTMENT = 1_000_000;
const SAMPLE_LEAF_AMOUNTS: Record<string, number> = {
  'A股/价值/红利': 200_000,
  'A股/行业/科技': 150_000,
  'A股/行业/消费': 120_000,
  'A股/行业/医疗': 100_000,
  '海外成熟/美国/标普500': 230_000,
  '海外新兴/海外科技/中概互联': 80_000,
  '海外新兴/香港/恒生': 70_000,
};

interface SunburstStageProps {
  hasChart: boolean;
  chartStale: boolean;
  chartSectionRef: React.RefObject<HTMLElement>;
  chartWrapRef: React.RefObject<HTMLDivElement>;
  chartData: ChartNode[];
  chartSize: { width: number; height: number };
  setChartSize: React.Dispatch<React.SetStateAction<{ width: number; height: number }>>;
  onFillSample: () => void;
  onDownloadPng: () => void;
}

/**
 * 状态变化：点击「生成图表」后，空态卡与图表区交叉淡切——
 * 两层叠放在同一 grid 单元（不推挤布局），图表区以 medium 档（240ms）淡入，
 * 空态卡以 exit-medium 档（180ms）淡出并让出交互；图表本体已关 G2 动画，
 * 入场只有容器淡切一层。图表仅在生成后挂载，懒加载不被空态触发。
 */
function SunburstStage({
  hasChart,
  chartStale,
  chartSectionRef,
  chartWrapRef,
  chartData,
  chartSize,
  setChartSize,
  onFillSample,
  onDownloadPng,
}: SunburstStageProps) {
  return (
    <section
      ref={chartSectionRef}
      aria-label="旭日图预览"
      className="flex flex-col bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl p-4 sm:p-5 lg:sticky lg:top-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[var(--border-subtle)]">
        <div>
          <h2 className="m-0 text-[15px] font-semibold text-[var(--text-primary)]">
            资产配置旭日图
          </h2>
          {chartStale ? (
            <p className="m-0 mt-0.5 text-xs text-amber-700">
              金额已修改，重新生成后可下载最新图表
            </p>
          ) : null}
        </div>
        <button
          type="button"
          className={SUNBURST_BTN_SECONDARY}
          onClick={onDownloadPng}
          disabled={!hasChart || chartStale}
          title={chartStale ? '金额已修改，重新生成后可下载' : undefined}
        >
          下载图表 PNG
        </button>
      </div>

      <div className="grid flex-1">
        <div
          className={`[grid-area:1/1] flex-1 flex flex-col items-center justify-center gap-4 min-h-[min(420px,52vh)] p-4 sm:p-8 bg-[var(--bg-deep)] border border-dashed border-[var(--border-muted)] rounded-xl [transition:opacity_var(--motion-duration-exit-medium)_var(--motion-ease-in)] ${
            hasChart ? 'pointer-events-none opacity-0' : 'opacity-100'
          }`}
          aria-hidden={hasChart}
        >
          <p className="m-0 text-[0.9375rem] text-[var(--text-muted)] text-center max-w-[36ch]">
            填写左侧各分类持仓金额后点击「生成图表」；总投资额可留空，将按持仓合计作图。
          </p>
          <button
            type="button"
            className={SUNBURST_BTN_SECONDARY}
            tabIndex={hasChart ? -1 : 0}
            onClick={onFillSample}
          >
            填入示例数据
          </button>
        </div>
        {hasChart && (
          <div className="[grid-area:1/1] animate-[viewFadeIn_var(--motion-duration-medium)_var(--motion-ease-out)_both]">
            <LazySunburstChart
              chartData={chartData}
              chartWrapRef={chartWrapRef}
              chartSize={chartSize}
              setChartSize={setChartSize}
            />
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * 旭日图页面：按分类填写持仓金额，手动生成占比旭日图。
 */
export default function SunburstPage() {
  const { message } = App.useApp();
  const [totalInvestment, setTotalInvestment] = useState<number | null>(null);
  const [leafAmounts, setLeafAmounts] = useState<Record<string, number>>({});
  const [chartData, setChartData] = useState<ChartNode[] | null>(null);
  const chartWrapRef = useRef<HTMLDivElement>(null);
  const chartSectionRef = useRef<HTMLElement>(null);
  const [chartSize, setChartSize] = useState({ width: 640, height: 640 });

  /** 已填持仓合计：总额留空时按它作图（与 sumAllocatedAmount 同一按分归一精度） */
  const allocatedTotal = useMemo(
    () => roundAmount(Object.values(leafAmounts).reduce((sum, v) => sum + v, 0)),
    [leafAmounts]
  );
  const effectiveTotal = totalInvestment ?? allocatedTotal;

  // 计算树必须用有效总额：占比是图表取值依据，按 0 算会得到全 0 的空图
  const { nodes: calculatedNodes, warnings } = useMemo(
    () =>
      calculatePositionTree(POSITION_CATEGORY_TREE, {
        totalInvestment: effectiveTotal,
        leafAmounts,
      }),
    [effectiveTotal, leafAmounts]
  );

  // 生成快照：旧图 + 新输入判定为"已过期"，锁定下载
  const chartSnapshotRef = useRef<string>('');
  const chartStale =
    chartData != null &&
    chartSnapshotRef.current !==
      buildSunburstInputSnapshot(effectiveTotal, leafAmounts);

  const handleLeafAmountChange = useCallback((path: string, value: number | null) => {
    setLeafAmounts(prev => {
      const next = { ...prev };
      if (value === null || value === 0) {
        delete next[path];
      } else {
        next[path] = roundAmount(value);
      }
      return next;
    });
  }, []);

  const handleTotalInvestmentChange = useCallback((value: number | null) => {
    setTotalInvestment(value === null ? null : roundAmount(value));
  }, []);

  const handleGenerateChart = useCallback(() => {
    const total = totalInvestment ?? allocatedTotal;
    if (!canGenerateSunburstChart(total)) {
      message.error(
        totalInvestment == null
          ? '请先填写持仓金额，或填写总投资额'
          : '请先填写总投资额（大于 0）'
      );
      return;
    }
    // 超额时阻止生成：表单已有警告，不让错误状态进入图表；
    // 判断与表单警告同一精度（按分归一），避免 0.10+0.20 > 0.30 这类浮点误差误拦
    if (
      totalInvestment != null &&
      roundAmount(allocatedTotal) > roundAmount(totalInvestment)
    ) {
      message.error('持仓合计超过总投资额，请调整金额后生成');
      return;
    }
    const data = buildSunburstChartDataFromNodes(calculatedNodes, total);
    if (data.length === 0) {
      // 兜底：占比全零等异常情况下不假装生成成功（快照不更新，下载锁定语义不变）
      message.error('没有可生成的持仓数据，请检查已填金额');
      return;
    }
    // 快照在确认生成成功后才更新：失败时保持旧快照，旧图+新输入仍判定为"已过期"
    chartSnapshotRef.current = buildSunburstInputSnapshot(
      effectiveTotal,
      leafAmounts
    );
    setChartData(data);
    message.success(
      totalInvestment == null ? '图表已生成（按持仓合计作图）' : '图表已生成'
    );
  }, [
    totalInvestment,
    allocatedTotal,
    effectiveTotal,
    leafAmounts,
    calculatedNodes,
    message,
  ]);

  const handleFillSample = useCallback(() => {
    setTotalInvestment(SAMPLE_TOTAL_INVESTMENT);
    setLeafAmounts({ ...SAMPLE_LEAF_AMOUNTS });
    message.info('已填入示例配置，点击「生成图表」查看效果');
  }, [message]);

  const handleReset = useCallback(() => {
    setTotalInvestment(null);
    setLeafAmounts({});
    setChartData(null);
    chartSnapshotRef.current = '';
    message.info('已清空配置与图表');
  }, [message]);

  useEffect(() => {
    if (!chartData?.length) return;
    // 桌面双栏下右侧画布已在首屏可见，仅窄屏单栏堆叠时滚动到预览区
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) return;
    const timer = window.setTimeout(() => {
      chartSectionRef.current?.scrollIntoView({
        behavior: isReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [chartData]);

  const handleDownloadPng = useCallback(() => {
    const wrap = chartWrapRef.current;
    if (!wrap) {
      message.info('图表正在准备，请稍候再下载');
      return;
    }
    const canvas = wrap.querySelector('canvas');
    if (!canvas) {
      message.info('图表正在准备，请稍候再下载');
      return;
    }
    try {
      const url = buildSunburstExportUrl(canvas);
      const dateStr = formatDateYYYYMMDD(new Date());
      const a = document.createElement('a');
      a.href = url;
      a.download = `${SUNBURST_EXPORT_FILE_PREFIX}${dateStr}${SUNBURST_EXPORT_FILE_EXT}`;
      a.click();
      message.success('已下载图片');
    } catch {
      message.error('下载失败，请重试');
    }
  }, [message]);

  const hasChart = (chartData?.length ?? 0) > 0;
  const hasAnyInput =
    totalInvestment != null || Object.keys(leafAmounts).length > 0 || hasChart;

  const actionFooter = (
    <div
      className="flex flex-wrap items-center justify-between gap-2"
      role="group"
      aria-label="图表操作"
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={SUNBURST_BTN_SECONDARY}
          onClick={handleFillSample}
        >
          填入示例
        </button>
        <button
          type="button"
          className={SUNBURST_BTN_SECONDARY}
          onClick={handleReset}
          disabled={!hasAnyInput}
        >
          清空重置
        </button>
      </div>
      <button
        type="button"
        className={SUNBURST_BTN_PRIMARY}
        onClick={handleGenerateChart}
      >
        {chartData ? '重新生成图表' : '生成图表'}
      </button>
    </div>
  );

  return (
    <div className="sunburst-page mx-auto max-w-[1440px] w-full text-[var(--text-primary)]">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(360px,430px)_minmax(0,1fr)] gap-5 items-start">
        <PositionConfigForm
          totalInvestment={totalInvestment}
          onTotalInvestmentChange={handleTotalInvestmentChange}
          leafAmounts={leafAmounts}
          onLeafAmountChange={handleLeafAmountChange}
          calculatedNodes={calculatedNodes}
          warnings={warnings}
          footer={actionFooter}
        />

        <SunburstStage
          hasChart={hasChart}
          chartStale={chartStale}
          chartSectionRef={chartSectionRef}
          chartWrapRef={chartWrapRef}
          chartData={chartData ?? []}
          chartSize={chartSize}
          setChartSize={setChartSize}
          onFillSample={handleFillSample}
          onDownloadPng={handleDownloadPng}
        />
      </div>
    </div>
  );
}
