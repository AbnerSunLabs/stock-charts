'use client';

import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { describeError } from '@/lib/describe-error';
import { GridStrategyTradeRepository } from '@/lib/supabase/grid-strategy-trade-repository';
import type {
  GridStrategyTrade,
  GridStrategyTradeCreatePayload,
  GridStrategyTradeUpdatePayload,
} from '@/types/grid-strategy-trade';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useKeyedInFlight } from '@/hooks/use-keyed-in-flight';

export interface UseGridStrategyTradesOptions {
  enabled: boolean;
  /** 当前用户 id：登出/换账号时作废在途请求并清空现役状态 */
  userId?: string | null;
  repository?: GridStrategyTradeRepository;
}

/**
 * 登录后加载/刷新网格成交流水。
 */
export function useGridStrategyTrades(options: UseGridStrategyTradesOptions) {
  const repo = useMemo(() => {
    if (options.repository) return options.repository;
    if (!options.enabled) return null;
    return new GridStrategyTradeRepository(createBrowserSupabaseClient());
  }, [options.enabled, options.repository]);

  // 删除请求按 ID 在途去重。放在这一层而不是流水组件里：页签切走再切回组件会重建，请求还在路上
  const runInFlight = useKeyedInFlight();

  const [trades, setTrades] = useState<GridStrategyTrade[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 成功过一次才算。首次失败保持 false，空数组不能冒充「还没有流水」。 */
  const [fetched, setFetched] = useState(false);
  // 请求代际：每次刷新递增，旧的刷新响应不覆盖新结果；登出/换账号后旧响应也不写回
  const epochRef = useRef(0);
  // 用户代际：只在登出/换账号时递增。记账、删除的结果只认它——
  // 等待期间如果刚好有一次刷新，不应让写操作的结果被当成过期而丢弃
  const userEpochRef = useRef(0);

  // 用户身份变化（登出→null / 换账号）：作废在途并把现役状态清干净，
  // 旧 callback（refresh/create/delete）settle 后按代际丢弃
  const userId = options.userId ?? null;

  /** 清空现役流水状态；已经是清空状态就不换新引用，免得白白多渲染一轮 */
  const clearTrades = useCallback(() => {
    setTrades(prev => (prev.length > 0 ? [] : prev));
    setError(prev => (prev === null ? prev : null));
    setLoading(prev => (prev ? false : prev));
    setFetched(prev => (prev ? false : prev));
  }, []);

  useEffect(() => {
    epochRef.current += 1;
    userEpochRef.current += 1;
    clearTrades();
  }, [userId, clearTrades]);

  const refresh = useCallback(async () => {
    if (!options.enabled) {
      epochRef.current += 1;
      clearTrades();
      return;
    }
    const epoch = ++epochRef.current;
    setLoading(true);
    try {
      if (!repo) {
        setTrades([]);
        return;
      }
      const list = await repo.list();
      if (epoch !== epochRef.current) return;
      setTrades(list);
      setFetched(true);
      // 成功才清错误：重试期间保留失败提示，用户不失去"正在重试"的语境
      setError(null);
    } catch (e) {
      if (epoch !== epochRef.current) return;
      // 刷新失败保留上次数据：把"读失败"误当"无流水"会让人误判持仓与收益
      setError(describeError(e, '加载流水失败'));
    } finally {
      if (epoch === epochRef.current) setLoading(false);
    }
  }, [options.enabled, repo, clearTrades]);

  // 登录后自动加载；userId 入依赖：换账号（enabled 不变）时清空后立刻拉新账号的流水
  useEffect(() => {
    void refresh();
  }, [refresh, userId]);

  const createTrade = useCallback(
    async (payload: GridStrategyTradeCreatePayload) => {
      if (!repo) {
        throw new Error('未登录，无法记账');
      }
      const userEpoch = userEpochRef.current;
      const created = await repo.create(payload);
      // 等待期间登出/换账号：结果不写回已清空的现役状态
      if (userEpoch !== userEpochRef.current) return created;
      setTrades(prev => [created, ...prev]);
      return created;
    },
    [repo]
  );

  const updateTrade = useCallback(
    async (id: string, payload: GridStrategyTradeUpdatePayload) => {
      if (!repo) {
        throw new Error('未登录，无法修改流水');
      }
      const userEpoch = userEpochRef.current;
      const updated = await repo.update(id, payload);
      if (userEpoch !== userEpochRef.current) return updated;
      setTrades(prev => prev.map(t => (t.id === id ? updated : t)));
      return updated;
    },
    [repo]
  );

  const deleteTrade = useCallback(
    async (id: string) => {
      if (!repo) {
        throw new Error('未登录，无法删除流水');
      }
      return runInFlight(id, async () => {
        const userEpoch = userEpochRef.current;
        await repo.delete(id);
        if (userEpoch !== userEpochRef.current) return;
        setTrades(prev => prev.filter(t => t.id !== id));
      });
    },
    [repo, runInFlight]
  );

  return {
    trades,
    loading,
    error,
    fetched,
    refresh,
    createTrade,
    updateTrade,
    deleteTrade,
  };
}
