'use client';

import { useGSAP } from '@gsap/react';
import { Button, Drawer, Spin } from 'antd';
import { gsap } from 'gsap';
import { useRef, type ComponentProps } from 'react';

import { ErrorAlert } from '@/components/grid/error-alert';
import { GridParamsPanel } from '@/components/grid/grid-params-panel';
import { GridParamsSummaryBar } from '@/components/grid/grid-params-summary-bar';
import { GridPrimaryKpiRow } from '@/components/grid/grid-primary-kpi-row';
import {
  GridResultTable,
  type GridPositionQuote,
  type GridResultTradeActions,
} from '@/components/grid/grid-result-table';
import { LazyStrategyComparisonChart } from '@/components/grid/lazy-strategy-comparison-chart';
import { StatsCards } from '@/components/grid/stats-cards';
import { MOTION, isReducedMotion } from '@/lib/motion';
import type { GridParams, GridRunResult } from '@/types/grid';
import type { GridStrategySaveState } from '@/lib/grid/grid-strategy-workflow';

type ParamsPanelFieldProps = Omit<
  ComponentProps<typeof GridParamsPanel>,
  'embedded' | 'footer'
>;

export interface GridCalculatorViewProps {
  result: GridRunResult | null;
  hasResult: boolean;
  errors: string[];
  summaryParams: GridParams;
  priceDecimals: number;
  strategyName: string | null;
  draftDirty: boolean;
  saveState: GridStrategySaveState;
  saveLoading: boolean;
  /** 正在按深链打开指定云端策略 */
  deepLinkLoading?: boolean;
  paramsDrawerOpen: boolean;
  isMobile: boolean;
  shellRef: React.RefObject<HTMLElement | null>;
  resultEntrancePlayedRef: React.MutableRefObject<boolean>;
  paramsPanelProps: ParamsPanelFieldProps;
  positionQuote: GridPositionQuote;
  tradeActions: GridResultTradeActions;
  onGenerate: () => void;
  onRegenerate: () => void;
  onSave: () => void;
  onOpenParamsDrawer: () => void;
  onCloseParamsDrawer: () => void;
  onResetResult: () => void;
}

/**
 * 网格计算器页签视图：承载首次配置空态、已生成结果区、参数抽屉与结果区入场动效。
 */
