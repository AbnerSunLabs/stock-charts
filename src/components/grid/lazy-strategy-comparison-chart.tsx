"use client";

import dynamic from "next/dynamic";

/**
 * 策略对比图为 Recharts 重模块，按需加载避免进入 grid 首包。
 */
export const LazyStrategyComparisonChart = dynamic(
  () =>
    import("@/components/grid/strategy-comparison-chart").then((m) => ({
      default: m.StrategyComparisonChart,
    })),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex min-h-[420px] xl:min-h-[480px] flex-col justify-between gap-4 rounded-lg p-1"
        role="status"
        aria-busy="true"
      >
        <p className="sr-only">正在加载策略对比图…</p>
        <div className="space-y-2">
          <div className="motion-skeleton h-5 w-40 rounded-md" />
          <div className="motion-skeleton h-3.5 w-64 rounded-md" />
        </div>
        <div className="motion-skeleton min-h-[340px] w-full flex-1 rounded-xl" />
      </div>
    ),
  }
);
