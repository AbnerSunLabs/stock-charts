'use client';

import { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { App } from 'antd';
import { PositionConfigForm } from '@/components/sunburst/position-config-form';
import { LazySunburstChart } from '@/components/sunburst/lazy-sunburst-chart';
import {
  buildSunburstChartDataFromNodes,
  canGenerateSunburstChart,
} from '@/lib/sunburst/build-sunburst-chart-data';
import type { ChartNode } from '@/utils/sunburst-chart-data';
import { calculatePositionTree, roundAmount } from '@/utils/calculate-position-tree';
import {
  CASH_CATEGORY_NAME,
  POSITION_CATEGORY_TREE,
  listPositionLeafPaths,
} from '@/utils/position-category-tree';
import { isReducedMotion } from '@/lib/motion';
import { SUNBURST_TOOL_LABEL } from '@/components/research/research-catalog';
import {
  POSITION_DRAFT_DEBOUNCE_MS,
  clearPositionDraft,
  countDraftItems,
  isDraftEmpty,
  loadPositionDraft,
  savePositionDraft,
} from '@/components/sunburst/position-draft-storage';

/* 状态变化：按钮悬停/按压——只过渡颜色与 transform，按压走 press-scale token，
   时长曲线统一 micro 档，禁止 transition: all */
const SUNBURST_BTN_SHARED =
  'py-2 px-4 font-[var(--font-body)] text-sm font-medium rounded-lg cursor-pointer [transition:background-color,border-color,color,transform_var(--motion-duration-micro)_var(--motion-ease-out)] active:enabled:scale-[var(--motion-press-scale)] disabled:opacity-40 disabled:cursor-not-allowed';
const SUNBURST_BTN_SECONDARY = `${SUNBURST_BTN_SHARED} text-[var(--text-primary)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:bg-[var(--bg-sidebar-hover)] hover:border-[var(--border-muted)]`;
const SUNBURST_BTN_PRIMARY = `${SUNBURST_BTN_SHARED} text-white bg-[var(--accent)] border border-[var(--accent)] hover:bg-[var(--text-accent-soft)] hover:border-[var(--text-accent-soft)] hover:text-white`;

/** 导出文件名前缀与站内统一名称「资产旭日图」对齐 */
const EXPORT_FILE_PREFIX = `${SUNBURST_TOOL_LABEL}-`;
const EXPORT_FILE_EXT = '.png';

/** 自动重绘防抖（毫秒）：金额停止变化后再重建图表，避免逐键重绘抖动 */
const AUTO_REGEN_DEBOUNCE_MS = 500;

function formatDateYYYYMMDD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/**
 * 导出 PNG：先铺白底再绘制 canvas。
 * canvas 中心孔与外圈留白为透明，直接导出会显示为黑底；白底与页面卡片预览一致。
 * 不再叠加额外中心圆，避免遮挡一级类目标签。
 */
function buildSunburstExportUrl(canvas: HTMLCanvasElement): string {
  const cropSize = Math.min(canvas.width, canvas.height);
  const sourceX = Math.max(0, Math.floor((canvas.width - cropSize) / 2));
  const sourceY = Math.max(0, Math.floor((canvas.height - cropSize) / 2));
  const output = document.createElement('canvas');
  output.width = cropSize;
  output.height = cropSize;

  const ctx = output.getContext('2d');
  if (!ctx) {
    throw new Error('无法创建图片导出上下文');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cropSize, cropSize);

  ctx.drawImage(
    canvas,
    sourceX,
    sourceY,
    cropSize,
    cropSize,
    0,
    0,
    cropSize,
    cropSize
  );

  return output.toDataURL('image/png');
}

/**
 * 生成快照键：下载只在图表与当前输入一致时可用，避免拿到旧图。
 * 键按路径排序，避免"清空再填回"因录入顺序不同被误判为已过期。
 */
function snapshotOf(total: number, leaves: Record<string, number>): string {
  return JSON.stringify({
    total,
    leaves: Object.keys(leaves)
      .sort()
      .map(k => [k, leaves[k]]),
  });
}

interface SunburstStageProps {
  hasChart: boolean;
  chartSectionRef: React.RefObject<HTMLElement>;
  chartWrapRef: React.RefObject<HTMLDivElement>;
  chartData: ChartNode[];
  chartSize: { width: number; height: number };
  setChartSize: React.Dispatch<React.SetStateAction<{ width: number; height: number }>>;
}

/**
 * 状态变化：点击「生成图表」后，空态卡与图表区交叉淡切——
 * 两层叠放在同一 grid 单元（不推挤布局），图表区以 medium 档（240ms）淡入，
 * 空态卡以 exit-medium 档（180ms）淡出并让出交互；图表本体已关 G2 动画，
 * 入场只有容器淡切一层。图表仅在生成后挂载，懒加载不被空态触发。
 */
function SunburstStage({
  hasChart,
  chartSectionRef,
  chartWrapRef,
  chartData,
  chartSize,
  setChartSize,
}: SunburstStageProps) {
  return (
    <section ref={chartSectionRef} aria-label="旭日图预览" className="grid flex-1">
      <div
        className={`[grid-area:1/1] flex-1 flex items-center justify-center min-h-[min(280px,50vh)] p-4 sm:p-8 bg-[var(--bg-card)] border border-dashed border-[var(--border-muted)] rounded-2xl [transition:opacity_var(--motion-duration-exit-medium)_var(--motion-ease-in)] ${
          hasChart ? 'pointer-events-none opacity-0' : 'opacity-100'
        }`}
        aria-hidden={hasChart}
      >
        <p className="m-0 text-[0.9375rem] text-[var(--text-muted)] text-center max-w-[40ch]">
          填写各分类持仓金额后点击「生成图表」；总投资额可留空，将按持仓合计作图。
        </p>
      </div>
      {hasChart && (
        <div className="[grid-area:1/1] animate-[viewFadeIn_var(--motion-duration-medium)_var(--motion-ease-out)_both]">
          <LazySunburstChart
            chartData={chartData}
            chartWrapRef={chartWrapRef}
            chartSize={chartSize}
            setChartSize={setChartSize}
          />
          {/* 图例说明：表单树里没有「现金」行，图中该类目由未分配金额自动生成，需就地交代口径 */}
          <p className="m-0 mt-3 text-xs text-[var(--text-muted)] text-center">
            图中「{CASH_CATEGORY_NAME}」为总投资额减去已填持仓的未分配部分，随金额自动计入。
          </p>
        </div>
      )}
    </section>
  );
}

/**
 * 旭日图页面：按分类填写持仓金额生成占比旭日图。
 * 录入防抖落本地草稿（刷新/切走自动恢复）；生成过图表后金额变化自动重绘，
 * 下载仅在图表与当前输入一致时可用。
 */
/** 叶子金额浅比较（键集合 + 各值相等）：恢复快照与当前输入的一致性判定 */
function sameLeafAmounts(
  a: Record<string, number>,
  b: Record<string, number>
): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(key => a[key] === b[key]);
}

