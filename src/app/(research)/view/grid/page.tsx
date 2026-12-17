'use client';

import { LoginModal } from '@/components/auth/login-modal';
import { UserMenu } from '@/components/auth/user-menu';
import { GridAntdProvider } from '@/components/grid/grid-antd-provider';
import { GridCalculatorView } from '@/components/grid/grid-calculator-view';
import {
  BoardSkeleton,
  GridPortfolioBoard,
} from '@/components/grid/grid-portfolio-board';
import { GridStrategyLibraryDrawer } from '@/components/grid/grid-strategy-library-drawer';
import { GridStrategyNameOverlay } from '@/components/grid/grid-strategy-name-overlay';
import { GridTradeEntryModal } from '@/components/grid/grid-trade-entry-modal';
import { GridTradeJournal } from '@/components/grid/grid-trade-journal';
import { useGridCalculator } from '@/hooks/use-grid-calculator';
import { useGridDeepLink, type GridMainTab } from '@/hooks/use-grid-deep-link';
import { useGridLatestClose } from '@/hooks/use-grid-latest-close';
import { useGridNameModal } from '@/hooks/use-grid-name-modal';
import { useGridParams } from '@/hooks/use-grid-params';
import { useGridStrategyBoard } from '@/hooks/use-grid-strategy-board';
import { useGridStrategyPersistence } from '@/hooks/use-grid-strategy-persistence';
import { useGridStrategyTrades } from '@/hooks/use-grid-strategy-trades';
import { useGridTradeEntry } from '@/hooks/use-grid-trade-entry';
import { useKeyedInFlight } from '@/hooks/use-keyed-in-flight';
import { describeError } from '@/lib/describe-error';
import {
  getGridStrategySaveState,
  hasDiscardableGridChanges,
  isDraftConfigDirty,
} from '@/lib/grid/grid-strategy-workflow';
import { isReducedMotion } from '@/lib/motion-tokens';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { GridStrategyRepository } from '@/lib/supabase/grid-strategy-repository';
import { DEFAULT_GRID_PARAMS, type GridRunResult } from '@/types/grid';
import type {
  GridStrategyConfigV1,
  GridStrategyMetadata,
  GridStrategySavePayload,
  SavedGridStrategyV1,
} from '@/types/grid-strategy-storage';
import { App, Button, Card, Empty, Grid, Tabs } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * 网格交易策略页（Coinbase 双态布局 + 云端保存）。
 */
export default function GridStrategyPage() {
  return (
    <div className="relative overflow-x-clip text-[var(--foreground)] animate-[opacityFadeIn_var(--motion-duration-medium)_var(--motion-ease-out)_both]">
      <GridAntdProvider>
        <GridStrategyPageInner />
      </GridAntdProvider>
    </div>
  );
}

