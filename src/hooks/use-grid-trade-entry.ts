'use client';

import { useCallback, useMemo, useState } from 'react';
import { App } from 'antd';
import { describeError } from '@/lib/describe-error';
import {
  formatGridAmount,
  formatGridPrice,
} from '@/lib/grid/format-grid-amount';
import {
  computeOpenPositionQuote,
  computeStrategyTradeStats,
  defaultSellQty,
  getLevelExecuteState,
} from '@/lib/grid/grid-strategy-trade-stats';
import type { GridParams, GridRunResult } from '@/types/grid';
import type {
  GridStrategyTrade,
  GridStrategyTradeCreatePayload,
} from '@/types/grid-strategy-trade';

export interface GridTradeModalDefaults {
  side: 'buy' | 'sell';
  levelKey: string;
  price: number;
  qty: number;
  maxSellQty?: number;
  priceDecimals: number;
}

export interface GridTradeEntryFormValues {
  price: number;
  qty: number;
  tradeDate: string;
}

export interface UseGridTradeEntryOptions {
  currentStrategyId: string | null;
  result: GridRunResult | null;
  params: GridParams;
  priceDecimals: number;
  latestClose: number | null;
  allTrades: GridStrategyTrade[];
  createTrade: (
    payload: GridStrategyTradeCreatePayload
  ) => Promise<GridStrategyTrade>;
}

/**
 * 封装网格计算器内的持仓市值派生、档位执行状态查询与记账弹窗工作流。
 */
export function useGridTradeEntry({
  currentStrategyId,
  result,
  params,
  priceDecimals,
  latestClose,
  allTrades,
  createTrade,
}: UseGridTradeEntryOptions) {
  const { message } = App.useApp();
  const [tradeDefaults, setTradeDefaults] =
    useState<GridTradeModalDefaults | null>(null);
  /** 记账弹窗开合布尔，与 defaults 数据解耦：defaults 保留到 afterClose 再清，完整保留退场动画 */
  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [tradeSubmitting, setTradeSubmitting] = useState(false);

  const currentStrategyTrades = useMemo(() => {
    if (!currentStrategyId) return [];
    return allTrades.filter(t => t.strategyId === currentStrategyId);
  }, [currentStrategyId, allTrades]);

  const positionQuote = useMemo(() => {
    const levelKeys = result?.legs.map(leg => leg.id) ?? [];
    const stats = computeStrategyTradeStats(currentStrategyTrades, levelKeys);
    const quote = computeOpenPositionQuote(
      stats,
      latestClose,
      currentStrategyTrades,
      {
        buyCommissionRate: params.buyCommissionRate,
        sellCommissionRate: params.sellCommissionRate,
        minCommission: params.minCommission,
        stampDutyRate: params.stampDutyRate,
        transferFeeRate: params.transferFeeRate,
      }
    );
    if (quote.openShares <= 0 || quote.costPrice == null) {
      return { marketValue: '—', openShares: '—', costPrice: '—' };
    }
    return {
      marketValue:
        quote.marketValue == null ? '—' : formatGridAmount(quote.marketValue),
      openShares: quote.openShares.toLocaleString('zh-CN'),
      costPrice: formatGridPrice(quote.costPrice, params.priceUnit),
    };
  }, [
    currentStrategyTrades,
    latestClose,
    params.buyCommissionRate,
    params.minCommission,
    params.priceUnit,
    params.sellCommissionRate,
    params.stampDutyRate,
    params.transferFeeRate,
    result,
  ]);

  const getLevelQty = useCallback(
    (levelKey: string) => {
      const list = currentStrategyTrades.filter(t => t.levelKey === levelKey);
      const q = getLevelExecuteState(list);
      return {
        openQty: q.openQty,
        rounds: q.rounds,
        awaitingSell: q.awaitingSell,
      };
    },
    [currentStrategyTrades]
  );

  const openTrade = useCallback(
    (side: 'buy' | 'sell', levelKey: string) => {
      if (!currentStrategyId || !result) {
        message.warning('请先保存策略后再记账');
        return;
      }
      const leg = result.legs.find(l => l.id === levelKey);
      if (!leg) {
        message.error('档位不存在或已失效');
        return;
      }
      const q = getLevelQty(levelKey);
      if (side === 'sell' && q.openQty <= 0) {
        message.warning('该档无持仓可卖');
        return;
      }
      setTradeDefaults({
        side,
        levelKey,
        price: side === 'buy' ? leg.buyPrice : leg.sellPrice,
        qty:
          side === 'buy'
            ? leg.buyShares
            : defaultSellQty(q.openQty, leg.sellShares),
        maxSellQty: side === 'sell' ? q.openQty : undefined,
        priceDecimals,
      });
      setTradeModalOpen(true);
    },
    [currentStrategyId, getLevelQty, message, priceDecimals, result]
  );

  const submitTrade = useCallback(
    async (values: GridTradeEntryFormValues) => {
      if (!currentStrategyId || !tradeDefaults) return;
      setTradeSubmitting(true);
      try {
        await createTrade({
          strategyId: currentStrategyId,
          levelKey: tradeDefaults.levelKey,
          side: tradeDefaults.side,
          price: values.price,
          qty: values.qty,
          tradeDate: values.tradeDate,
        });
        message.success(
          tradeDefaults.side === 'buy'
            ? '已记录买入（卖出后可再买）'
            : '已记录卖出（可再开一轮）'
        );
        setTradeModalOpen(false);
      } catch (error) {
        message.error(describeError(error, '记账失败，请重试'));
      } finally {
        setTradeSubmitting(false);
      }
    },
    [createTrade, currentStrategyId, message, tradeDefaults]
  );

  // 稳定对象引用，避免每次父组件重渲染击穿 GridResultTable 的 columns useMemo
  const tradeActions = useMemo(
    () => ({
      strategyId: currentStrategyId,
      getLevelQty,
      onTrade: openTrade,
    }),
    [currentStrategyId, getLevelQty, openTrade]
  );

  return {
    positionQuote,
    tradeActions,
    tradeModalOpen,
    tradeSubmitting,
    tradeDefaults,
    closeTradeModal: useCallback(() => setTradeModalOpen(false), []),
    clearTradeDefaults: useCallback(() => setTradeDefaults(null), []),
    submitTrade,
  };
}