export function GridCalculatorView({
  result,
  hasResult,
  errors,
  summaryParams,
  priceDecimals,
  strategyName,
  draftDirty,
  saveState,
  saveLoading,
  deepLinkLoading = false,
  paramsDrawerOpen,
  isMobile,
  shellRef,
  resultEntrancePlayedRef,
  paramsPanelProps,
  positionQuote,
  tradeActions,
  onGenerate,
  onRegenerate,
  onSave,
  onOpenParamsDrawer,
  onCloseParamsDrawer,
  onResetResult,
}: GridCalculatorViewProps) {
  const resultRegionRef = useRef<HTMLDivElement | null>(null);

  /**
   * 结果区入场语言：首次生成时 KPI 行/图卡/明细卡/表格卡 fade+translateY stagger 进场；
   * 重新生成、打开云端策略、恢复草稿共用「内容替换」语言——整区纯淡切并让摘要条
   * 策略名/参数摘要微闪一次，交代「内容换了」而不重播整列。
   */
  useGSAP(
    () => {
      const region = resultRegionRef.current;
      if (!region || isReducedMotion()) return;
      if (!resultEntrancePlayedRef.current) {
        resultEntrancePlayedRef.current = true;
        const cards = region.querySelectorAll('.grid-result-card');
        gsap.fromTo(
          cards,
          { autoAlpha: 0, y: 12 },
          {
            autoAlpha: 1,
            y: 0,
            duration: MOTION.duration.medium,
            ease: MOTION.ease.out,
            stagger: MOTION.stagger.card,
          }
        );
        return;
      }
      gsap.fromTo(
        region,
        { autoAlpha: 0.35 },
        {
          autoAlpha: 1,
          duration: MOTION.duration.small,
          ease: MOTION.ease.out,
        }
      );
      const summaryBits = (shellRef.current ?? document).querySelectorAll(
        '.grid-summary-bar__strategy-name, .grid-summary-bar__meta'
      );
      if (summaryBits.length > 0) {
        gsap.fromTo(
          summaryBits,
          { autoAlpha: 0.35 },
          {
            autoAlpha: 1,
            duration: MOTION.duration.small,
            ease: MOTION.ease.out,
          }
        );
      }
    },
    { dependencies: [result] }
  );

  const calculationErrors = result?.calculationErrors ?? [];
  const warnings = result?.warnings ?? [];
  const strategyState = result?.state ?? null;
  const stressTest = result?.stressTest ?? null;
  const gridData = result?.gridData ?? [];
  const aggregatedRows = result?.aggregatedRows ?? [];
  const legs = result?.legs ?? [];

  const renderSubmitFooter = (label: string, onClick: () => void) => (
    <div className="space-y-2">
      <Button
        type="primary"
        size="large"
        shape="round"
        block
        onClick={onClick}
        disabled={errors.length > 0}
      >
        {label}
      </Button>
      {errors.length > 0 ? (
        <p className="text-xs text-[var(--danger)]">{errors[0]}</p>
      ) : null}
    </div>
  );

  if (!hasResult) {
    return (
      <>
        <ErrorAlert errors={errors} />
        <ErrorAlert errors={calculationErrors} title="策略生成失败" />

        <div className="grid grid-cols-12 gap-4 sm:gap-8 xl:gap-10">
          <div className="col-span-12 xl:col-span-4">
            <GridParamsPanel
              {...paramsPanelProps}
              footer={renderSubmitFooter('生成策略', onGenerate)}
            />
          </div>

          <div className="col-span-12 xl:col-span-8">
            <div className="flex min-h-[320px] items-center justify-center rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] px-4 sm:min-h-[480px] sm:px-6 lg:min-h-[520px]">
              {deepLinkLoading ? (
                <Spin size="large" tip="正在打开策略…">
                  <div className="h-16 w-48" aria-hidden />
                </Spin>
              ) : (
                <div className="max-w-sm text-center">
                  <p className="mb-2 text-sm font-medium text-[var(--foreground)]">
                    {calculationErrors.length > 0
                      ? '未能生成有效档位'
                      : '尚无计算结果'}
                  </p>
                  <p className="text-[13px] leading-relaxed text-[var(--muted-foreground)]">
                    {calculationErrors.length > 0
                      ? calculationErrors[0]
                      : '完成左侧参数配置后点击「生成策略」，策略优势推演与明细表格将在此呈现'}
                  </p>
                  {calculationErrors.length > 0 ? (
                    <Button
                      type="link"
                      className="mt-3 font-semibold"
                      onClick={onResetResult}
                    >
                      返回修改
                    </Button>
                  ) : (
                    <Button
                      type="primary"
                      shape="round"
                      className="mt-5"
                      disabled={errors.length > 0}
                      onClick={onGenerate}
                    >
                      按当前参数生成策略
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <GridParamsSummaryBar
        basePrice={summaryParams.basePrice}
        minPrice={summaryParams.minPrice}
        amountPerGrid={summaryParams.amountPerGrid}
        gridCount={gridData.length}
        priceDecimals={priceDecimals}
        strategyName={strategyName}
        draftDirty={draftDirty}
        onEdit={onOpenParamsDrawer}
        saveLabel={saveState.label}
        saveDisabled={saveState.disabled}
        saveLoading={saveLoading}
        saveReason={saveState.reason}
        onSave={onSave}
      />

      {/* 参数告警与跌破边界提示：进场 0fr→1fr 展开加淡入，离场瞬切（见 grid.css .grid-reveal） */}
      {warnings.length > 0 && (
        <div className="grid-reveal">
          <div className="grid-reveal__inner">
            <div className="mb-4 space-y-2">
              {warnings.map(warning => (
                <div
                  key={warning.code}
                  role="alert"
                  className={`rounded-[var(--radius-compact)] border px-4 py-3 text-sm ${
                    warning.level === 'error'
                      ? 'border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_8%,var(--card))]'
                      : 'border-[color-mix(in_srgb,var(--accent-warm)_40%,var(--border))] bg-[color-mix(in_srgb,var(--accent-warm)_6%,var(--card))]'
                  }`}
                >
                  {warning.message}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {strategyState === 'stopped' && (
        <div className="grid-reveal">
          <div className="grid-reveal__inner">
            <div
              role="status"
              className="mb-4 rounded-[var(--radius-compact)] border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_8%,var(--card))] px-4 py-3 text-sm"
            >
              当前价格已跌破最低价边界。本策略不再自动加码，等待价格回到网格区间，或重新调整基准价与最低价。
            </div>
          </div>
        </div>
      )}

      {/* 结果区：四张卡片带 grid-result-card 标记，供首次生成 stagger 入场选中 */}
      <div className="space-y-8" ref={resultRegionRef}>
        {stressTest ? (
          <div className="grid-result-card">
            <GridPrimaryKpiRow stressTest={stressTest} />
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 xl:gap-8">
          <div className="grid-result-card grid-card flex h-full flex-col p-4 sm:p-6 md:p-8 xl:col-span-7">
            <LazyStrategyComparisonChart
              gridData={gridData}
              basePrice={summaryParams.basePrice}
              priceDecimals={priceDecimals}
            />
          </div>

          <div className="grid-result-card grid-card h-full p-4 sm:p-6 md:p-8 xl:col-span-5">
            <div className="mb-5 border-b border-[var(--border)] pb-4">
              <h3 className="ds-section-title">资金与收益明细</h3>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                资金压力、滚动收益与底仓
              </p>
            </div>
            {stressTest ? (
              <StatsCards stressTest={stressTest} omitPrimary compact />
            ) : null}
          </div>
        </div>

        <div className="grid-result-card grid-card p-4 sm:p-6 md:p-8">
          <div className="mb-6 border-b border-[var(--border)] pb-4 sm:mb-8 sm:pb-6">
            <h3 className="ds-section-title text-lg">网格计算结果</h3>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              共 {gridData.length} 个网格档位 · {aggregatedRows.length} 个聚合组
            </p>
          </div>

          <GridResultTable
            aggregatedRows={aggregatedRows}
            legs={legs}
            basePrice={summaryParams.basePrice}
            priceDecimals={priceDecimals}
            positionQuote={positionQuote}
            tradeActions={tradeActions}
          />
        </div>
      </div>

      <Drawer
        title="修改参数"
        open={paramsDrawerOpen}
        onClose={onCloseParamsDrawer}
        placement={isMobile ? 'bottom' : 'right'}
        width={isMobile ? undefined : 420}
        height={isMobile ? '90%' : undefined}
        destroyOnHidden={false}
        getContainer={() => shellRef.current ?? document.body}
        rootClassName="grid-params-drawer"
        styles={{
          body: { padding: 16 },
        }}
      >
        <ErrorAlert errors={errors} />
        <GridParamsPanel
          {...paramsPanelProps}
          embedded
          footer={renderSubmitFooter('重新生成', onRegenerate)}
        />
      </Drawer>
    </>
  );
}