export default function SunburstPage() {
  const { message, modal } = App.useApp();
  const [totalInvestment, setTotalInvestment] = useState<number | null>(null);
  const [leafAmounts, setLeafAmounts] = useState<Record<string, number>>({});
  const [chartData, setChartData] = useState<ChartNode[] | null>(null);
  /** 草稿恢复提示：挂载时存在非空草稿则置真，清空重填后收回 */
  const [draftRestored, setDraftRestored] = useState(false);
  const [restoredItemCount, setRestoredItemCount] = useState(0);
  const chartWrapRef = useRef<HTMLDivElement>(null);
  const chartSectionRef = useRef<HTMLElement>(null);
  const [chartSize, setChartSize] = useState({ width: 800, height: 600 });

  // 草稿恢复：挂载时读取本地草稿（初始渲染保持空表单，避免 SSR 水合不一致；
  // 坏数据与存储不可用由 loadPositionDraft 内部静默回退 null）
  useEffect(() => {
    const draft = loadPositionDraft();
    if (!draft) return;
    // 只恢复当前分类树上仍存在的叶子：树上改名/移除过的孤儿金额一并剪掉，
    // 避免「看不见的金额」参与合计（超额警告/现金缩水却无从下手）
    const validLeaves = new Set(listPositionLeafPaths(POSITION_CATEGORY_TREE));
    const leafAmounts = Object.fromEntries(
      Object.entries(draft.leafAmounts).filter(([path]) => validLeaves.has(path))
    );
    const pruned = { totalInvestment: draft.totalInvestment, leafAmounts };
    if (isDraftEmpty(pruned)) {
      clearPositionDraft();
      return;
    }
    setTotalInvestment(pruned.totalInvestment);
    setLeafAmounts(leafAmounts);
    setRestoredItemCount(countDraftItems(pruned));
    setDraftRestored(true);
    // 记录恢复时刻的输入快照：横幅退场只认「与快照不一致的后续改动」，
    // 不依赖 effect 触发顺序（恢复赋值本身绝不能清掉横幅）
    restoredInputsRef.current = {
      total: pruned.totalInvestment,
      leaves: pruned.leafAmounts,
    };
  }, []);

  /** 恢复时刻的输入快照：横幅可见性在渲染期派生（无 effect、无状态更新链，
   *  从时序上杜绝「恢复赋值被误判为用户改动」把横幅顶掉的问题） */
  const restoredInputsRef = useRef<{
    total: number | null;
    leaves: Record<string, number>;
  } | null>(null);

  // 草稿自动保存：金额变化 400ms 防抖写入；回到空表单时移除草稿键；
  // 离开页面（卸载）与刷新/关闭（pagehide）时同步冲刷，防抖窗口内不丢键击
  const saveDraftRef = useRef((): void => {
    savePositionDraft({ totalInvestment, leafAmounts });
  });
  saveDraftRef.current = () => {
    savePositionDraft({ totalInvestment, leafAmounts });
  };
  useEffect(() => {
    const timer = window.setTimeout(
      () => saveDraftRef.current(),
      POSITION_DRAFT_DEBOUNCE_MS
    );
    return () => window.clearTimeout(timer);
  }, [totalInvestment, leafAmounts]);
  useEffect(() => {
    const flush = (): void => saveDraftRef.current();
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  /** 清空重填：丢弃已恢复内容属破坏性操作，modal.confirm 二次确认后执行 */
  const handleClearDraft = useCallback(() => {
    modal.confirm({
      title: '清空已恢复的录入？',
      content: '将丢弃本次恢复的总投资额与全部持仓金额，从空表单重新开始填写。',
      okText: '清空',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: () => {
        setTotalInvestment(null);
        setLeafAmounts({});
        setDraftRestored(false);
        clearPositionDraft();
      },
    });
  }, [modal]);

  /** 已填持仓合计：总额留空时按它作图（系统能判断的不留给用户） */
  const allocatedTotal = useMemo(
    () => Object.values(leafAmounts).reduce((sum, v) => sum + v, 0),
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

  // 生成快照（键见模块级 snapshotOf）：旧图 + 新输入判定为"已过期"，锁定下载
  const chartSnapshotRef = useRef<string>('');
  /** 本会话是否已成功生成过图表：自动重绘只在此之后启用 */
  const hasGeneratedRef = useRef(false);
  /** 是否已执行过出图后的滚动定位：只在首次出图触发一次 */
  const hasScrolledToChartRef = useRef(false);
  const chartStale =
    chartData != null &&
    chartSnapshotRef.current !== snapshotOf(effectiveTotal, leafAmounts);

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

  /**
   * 按当前输入构建图表数据；不可生成（无有效总额 / 超额 / 空数据）返回 null。
   * 手动生成与自动重绘共用同一判定口径。
   */
  const buildChartData = useCallback((): ChartNode[] | null => {
    const total = totalInvestment ?? allocatedTotal;
    if (!canGenerateSunburstChart(total)) return null;
    // 超额判断与表单警告同一精度（按分归一），避免 0.10+0.20 > 0.30 这类浮点误差误拦
    if (
      totalInvestment != null &&
      roundAmount(allocatedTotal) > roundAmount(totalInvestment)
    ) {
      return null;
    }
    const data = buildSunburstChartDataFromNodes(calculatedNodes, total);
    if (data.length === 0) return null;
    return data;
  }, [totalInvestment, allocatedTotal, calculatedNodes]);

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
    // 超额时阻止生成：表单已有警告，不让错误状态进入图表
    if (
      totalInvestment != null &&
      roundAmount(allocatedTotal) > roundAmount(totalInvestment)
    ) {
      message.error('持仓合计超过总投资额，请调整金额后生成');
      return;
    }
    const data = buildChartData();
    if (!data) {
      // 兜底：占比全零等异常情况下不假装生成成功（快照不更新，下载锁定语义不变）
      message.error('没有可生成的持仓数据，请检查已填金额');
      return;
    }
    // 快照在确认生成成功后才更新：失败时保持旧快照，旧图+新输入仍判定为"已过期"
    chartSnapshotRef.current = snapshotOf(effectiveTotal, leafAmounts);
    hasGeneratedRef.current = true;
    setChartData(data);
    message.success(
      totalInvestment == null ? '图表已生成（按持仓合计作图）' : '图表已生成'
    );
  }, [
    totalInvestment,
    allocatedTotal,
    effectiveTotal,
    leafAmounts,
    buildChartData,
    message,
  ]);

  // 自动重绘：已生成过图表后，金额变化经防抖自动重建，图表与下载始终跟随输入；
  // 无效中间态（清空、超额）静默保留最后一张有效图，不弹提示、不打断录入
  useEffect(() => {
    if (!hasGeneratedRef.current) return;
    if (chartSnapshotRef.current === snapshotOf(effectiveTotal, leafAmounts)) return;
    const timer = window.setTimeout(() => {
      const data = buildChartData();
      if (!data) return;
      chartSnapshotRef.current = snapshotOf(effectiveTotal, leafAmounts);
      setChartData(data);
    }, AUTO_REGEN_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [effectiveTotal, leafAmounts, buildChartData]);

  useEffect(() => {
    if (!chartData?.length) return;
    if (hasScrolledToChartRef.current) return;
    const timer = window.setTimeout(() => {
      // 状态变化：首次出图后滚动定位到图表——自动重绘不再触发，避免录入中被滚动拽走；
      // reduced-motion 时退化为即时定位，与入场淡切错峰 300ms，避免滚动进行中内容还在闪现。
      // 标记在定时器触发时才置位：300ms 内图表若被自动重绘替换，重挂的定时器仍能完成定位
      hasScrolledToChartRef.current = true;
      chartSectionRef.current?.scrollIntoView({
        behavior: isReducedMotion() ? 'auto' : 'smooth',
        block: 'center',
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [chartData]);

  /** 画布已为当前数据落笔：解锁下载（React 状态先于异步重绘，直接解锁会导出旧图） */
  const [chartPainted, setChartPainted] = useState(false);
  useEffect(() => {
    if (!chartData) return;
    setChartPainted(false);
    let cancelled = false;
    // 双 requestAnimationFrame：确保图表库完成本轮数据到画布的绘制
    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(() => {
        if (!cancelled) setChartPainted(true);
      });
      raf2Ref.current = raf2;
    });
    const raf2Ref = { current: raf1 };
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2Ref.current);
    };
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
      a.download = `${EXPORT_FILE_PREFIX}${dateStr}${EXPORT_FILE_EXT}`;
      a.click();
      message.success('已下载图片');
    } catch {
      message.error('下载失败，请重试');
    }
  }, [message]);

  const hasChart = (chartData?.length ?? 0) > 0;

  return (
    <div className="sunburst-page min-h-[60vh] flex flex-col w-full text-[var(--text-primary)]">
      <PositionConfigForm
        totalInvestment={totalInvestment}
        onTotalInvestmentChange={handleTotalInvestmentChange}
        leafAmounts={leafAmounts}
        onLeafAmountChange={handleLeafAmountChange}
        calculatedNodes={calculatedNodes}
        warnings={warnings}
        draftRestored={
          draftRestored &&
          restoredInputsRef.current != null &&
          restoredInputsRef.current.total === totalInvestment &&
          sameLeafAmounts(restoredInputsRef.current.leaves, leafAmounts)
        }
        restoredItemCount={restoredItemCount}
        onClearDraft={handleClearDraft}
      />

      <section
        className="mb-6 flex flex-wrap gap-2 items-center [&_button]:flex-1 sm:[&_button]:flex-none sm:min-w-[7rem]"
        aria-label="图表操作"
      >
        <button
          type="button"
          className={SUNBURST_BTN_PRIMARY}
          onClick={handleGenerateChart}
        >
          {chartData ? '重新生成图表' : '生成图表'}
        </button>
        {hasChart && (
          <button
            type="button"
            className={SUNBURST_BTN_SECONDARY}
            onClick={handleDownloadPng}
            disabled={chartStale || !chartPainted}
            title={
              chartStale
                ? '金额已修改，重新生成后可下载'
                : undefined
            }
          >
            下载图表 PNG
          </button>
        )}
        {hasChart &&
        chartStale &&
        canGenerateSunburstChart(effectiveTotal) &&
        !(
          totalInvestment != null &&
          roundAmount(allocatedTotal) > roundAmount(totalInvestment)
        ) ? (
          <span className="text-xs text-[var(--text-muted)]">
            金额已修改，重新生成后可下载
          </span>
        ) : null}
      </section>

      <SunburstStage
        hasChart={hasChart}
        chartSectionRef={chartSectionRef}
        chartWrapRef={chartWrapRef}
        chartData={chartData ?? []}
        chartSize={chartSize}
        setChartSize={setChartSize}
      />
    </div>
  );
}
