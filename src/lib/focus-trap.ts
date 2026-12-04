/**
 * 焦点陷阱：Tab / Shift+Tab 在给定容器里的可聚焦元素之间循环，不落到被遮住的页面上。
 * 用于盖在内容上的抽屉、侧栏这类浮层。
 */
export function trapTabKey(container: HTMLElement, event: KeyboardEvent): void {
  const focusables = container.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled])'
  );
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
