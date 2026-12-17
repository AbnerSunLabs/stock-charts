'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { notifyAuthSessionInvalidated } from '@/hooks/use-browser-auth-user';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { describeError } from '@/lib/describe-error';
import { GridStrategyRepository } from '@/lib/supabase/grid-strategy-repository';
import type {
  GridStrategyMetadata,
  GridStrategySavePayload,
  SavedGridStrategyV1,
} from '@/types/grid-strategy-storage';
import {
  clearAllGridStrategyPendingIntents,
  clearPendingGridStrategyLibrary,
  clearPendingGridStrategySave,
  readPendingGridStrategyLibrary,
  readPendingGridStrategySave,
  writePendingGridStrategyLibrary,
  writePendingGridStrategySave,
} from '@/lib/grid/grid-strategy-pending-save';

export interface UseGridStrategyPersistenceOptions {
  onOpenStrategy: (strategy: SavedGridStrategyV1) => void;
  onRestorePendingSave: (payload: GridStrategySavePayload) => void;
  onDeleteCurrentStrategy: () => void;
  /** 登出或跨标签页切换账号清理页面态（参数表示清理前是否正打开着云端策略） */
  onSignedOut?: (wasCloudStrategyOpen: boolean) => void;
  /** 测试可注入；默认用浏览器 Supabase 客户端 */
  repository?: GridStrategyRepository;
}

export interface UseGridStrategyPersistenceReturn {
  user: User | null;
  authLoading: boolean;
  loginOpen: boolean;
  setLoginOpen: (open: boolean) => void;
  /** 保存入口登录文案 vs 策略库入口 */
  loginPurpose: 'save' | 'library';
  libraryOpen: boolean;
  strategies: GridStrategyMetadata[];
  listLoading: boolean;
  listError: string | null;
  currentStrategy: GridStrategyMetadata | null;
  openLibrary: () => Promise<void>;
  closeLibrary: () => void;
  /** resolve 值表示是否真正打开成功（防重入跳过 / 登录失效 / 被取消时为 false） */
  openStrategy: (id: string) => Promise<boolean>;
  /** 作废在途打开：用户新建草稿/登出时调用，过期的成功/失败结果不再写入状态 */
  cancelInFlightOpen: () => void;
  createStrategy: (name: string, payload: GridStrategySavePayload) => Promise<void>;
  updateCurrentStrategy: (payload: GridStrategySavePayload) => Promise<void>;
  renameStrategy: (id: string, name: string, symbol: string, note: string) => Promise<void>;
  deleteStrategy: (id: string) => Promise<void>;
  requireLoginForSave: (payload: GridStrategySavePayload) => boolean;
  handleSignedOut: () => void;
  clearCurrentStrategy: () => void;
  actionId: string | null;
  writeLoading: boolean;
  /** 仅针对当前策略的新建/更新保存态（与抽屉内改名/删除解耦） */
  saveLoading: boolean;
}

function toMeta(strategy: SavedGridStrategyV1): GridStrategyMetadata {
  return {
    id: strategy.id,
    name: strategy.name,
    symbol: strategy.symbol,
    note: strategy.note,
    schemaVersion: strategy.schemaVersion,
    createdAt: strategy.createdAt,
    updatedAt: strategy.updatedAt,
  };
}

function sortByUpdatedAtDesc(items: GridStrategyMetadata[]): GridStrategyMetadata[] {
  return [...items].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

function getSessionStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage;
}

/**
 * 网格策略登录、列表与 CRUD 编排（不含页面结果 state）。
 */
