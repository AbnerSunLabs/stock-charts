'use client';

import { useEffect, useRef } from 'react';
import {
  handleDialogKey,
  rememberDialogTrigger,
  shouldRestoreDialogFocus,
} from '@/lib/focus-trap';

export interface UseFocusTrapOptions {
  /** 浮层挂在 DOM 上且应当接管键盘，含入场后尚未可见的那几帧。 */
  active: boolean;
  /** 面板能接受焦点后再把焦点移进去。visibility:hidden 时浏览器会忽略 focus()。 */
  focusReady: boolean;
  containerRef: { readonly current: HTMLElement | null };
  initialFocusRef?: { readonly current: HTMLElement | null };
  onEscape: () => void;
}

/**
 * 带遮罩的浮层：Tab 在内部循环，Esc 关闭，关闭后焦点回到打开它的元素。
 * 内容区被标成 inert，或上面还有别的对话框时，本层让出键盘。
 */
export function useFocusTrap({
  active,
  focusReady,
  containerRef,
  initialFocusRef,
  onEscape,
}: UseFocusTrapOptions): void {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;
  const triggerRef = useRef<HTMLElement | null>(null);
  const activeNowRef = useRef(active);
  activeNowRef.current = active;

  useEffect(() => {
    if (!active) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;
    triggerRef.current = rememberDialogTrigger(container, triggerRef.current);
    if (focusReady) initialFocusRef?.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      handleDialogKey(event, container, focusReady, () => onEscapeRef.current());
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      // focusReady 从 false 变成 true 会重跑本效果，浮层还开着，不能把焦点送回去
      if (activeNowRef.current) return;
      const trigger = triggerRef.current;
      if (!trigger?.isConnected) return;
      if (shouldRestoreDialogFocus(container, document.activeElement)) trigger.focus();
    };
  }, [active, focusReady, containerRef, initialFocusRef]);
}
