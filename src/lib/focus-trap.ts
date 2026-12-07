/**
 * 焦点陷阱：Tab / Shift+Tab 在给定容器里的可聚焦元素之间循环，不落到被遮住的页面上。
 * 用于盖在内容上的抽屉、侧栏这类浮层。
 * 焦点已经不在容器里时（被别的代码移走了），下一次按键把它拉回容器：Tab 回到第一项，Shift+Tab 回到最后一项。
 */
export function trapTabKey(container: HTMLElement, event: KeyboardEvent): void {
  const focusables = container.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled])'
  );
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  // 焦点在容器里、还没走到这一头的边界：顺其自然
  if (container.contains(active) && active !== (event.shiftKey ? first : last)) return;
  event.preventDefault();
  (event.shiftKey ? last : first).focus();
}
