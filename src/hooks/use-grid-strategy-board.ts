'use client';

import { describeError } from '@/lib/describe-error';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseGridStrategyBoardParams<T extends { id: string }> {
  /** 当前用户 id；null（未登录/登出）时清空列表并重置确认态。
   *  按 id 而非 user 对象驱动：鉴权层每次返回新对象（同 id）不应触发重新加载 */
  userId: string | null;
  /** 策略仓储，只依赖 listAll */
  repository: { listAll: () => Promise<T[]> };
  /** 列表加载失败的提示出口。页面用原位错误条，不再弹会自动消失的 message。 */
  onListError?: (error: unknown) => void;
}

export interface UseGridStrategyBoardResult<T> {
  boardStrategies: T[];
  boardLoading: boolean;
  /** 最近一次列表拉取失败的错误文案（成功或登出后清空） */
  boardError: string | null;
  /** 是否成功加载过至少一次；失败不算——失败≠空列表，深链筛选只基于成功结果归一 */
  boardFetched: boolean;
  refreshBoardStrategies: () => Promise<void>;
}

/**
 * 组合看板/流水共用的策略列表加载。
 *
 * 状态语义：`boardFetched` 只在成功时置位；失败保留最后成功列表（旧数据仍有效，
 * 看板与深链归一不因网络抖动丢失），首次失败保持未确认。请求带代际守卫，
 * 乱序响应（旧请求晚到）不覆盖最新结果。
 */
export function useGridStrategyBoard<T extends { id: string }>({
  userId,
  repository,
  onListError,
}: UseGridStrategyBoardParams<T>): UseGridStrategyBoardResult<T> {
  const [boardStrategies, setBoardStrategies] = useState<T[]>([]);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [boardFetched, setBoardFetched] = useState(false);
  // 请求代际：仅当前最新一次请求可落地结果
  const requestGenerationRef = useRef(0);

  // 登出/换账号：作废在途请求，清空列表并回到未确认态。收在 hook 内部，
  // 不依赖调用方记得再调一次刷新——否则旧账号的策略列表会留到新会话，
  // 在途的旧响应也还能落地
  useEffect(() => {
    requestGenerationRef.current += 1;
    // 已经是清空状态就不换新引用，免得挂载时白白多渲染一轮
    setBoardStrategies(prev => (prev.length > 0 ? [] : prev));
    setBoardFetched(prev => (prev ? false : prev));
    setBoardLoading(prev => (prev ? false : prev));
    setBoardError(prev => (prev !== null ? null : prev));
  }, [userId]);

  const refreshBoardStrategies = useCallback(async () => {
    // 未登录无需加载：列表与确认态已由上面的 effect 清空
    if (!userId) return;
    const generation = ++requestGenerationRef.current;
    setBoardLoading(true);
    setBoardError(null);
    try {
      const list = await repository.listAll();
      if (generation !== requestGenerationRef.current) return;
      setBoardStrategies(list);
      setBoardFetched(true);
    } catch (error) {
      if (generation !== requestGenerationRef.current) return;
      setBoardError(describeError(error, '加载看板失败，请重试'));
      onListError?.(error);
      // 失败不清空最后成功列表：看板继续展示旧数据，归一判断不误伤有效筛选
    } finally {
      if (generation === requestGenerationRef.current) {
        setBoardLoading(false);
      }
    }
  }, [userId, repository, onListError]);

  return {
    boardStrategies,
    boardLoading,
    boardError,
    boardFetched,
    refreshBoardStrategies,
  };
}