export function useGridStrategyPersistence(
  options: UseGridStrategyPersistenceOptions
): UseGridStrategyPersistenceReturn {
  const {
    onOpenStrategy,
    onRestorePendingSave,
    onDeleteCurrentStrategy,
    onSignedOut,
    repository,
  } = options;
  const repo = useMemo(
    () => repository ?? new GridStrategyRepository(createBrowserSupabaseClient()),
    [repository]
  );

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginPurpose, setLoginPurpose] = useState<'save' | 'library'>('save');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [strategies, setStrategies] = useState<GridStrategyMetadata[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [currentStrategy, setCurrentStrategy] = useState<GridStrategyMetadata | null>(
    null
  );
  const [actionId, setActionId] = useState<string | null>(null);
  const [writeLoading, setWriteLoading] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const openingRef = useRef(false);
  // 在途打开的策略 id：取消时据此只清属于它的加载态
  const openingIdRef = useRef<string | null>(null);
  // 打开会话代际：cancelInFlightOpen 递增使所有更早的在途打开过期
  const openSessionRef = useRef(0);
  // 登出代际：登出时递增。在途的保存、更新、改名完成后据此丢弃结果，
  // 不把旧账号的策略写回已清空的页面
  const userSessionRef = useRef(0);
  const authEpochRef = useRef(0);
  const restoredRef = useRef(false);
  const userRef = useRef<User | null>(null);
  userRef.current = user;
  const currentStrategyRef = useRef<GridStrategyMetadata | null>(null);
  currentStrategyRef.current = currentStrategy;
  const onSignedOutRef = useRef(onSignedOut);
  onSignedOutRef.current = onSignedOut;

  const handleAuthError = useCallback((error: unknown): boolean => {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('登录状态已失效')) {
      authEpochRef.current += 1;
      userRef.current = null;
      setUser(null);
      setLoginOpen(true);
      notifyAuthSessionInvalidated();
      return true;
    }
    return false;
  }, []);

  const refreshList = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      const rows = await repo.list();
      setStrategies(rows);
    } catch (error) {
      if (!handleAuthError(error)) {
        setListError(describeError(error, '加载策略列表失败'));
      }
    } finally {
      setListLoading(false);
    }
  }, [handleAuthError, repo]);

  // 恢复待保存草稿的回调走 ref 取最新值：鉴权 effect 的依赖里不含页面传入的函数。
  // 否则页面写内联函数时 effect 每次渲染都重跑，每次写入新的用户对象又触发重渲染，
  // 形成「鉴权 + 策略列表」请求风暴
  const onRestorePendingSaveRef = useRef(onRestorePendingSave);
  useEffect(() => {
    onRestorePendingSaveRef.current = onRestorePendingSave;
  }, [onRestorePendingSave]);

  useEffect(() => {
    let cancelled = false;
    const initialAuthEpoch = ++authEpochRef.current;
    (async () => {
      try {
        const client = createBrowserSupabaseClient();
        const { data, error } = await client.auth.getUser();
        if (cancelled || authEpochRef.current !== initialAuthEpoch) return;
        const nextUser = !error && data.user ? data.user : null;
        userRef.current = nextUser;
        setUser(nextUser);

        const storage = getSessionStorage();
        if (!storage || restoredRef.current) return;
        restoredRef.current = true;

        if (nextUser) {
          const pendingSave = readPendingGridStrategySave(storage);
          if (pendingSave) {
            onRestorePendingSaveRef.current(pendingSave);
            clearAllGridStrategyPendingIntents(storage);
            return;
          }
          if (readPendingGridStrategyLibrary(storage)) {
            setLibraryOpen(true);
            setListLoading(true);
            setListError(null);
            try {
              const rows = await repo.list();
              if (!cancelled) {
                setStrategies(rows);
                clearPendingGridStrategyLibrary(storage);
              }
            } catch (listError) {
              if (!cancelled) {
                if (!handleAuthError(listError)) {
                  setListError(describeError(listError, '加载策略列表失败'));
                }
              }
            } finally {
              if (!cancelled) setListLoading(false);
            }
          }
        }
      } catch {
        // getUser 内部 fetch 失败时会抛（如 response 为 undefined），按未登录处理
        if (!cancelled && authEpochRef.current === initialAuthEpoch) {
          userRef.current = null;
          setUser(null);
        }
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [handleAuthError, repo]);

  const openLibrary = useCallback(async () => {
    const storage = getSessionStorage();
    if (!user) {
      if (storage) writePendingGridStrategyLibrary(storage);
      setLoginPurpose('library');
      setLoginOpen(true);
      return;
    }
    setLibraryOpen(true);
    await refreshList();
  }, [refreshList, user]);

  const closeLibrary = useCallback(() => {
    setLibraryOpen(false);
    const storage = getSessionStorage();
    if (storage) clearPendingGridStrategyLibrary(storage);
  }, []);

  const openStrategy = useCallback(
    async (id: string): Promise<boolean> => {
      if (openingRef.current) return false;
      openingRef.current = true;
      openingIdRef.current = id;
      // 打开会话代际：取消（用户新建/登出）后，本次打开的任何状态写入与
      // 错误上抛都被作废，防止过期的成功/失败结果覆盖用户的新上下文
      const session = ++openSessionRef.current;
      setActionId(id);
      try {
        const strategy = await repo.get(id);
        if (session !== openSessionRef.current) return false;
        const meta = toMeta(strategy);
        currentStrategyRef.current = meta;
        setCurrentStrategy(meta);
        onOpenStrategy(strategy);
        setLibraryOpen(false);
        return true;
      } catch (error) {
        if (session !== openSessionRef.current) return false;
        if (handleAuthError(error)) {
          return false;
        }
        throw error;
      } finally {
        if (session === openSessionRef.current) {
          openingRef.current = false;
          // 只清属于这次打开的加载态：期间并发发起的改名/删除仍在进行，加载态归它们
          setActionId(current => (current === id ? null : current));
        }
      }
    },
    [handleAuthError, onOpenStrategy, repo]
  );

  /** 作废在途打开（用户新建草稿、登出时调用）：绑定到具体打开会话（代际），旧请求
   *  settle 后不写入任何状态、不触发错误上抛；同时释放防重入锁并复位加载态，
   *  使后续手动打开立即可用。无在途打开时调用无副作用 */
  const cancelInFlightOpen = useCallback(() => {
    // 没有在途打开就什么都不动：actionId 由打开、改名、删除共用，
    // 无条件清空会误清别的操作正在显示的加载态
    if (!openingRef.current) return;
    openSessionRef.current += 1;
    openingRef.current = false;
    // actionId 由打开、改名、删除共用：只清属于这次在途打开的那一个
    const openingId = openingIdRef.current;
    setActionId(current => (current === openingId ? null : current));
  }, []);

  const createStrategy = useCallback(
    async (name: string, payload: GridStrategySavePayload) => {
      setWriteLoading(true);
      setSaveLoading(true);
      const userSession = userSessionRef.current;
      try {
        const created = await repo.create(name, payload);
        // 等待期间已登出：结果不写回已清空的页面
        if (userSession !== userSessionRef.current) return;
        const meta = toMeta(created);
        currentStrategyRef.current = meta;
        setCurrentStrategy(meta);
        setStrategies(prev =>
          sortByUpdatedAtDesc([meta, ...prev.filter(s => s.id !== meta.id)])
        );
        const storage = getSessionStorage();
        if (storage) clearPendingGridStrategySave(storage);
      } catch (error) {
        if (handleAuthError(error)) {
          const storage = getSessionStorage();
          if (storage) writePendingGridStrategySave(payload, storage);
        }
        throw error;
      } finally {
        setWriteLoading(false);
        setSaveLoading(false);
      }
    },
    [handleAuthError, repo]
  );

  const updateCurrentStrategy = useCallback(
    async (payload: GridStrategySavePayload) => {
      if (!currentStrategy) {
        throw new Error('策略不存在或无权访问');
      }
      setWriteLoading(true);
      setSaveLoading(true);
      const userSession = userSessionRef.current;
      try {
        const updated = await repo.update(currentStrategy.id, payload);
        // 等待期间已登出：结果不写回已清空的页面
        if (userSession !== userSessionRef.current) return;
        const meta = toMeta(updated);
        currentStrategyRef.current = meta;
        setCurrentStrategy(meta);
        setStrategies(prev =>
          sortByUpdatedAtDesc([meta, ...prev.filter(s => s.id !== meta.id)])
        );
      } catch (error) {
        if (handleAuthError(error)) {
          const storage = getSessionStorage();
          if (storage) writePendingGridStrategySave(payload, storage);
        }
        throw error;
      } finally {
        setWriteLoading(false);
        setSaveLoading(false);
      }
    },
    [currentStrategy, handleAuthError, repo]
  );

  const renameStrategy = useCallback(
    async (id: string, name: string, symbol: string, note: string) => {
      setActionId(id);
      setWriteLoading(true);
      const userSession = userSessionRef.current;
      try {
        const meta = await repo.rename(id, name, symbol, note);
        // 等待期间已登出：结果不写回已清空的列表
        if (userSession !== userSessionRef.current) return;
        setStrategies(prev =>
          sortByUpdatedAtDesc([meta, ...prev.filter(s => s.id !== meta.id)])
        );
        setCurrentStrategy(prev => (prev?.id === id ? meta : prev));
      } catch (error) {
        handleAuthError(error);
        throw error;
      } finally {
        setWriteLoading(false);
        setActionId(null);
      }
    },
    [handleAuthError, repo]
  );

  const deleteStrategy = useCallback(
    async (id: string) => {
      setActionId(id);
      setWriteLoading(true);
      try {
        await repo.delete(id);
        setStrategies(prev => prev.filter(s => s.id !== id));
        if (currentStrategy?.id === id) {
          currentStrategyRef.current = null;
          setCurrentStrategy(null);
          onDeleteCurrentStrategy();
        }
      } catch (error) {
        handleAuthError(error);
        throw error;
      } finally {
        setWriteLoading(false);
        setActionId(null);
      }
    },
    [currentStrategy?.id, handleAuthError, onDeleteCurrentStrategy, repo]
  );

  const requireLoginForSave = useCallback(
    (payload: GridStrategySavePayload): boolean => {
      if (user) return false;
      const storage = getSessionStorage();
      if (storage) writePendingGridStrategySave(payload, storage);
      setLoginPurpose('save');
      setLoginOpen(true);
      return true;
    },
    [user]
  );

  const clearCurrentStrategy = useCallback(() => {
    currentStrategyRef.current = null;
    setCurrentStrategy(null);
  }, []);

  const handleSignedOut = useCallback(() => {
    const wasCloud = currentStrategyRef.current !== null;
    // 登出作废在途的打开、保存、更新、改名：旧请求 settle 后不得再写入任何状态
    authEpochRef.current += 1;
    userSessionRef.current += 1;
    cancelInFlightOpen();
    currentStrategyRef.current = null;
    userRef.current = null;
    setUser(null);
    setAuthLoading(false);
    setCurrentStrategy(null);
    setStrategies([]);
    setListError(null);
    setLibraryOpen(false);
    setLoginOpen(false);
    const storage = getSessionStorage();
    if (storage) clearAllGridStrategyPendingIntents(storage);
    onSignedOutRef.current?.(wasCloud);
  }, [cancelInFlightOpen]);

  // 响应顶栏 UserMenu 退出登录以及跨标签页登出/切换账号
  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    try {
      const client = createBrowserSupabaseClient();
      if (typeof client.auth.onAuthStateChange === 'function') {
        const { data } = client.auth.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT') {
            handleSignedOut();
            return;
          }
          if (
            event === 'SIGNED_IN' ||
            event === 'USER_UPDATED' ||
            event === 'TOKEN_REFRESHED'
          ) {
            const nextUser = session?.user ?? null;
            if (!nextUser) {
              handleSignedOut();
              return;
            }
            if (userRef.current && userRef.current.id !== nextUser.id) {
              handleSignedOut();
            }
            // 同账号登录/刷新不递增 authEpochRef，保证首屏在途 getUser 仍能完成待保存草稿与策略库恢复
            userRef.current = nextUser;
            setUser(nextUser);
            setAuthLoading(false);
            if (event === 'SIGNED_IN') setLoginOpen(false);
          }
        });
        unsubscribe = () => data.subscription.unsubscribe();
      }
    } catch {
      // 环境变量缺失或测试环境未注入 Supabase 客户端时跳过监听
    }
    return () => {
      unsubscribe?.();
    };
  }, [handleSignedOut]);

  return {
    user,
    authLoading,
    loginOpen,
    setLoginOpen,
    loginPurpose,
    libraryOpen,
    strategies,
    listLoading,
    listError,
    currentStrategy,
    openLibrary,
    closeLibrary,
    openStrategy,
    cancelInFlightOpen,
    createStrategy,
    updateCurrentStrategy,
    renameStrategy,
    deleteStrategy,
    requireLoginForSave,
    handleSignedOut,
    clearCurrentStrategy,
    actionId,
    writeLoading,
    saveLoading,
  };
}
