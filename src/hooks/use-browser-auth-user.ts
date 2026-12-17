'use client';

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { User } from '@supabase/supabase-js';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

type InvalidationListener = () => void;

const invalidationListeners = new Set<InvalidationListener>();

/**
 * 广播浏览器端登录会话已失效（例如业务仓储请求捕获到「登录状态已失效」），
 * 让顶栏等独立挂载的会话展示组件与业务弹窗同步清空旧账号显示。
 */
export function notifyAuthSessionInvalidated(): void {
  invalidationListeners.forEach(listener => {
    listener();
  });
}

export interface UseBrowserAuthUserReturn {
  /** 当前已通过核验的登录用户；未登录或核验前为 null */
  user: User | null;
  /** 主动清空本地展示的用户态（如用户点击退出登录后立即收敛 UI） */
  clearUser: () => void;
}

function subscribeSupabaseAuth(
  epochRef: MutableRefObject<number>,
  initialEpoch: number,
  isCancelled: () => boolean,
  setUser: (user: User | null) => void
): (() => void) | null {
  try {
    const client = createBrowserSupabaseClient();
    let unsubscribe: (() => void) | null = null;
    if (typeof client.auth.onAuthStateChange === 'function') {
      const { data } = client.auth.onAuthStateChange((event, session) => {
        if (isCancelled()) return;
        if (event === 'SIGNED_OUT') {
          epochRef.current += 1;
          setUser(null);
        } else if (
          event === 'SIGNED_IN' ||
          event === 'USER_UPDATED' ||
          event === 'TOKEN_REFRESHED'
        ) {
          epochRef.current += 1;
          setUser(session?.user ?? null);
        }
      });
      unsubscribe = () => data.subscription.unsubscribe();
    }
    void client.auth
      .getUser()
      .then(({ data, error }) => {
        if (isCancelled() || epochRef.current !== initialEpoch) return;
        setUser(!error && data.user ? data.user : null);
      })
      .catch(() => {
        if (isCancelled() || epochRef.current !== initialEpoch) return;
        setUser(null);
      });
    return unsubscribe;
  } catch {
    // 环境变量缺失或测试环境未注入 Supabase 客户端时保持未登录态
    return null;
  }
}

/**
 * 订阅浏览器端 Supabase 登录用户状态，供投研工具壳顶栏统一展示登录信息。
 * 首次挂载以服务端 `getUser()` 核验为准，忽略本地缓存触发的 `INITIAL_SESSION`，
 * 并通过代际计数器防止晚到的初始请求覆盖期间发生的登出或换号事件。
 */
export function useBrowserAuthUser(): UseBrowserAuthUserReturn {
  const [user, setUser] = useState<User | null>(null);
  const epochRef = useRef(0);

  const clearUser = useCallback(() => {
    epochRef.current += 1;
    setUser(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const initialEpoch = ++epochRef.current;
    const handleInvalidated: InvalidationListener = () => {
      if (cancelled) return;
      epochRef.current += 1;
      setUser(null);
    };
    invalidationListeners.add(handleInvalidated);
    const unsubscribe = subscribeSupabaseAuth(
      epochRef,
      initialEpoch,
      () => cancelled,
      setUser
    );
    return () => {
      cancelled = true;
      invalidationListeners.delete(handleInvalidated);
      unsubscribe?.();
    };
  }, []);

  return { user, clearUser };
}