function GridStrategyPageInner() {
  const { modal, message } = App.useApp();
  const [result, setResult] = useState<GridRunResult | null>(null);
  const [generatedConfig, setGeneratedConfig] =
    useState<GridStrategyConfigV1 | null>(null);
  const [generatedDirty, setGeneratedDirty] = useState(false);
  const [dynamicGridEnabled, setDynamicGridEnabled] = useState(false);
  const [dynamicGridMode, setDynamicGridMode] = useState<
    'stable' | 'aggressive'
  >('stable');
  const [paramsDrawerOpen, setParamsDrawerOpen] = useState(false);
  const [openingStrategyId, setOpeningStrategyId] = useState<string | null>(
    null
  );
  const shellRef = useRef<HTMLElement | null>(null);
  const clearStaleStrategyParamRef = useRef<() => void>(() => {});

  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;
  /** 结果区整组卡片入场只在「首次生成」播放，切页签返回时不重播整列 stagger */
  const resultEntrancePlayedRef = useRef(false);

  useEffect(() => {
    shellRef.current = document.querySelector('.grid-shell');
  }, []);

  const nameModal = useGridNameModal();

  const {
    params,
    updateParam,
    setAlignLastGridToStep,
    replaceParams,
    validateParams,
    errors,
    priceDecimals,
  } = useGridParams(DEFAULT_GRID_PARAMS);

  const { calculateGrid } = useGridCalculator({
    params,
    validateParams,
    dynamicGridEnabled,
    dynamicGridMode,
  });

  const draftConfig: GridStrategyConfigV1 = useMemo(
    () => ({
      params,
      dynamicGridEnabled,
      dynamicGridMode,
    }),
    [params, dynamicGridEnabled, dynamicGridMode]
  );

  // 草稿基线：从未生成结果时的对照物。新建重置回到默认，打开/保存后随配置更新，
  // 使"首次生成前"的参数编辑也纳入放弃确认（否则会被静默丢弃）
  const baselineConfigRef = useRef<GridStrategyConfigV1>({
    params: DEFAULT_GRID_PARAMS,
    dynamicGridEnabled: false,
    dynamicGridMode: 'stable',
  });
  const draftDirty = isDraftConfigDirty(
    draftConfig,
    generatedConfig,
    baselineConfigRef.current
  );

  const applyOpenedStrategy = useCallback(
    (strategy: SavedGridStrategyV1) => {
      replaceParams(strategy.config.params);
      setDynamicGridEnabled(strategy.config.dynamicGridEnabled);
      setDynamicGridMode(strategy.config.dynamicGridMode);
      setGeneratedConfig(strategy.config);
      baselineConfigRef.current = strategy.config;
      setResult(strategy.resultSnapshot);
      setGeneratedDirty(false);
      setParamsDrawerOpen(false);
    },
    [replaceParams]
  );

  // 单一策略仓储实例，供 persistence 与 board 共享
  const strategyRepo = useMemo(
    () => new GridStrategyRepository(createBrowserSupabaseClient()),
    []
  );

  const persistence = useGridStrategyPersistence({
    repository: strategyRepo,
    onOpenStrategy: applyOpenedStrategy,
    onRestorePendingSave: (payload: GridStrategySavePayload) => {
      // 恢复的是用户自己的草稿：网址里残留的深链策略就此作废
      clearStaleStrategyParamRef.current();
      replaceParams(payload.config.params);
      setDynamicGridEnabled(payload.config.dynamicGridEnabled);
      setDynamicGridMode(payload.config.dynamicGridMode);
      setGeneratedConfig(payload.config);
      setResult(payload.resultSnapshot);
      setGeneratedDirty(true);
      nameModal.openCreate();
      message.success('已恢复待保存策略，请命名后保存');
    },
    onDeleteCurrentStrategy: () => {
      setGeneratedDirty(true);
    },
  });

  const tradesApi = useGridStrategyTrades({
    enabled: Boolean(persistence.user),
    // 登出/换账号时作废在途流水请求并清空现役状态
    userId: persistence.user?.id ?? null,
  });

  const handleBoardListError = useCallback(
    (error: unknown) => {
      message.error(describeError(error, '加载看板失败，请重试'));
    },
    [message]
  );

  const {
    boardStrategies,
    boardLoading,
    boardError,
    boardFetched,
    refreshBoardStrategies,
  } = useGridStrategyBoard({
    userId: persistence.user?.id ?? null,
    repository: strategyRepo,
    onListError: handleBoardListError,
  });

  const handleOpenStrategyError = useCallback(
    (error: unknown) => {
      message.error(describeError(error, '打开失败，请重试'));
    },
    [message]
  );

  const {
    mainTab,
    switchMainTab,
    mainTabRef,
    journalStrategyFilter,
    setJournalStrategyFilter,
    clearStaleStrategyParam,
    openingDeepLink,
  } = useGridDeepLink({
    userId: persistence.user?.id ?? null,
    openStrategy: persistence.openStrategy,
    onOpenStrategyError: handleOpenStrategyError,
    boardLoading,
    boardFetched,
    boardStrategies,
  });

  useEffect(() => {
    clearStaleStrategyParamRef.current = clearStaleStrategyParam;
  }, [clearStaleStrategyParam]);

  useEffect(() => {
    if (mainTab === 'board' || mainTab === 'journal') {
      void refreshBoardStrategies();
    }
  }, [mainTab, refreshBoardStrategies, persistence.strategies]);

  const latestClose = useGridLatestClose(
    persistence.currentStrategy?.symbol ?? ''
  );

  const tradeEntry = useGridTradeEntry({
    currentStrategyId: persistence.currentStrategy?.id ?? null,
    result,
    params,
    priceDecimals,
    latestClose,
    allTrades: tradesApi.trades,
    createTrade: tradesApi.createTrade,
  });

  const hasResult =
    result !== null &&
    result.gridData.length > 0 &&
    result.stressTest !== null &&
    result.calculationErrors.length === 0;

  const saveState = getGridStrategySaveState({
    hasResult,
    hasCloudId: persistence.currentStrategy !== null,
    draftDirty,
    generatedDirty,
  });

  const buildSavePayload = (): GridStrategySavePayload | null => {
    if (!generatedConfig || !result || !hasResult) return null;
    return {
      config: {
        ...generatedConfig,
        note:
          generatedConfig.note || persistence.currentStrategy?.note || '',
      },
      resultSnapshot: result,
    };
  };

  const confirmDiscardIfNeeded = (
    onConfirm: () => void,
    kind: 'open' | 'create' = 'open'
  ) => {
    const discardable = hasDiscardableGridChanges({
      hasResult,
      hasCloudId: persistence.currentStrategy !== null,
      draftDirty,
      generatedDirty,
    });
    if (!discardable) {
      onConfirm();
      return;
    }
    void modal.confirm({
      title: '放弃未保存的更改？',
      content:
        kind === 'create'
          ? '当前有未保存的结果或尚未重新生成的参数修改，另起一份将覆盖当前页面。云端已保存的策略不会被删除。'
          : '当前有未保存的结果或尚未重新生成的参数修改，打开其他策略将覆盖当前页面。',
      okText: kind === 'create' ? '放弃并新建' : '放弃并打开',
      cancelText: '取消',
      onOk: onConfirm,
    }).then(() => undefined, () => undefined);
  };

  const resetCalculatorDraft = () => {
    replaceParams(DEFAULT_GRID_PARAMS);
    setDynamicGridEnabled(false);
    setDynamicGridMode('stable');
    setResult(null);
    setGeneratedConfig(null);
    setGeneratedDirty(false);
    setParamsDrawerOpen(false);
    baselineConfigRef.current = {
      params: DEFAULT_GRID_PARAMS,
      dynamicGridEnabled: false,
      dynamicGridMode: 'stable',
    };
  };

  const handleCreateGridStrategy = () => {
    confirmDiscardIfNeeded(() => {
      persistence.cancelInFlightOpen();
      setOpeningStrategyId(null);
      clearStaleStrategyParam();
      persistence.clearCurrentStrategy();
      resetCalculatorDraft();
      switchMainTab('calc');
    }, 'create');
  };

  const applyCalculationResult = () => {
    const validation = validateParams();
    if (!validation.isValid) {
      message.error('请检查参数设置');
      return false;
    }

    const next = calculateGrid();
    if (next.calculationErrors.length > 0) {
      setResult(next);
      message.error(next.calculationErrors[0]);
      return false;
    }

    setResult(next);
    setGeneratedConfig({
      params: { ...params },
      dynamicGridEnabled,
      dynamicGridMode,
      note: generatedConfig?.note || persistence.currentStrategy?.note || '',
    });
    setGeneratedDirty(true);
    message.success('策略已生成');
    return true;
  };

  const scrollToPrimaryKpis = useCallback(() => {
    window.setTimeout(() => {
      document.getElementById('grid-primary-kpis')?.scrollIntoView({
        behavior: isReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
    }, 120);
  }, []);

  const handleGenerateStrategy = () => {
    if (applyCalculationResult()) scrollToPrimaryKpis();
  };

  const handleRegenerate = () => {
    if (applyCalculationResult()) {
      setParamsDrawerOpen(false);
      scrollToPrimaryKpis();
    }
  };

  const handleSaveClick = () => {
    if (saveState.disabled) return;
    const payload = buildSavePayload();
    if (!payload) return;

    if (persistence.currentStrategy) {
      void (async () => {
        try {
          await persistence.updateCurrentStrategy(payload);
          setGeneratedDirty(false);
        } catch (error) {
          message.error(describeError(error, '更新失败，请重试'));
        }
      })();
      return;
    }

    if (persistence.requireLoginForSave(payload)) return;
    nameModal.openCreate();
  };

  const handleNameSubmit = async (
    name: string,
    symbol: string,
    note: string
  ) => {
    nameModal.setError(null);
    try {
      if (nameModal.mode === 'rename' && nameModal.renameTarget) {
        await persistence.renameStrategy(
          nameModal.renameTarget.id,
          name,
          symbol,
          note
        );
        if (persistence.currentStrategy?.id === nameModal.renameTarget.id) {
          setGeneratedConfig(prev => (prev ? { ...prev, note } : prev));
        }
        return;
      }
      const payload = buildSavePayload();
      if (!payload) {
        const err = new Error('当前没有可保存的结果');
        nameModal.setError(err.message);
        throw err;
      }
      await persistence.createStrategy(name, {
        ...payload,
        symbol,
        config: { ...payload.config, note },
      });
      setGeneratedConfig(prev => (prev ? { ...prev, note } : prev));
      if (generatedConfig) {
        baselineConfigRef.current = { ...generatedConfig, note };
      }
      setGeneratedDirty(false);
      void tradesApi.refresh();
    } catch (error) {
      nameModal.setError(describeError(error, '保存失败，请重试'));
      throw error;
    }
  };

  const handleOpenStrategy = (id: string, onOpened?: () => void) => {
    confirmDiscardIfNeeded(() => {
      persistence.cancelInFlightOpen();
      setOpeningStrategyId(id);
      void persistence
        .openStrategy(id)
        .then(opened => {
          if (!opened) return;
          clearStaleStrategyParam();
          onOpened?.();
        })
        .catch(handleOpenStrategyError)
        .finally(() => {
          setOpeningStrategyId(current => (current === id ? null : current));
        });
    });
  };

  const runInFlight = useKeyedInFlight();

  const handleDeleteStrategy = (strategy: GridStrategyMetadata) => {
    // 库表对 grid_strategy_trades.strategy_id 定义了 ON DELETE CASCADE
    const tradeCount = tradesApi.trades.filter(
      t => t.strategyId === strategy.id
    ).length;
    // 消费 confirm 返回的 thenable：onOk 抛错保留弹窗可重试，且不冒泡 unhandledrejection
    void modal.confirm({
      title: `删除策略「${strategy.name}」？`,
      content:
        tradeCount > 0
          ? `该策略及其 ${tradeCount} 笔成交流水将一并永久删除，无法恢复。`
          : '该策略及其全部成交流水（如有）将一并永久删除，无法恢复。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: () =>
        // 按策略 ID 在途去重：取消后再确认同一策略，不并发第二个删除请求
        runInFlight(strategy.id, async () => {
          try {
            await persistence.deleteStrategy(strategy.id);
            await tradesApi.refresh();
            message.success('已删除');
          } catch (error) {
            message.error(describeError(error, '删除失败，请重试'));
            throw error;
          }
        }),
    }).then(() => undefined, () => undefined);
  };

  const handleSignedOut = () => {
    const wasCloud = persistence.currentStrategy !== null;
    persistence.handleSignedOut();
    setOpeningStrategyId(null);
    if (wasCloud) {
      resetCalculatorDraft();
    }
  };

  const paramsPanelProps = {
    minTradeUnit: params.minTradeUnit,
    onMinTradeUnitChange: (value: number | null) =>
      updateParam('minTradeUnit', value),
    priceUnit: params.priceUnit,
    onPriceUnitChange: (value: number | null) =>
      updateParam('priceUnit', value),
    basePrice: params.basePrice,
    onBasePriceChange: (value: number | null) =>
      updateParam('basePrice', value),
    minPrice: params.minPrice,
    onMinPriceChange: (value: number | null) => updateParam('minPrice', value),
    amountPerGrid: params.amountPerGrid,
    onAmountPerGridChange: (value: number | null) =>
      updateParam('amountPerGrid', value),
    amountMultiplier: params.amountMultiplier,
    onAmountMultiplierChange: (value: number | null) =>
      updateParam('amountMultiplier', value),
    profitReserveMultiplier: params.profitReserveMultiplier,
    onProfitReserveMultiplierChange: (value: number | null) =>
      updateParam('profitReserveMultiplier', value),
    baseStep: params.smallGridStep,
    onBaseStepChange: (value: number) => updateParam('smallGridStep', value),
    mediumStep: params.mediumGridStep,
    onMediumStepChange: (value: number) => updateParam('mediumGridStep', value),
    largeStep: params.largeGridStep,
    onLargeStepChange: (value: number) => updateParam('largeGridStep', value),
    dynamicEnabled: dynamicGridEnabled,
    onDynamicEnabledChange: setDynamicGridEnabled,
    alignLastGridToStep: params.alignLastGridToStep,
    onAlignLastGridToStepChange: setAlignLastGridToStep,
    mode: dynamicGridMode,
    onModeChange: setDynamicGridMode,
  };

  const summaryParams = generatedConfig?.params ?? params;
  const loginTitle =
    persistence.loginPurpose === 'library'
      ? '登录以查看我的策略'
      : '登录以保存网格策略';
  const loginDescription =
    '使用 GitHub 账号登录后即可保存和管理网格策略。任意已登录 GitHub 账号均可使用，不限家庭白名单。';

  return (
    <div className="relative">
      <div className="site-container site-container--grid py-6 sm:py-8">
        <header className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-3">
              <h1 className="m-0 text-xl font-semibold tracking-[-0.025em] text-[var(--foreground)]">
                网格交易策略
              </h1>
              {persistence.user ? (
                <div className="sm:hidden shrink-0">
                  <UserMenu
                    user={persistence.user}
                    onSignedOut={handleSignedOut}
                  />
                </div>
              ) : null}
            </div>
            <p className="mt-1.5 max-w-2xl text-[13px] text-[var(--muted-foreground)]">
              配置价格边界与弹药，生成档位并查看资金压力与收益推演
            </p>
          </div>
          <div className="grid-header-actions">
            <Button
              type="primary"
              onClick={handleCreateGridStrategy}
            >
              创建网格策略
            </Button>
            <Button
              onClick={() => void persistence.openLibrary()}
            >
              我的策略
            </Button>
            {persistence.user ? (
              <div className="hidden sm:inline-flex">
                <UserMenu
                  user={persistence.user}
                  onSignedOut={handleSignedOut}
                />
              </div>
            ) : null}
          </div>
        </header>

        <Tabs
          activeKey={mainTab}
          onChange={key => switchMainTab(key as GridMainTab)}
          className="mb-4"
          items={[
            { key: 'board', label: '组合看板' },
            { key: 'calc', label: '计算器' },
            { key: 'journal', label: '流水' },
          ]}
        />

        {/* key 随页签切换重挂载：新内容做一次轻淡入，交代"切到哪一页" */}
        <div
          key={mainTab}
          className="animate-[viewFadeIn_var(--motion-duration-medium)_var(--motion-ease-out)_both]"
        >
          {mainTab === 'board' ? (
            <div key="board" className="grid-tab-panel">
              {persistence.authLoading ? (
                <BoardSkeleton />
              ) : !persistence.user ? (
                <Card>
                  <Empty description="登录后查看组合看板">
                    <Button
                      type="primary"
                      onClick={() => persistence.setLoginOpen(true)}
                    >
                      登录
                    </Button>
                  </Empty>
                </Card>
              ) : (
                <GridPortfolioBoard
                  strategies={boardStrategies}
                  trades={tradesApi.trades}
                  loading={boardLoading || tradesApi.loading}
                  fetched={boardFetched}
                  loadError={boardError ?? tradesApi.error}
                  onRetry={() => {
                    void refreshBoardStrategies();
                    void tradesApi.refresh();
                  }}
                  onGoCalculator={() => switchMainTab('calc')}
                  openingStrategyId={openingStrategyId}
                  onOpenCalculator={id => {
                    handleOpenStrategy(id, () => {
                      if (mainTabRef.current === 'board') switchMainTab('calc');
                    });
                  }}
                  onOpenJournal={id => {
                    setJournalStrategyFilter(id);
                    switchMainTab('journal');
                  }}
                  onEdit={nameModal.openRename}
                />
              )}
            </div>
          ) : null}

          {mainTab === 'journal' ? (
            <div key="journal" className="grid-tab-panel">
              {persistence.authLoading ? (
                <div
                  className="grid-card space-y-3 p-4 sm:p-6"
                  role="status"
                  aria-busy="true"
                  aria-label="正在核验登录状态"
                >
                  {[0, 1, 2, 3, 4].map(index => (
                    <div
                      key={index}
                      className="motion-skeleton h-10 w-full rounded-lg"
                    />
                  ))}
                </div>
              ) : !persistence.user ? (
                <div className="grid-card p-4 sm:p-6">
                  <Empty description="登录后查看成交流水">
                    <Button
                      type="primary"
                      onClick={() => persistence.setLoginOpen(true)}
                    >
                      登录
                    </Button>
                  </Empty>
                </div>
              ) : (
                <div className="grid-card p-4 sm:p-6">
                  <GridTradeJournal
                    strategies={boardStrategies}
                    trades={tradesApi.trades}
                    strategyId={journalStrategyFilter}
                    onStrategyChange={setJournalStrategyFilter}
                    loadError={tradesApi.error ?? boardError}
                    onRetry={() => {
                      void tradesApi.refresh();
                      void refreshBoardStrategies();
                    }}
                    loading={tradesApi.loading || boardLoading}
                    onEdit={async (id, payload) => {
                      await tradesApi.updateTrade(id, payload);
                    }}
                    onDelete={async id => {
                      await tradesApi.deleteTrade(id);
                    }}
                  />
                </div>
              )}
            </div>
          ) : null}

          {mainTab === 'calc' ? (
            <div key="calc" className="grid-tab-panel">
              <GridCalculatorView
                result={result}
                hasResult={hasResult}
                errors={errors}
                summaryParams={summaryParams}
                priceDecimals={priceDecimals}
                strategyName={persistence.currentStrategy?.name ?? null}
                draftDirty={draftDirty}
                saveState={saveState}
                saveLoading={persistence.saveLoading}
                deepLinkLoading={openingDeepLink}
                paramsDrawerOpen={paramsDrawerOpen}
                isMobile={isMobile}
                shellRef={shellRef}
                resultEntrancePlayedRef={resultEntrancePlayedRef}
                paramsPanelProps={paramsPanelProps}
                positionQuote={tradeEntry.positionQuote}
                tradeActions={tradeEntry.tradeActions}
                onGenerate={handleGenerateStrategy}
                onRegenerate={handleRegenerate}
                onSave={handleSaveClick}
                onOpenParamsDrawer={() => setParamsDrawerOpen(true)}
                onCloseParamsDrawer={() => setParamsDrawerOpen(false)}
                onResetResult={() => setResult(null)}
              />
            </div>
          ) : null}
        </div>
      </div>

      <LoginModal
        open={persistence.loginOpen}
        onClose={() => persistence.setLoginOpen(false)}
        redirectTo={
          typeof window === 'undefined'
            ? '/view/grid'
            : `${window.location.pathname}${window.location.search}`
        }
        title={loginTitle}
        description={loginDescription}
      />

      <GridStrategyLibraryDrawer
        open={persistence.libraryOpen}
        strategies={persistence.strategies}
        currentStrategyId={persistence.currentStrategy?.id ?? null}
        loading={persistence.listLoading}
        error={persistence.listError}
        actionId={persistence.actionId}
        isMobile={isMobile}
        onClose={persistence.closeLibrary}
        onRetry={() => void persistence.openLibrary()}
        onOpenStrategy={id =>
          handleOpenStrategy(id, () => switchMainTab('calc'))
        }
        onRenameStrategy={nameModal.openRename}
        onDeleteStrategy={handleDeleteStrategy}
      />

      <GridStrategyNameOverlay
        open={nameModal.open}
        mode={nameModal.mode}
        initialName={
          nameModal.mode === 'rename' ? nameModal.renameTarget?.name : undefined
        }
        initialSymbol={
          nameModal.mode === 'rename'
            ? nameModal.renameTarget?.symbol
            : undefined
        }
        initialNote={
          nameModal.mode === 'rename' ? nameModal.renameTarget?.note : undefined
        }
        loading={persistence.writeLoading}
        error={nameModal.error}
        onCancel={nameModal.close}
        onSubmit={handleNameSubmit}
      />

      <GridTradeEntryModal
        open={tradeEntry.tradeModalOpen}
        loading={tradeEntry.tradeSubmitting}
        defaults={tradeEntry.tradeDefaults}
        onCancel={tradeEntry.closeTradeModal}
        afterClose={tradeEntry.clearTradeDefaults}
        onSubmit={tradeEntry.submitTrade}
      />
    </div>
  );
}
