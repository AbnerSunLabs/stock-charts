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
  const target = event.shiftKey ? last : first;
  target.focus();
  // 真挪过去了才拦下这次按键的默认行为。挪不过去就不拦，让浏览器照常走 Tab：
  // 这个容器所在的地方已经拿不到焦点时（上面还盖着别的浮层），拦了却没挪，这一下按键就白按了
  if (document.activeElement === target) event.preventDefault();
}

const TABBABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/** 容器里真正能 Tab 到的元素。tabindex=-1 的遮罩按钮不算。 */
export function listTabbable(container: HTMLElement): HTMLElement[] {
  const nodes = container.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR);
  return Array.from(nodes).filter(isTabStop);
}

function isTabStop(element: HTMLElement): boolean {
  if (element.tabIndex < 0) return false;
  if (element.closest('[hidden]')) return false;
  return true;
}

/**
 * 走到 Tab 循环的边界时，下一个该聚焦的元素。
 * 还在中间则返回 null，交给浏览器默认顺序。焦点在容器外时拉回容器。
 */
export function edgeTabTarget(
  items: readonly HTMLElement[],
  active: Element | null,
  shiftKey: boolean
): HTMLElement | null {
  if (items.length === 0) return null;
  const index = active instanceof HTMLElement ? items.indexOf(active) : -1;
  if (index === -1) return shiftKey ? items[items.length - 1] : items[0];
  if (shiftKey && index === 0) return items[items.length - 1];
  if (!shiftKey && index === items.length - 1) return items[0];
  return null;
}

/** Tab 在容器边界处折返。焦点没能移进去时不拦默认行为，避免盖住本层时按键失效。 */
export function cycleTabFocus(container: HTMLElement, event: KeyboardEvent): void {
  const items = listTabbable(container);
  if (items.length === 0) {
    event.preventDefault();
    return;
  }
  const next = edgeTabTarget(items, document.activeElement, event.shiftKey);
  if (!next) return;
  next.focus();
  if (document.activeElement === next) event.preventDefault();
}

function isDialogVisible(dialog: HTMLElement): boolean {
  if (dialog.hidden || dialog.getAttribute('aria-hidden') === 'true') return false;
  let node: HTMLElement | null = dialog;
  while (node) {
    if (node.hidden) return false;
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    node = node.parentElement;
  }
  return true;
}

/**
 * 本层不该再吃键盘：内容被标成 inert（投研窄屏侧栏盖住页面），
 * 或页面上还有另一个正打开的对话框（登录窗挂在 body 上）。
 * 侧栏里的对话框在内容区内，不算「另一个」——侧栏靠 inert 接手。
 */
export function obscuredByAnotherDialog(container: HTMLElement): boolean {
  if (container.closest('[inert]')) return true;
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return Array.from(dialogs).some(
    dialog =>
      dialog !== container &&
      !container.contains(dialog) &&
      !dialog.contains(container) &&
      isDialogVisible(dialog)
  );
}

/** 打开时记下触发元素。焦点已经在浮层里（入场重跑效果）则沿用上一次记下的。 */
export function rememberDialogTrigger(
  container: HTMLElement,
  previous: HTMLElement | null
): HTMLElement | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return previous;
  if (container.contains(active)) return previous;
  if (active === document.body || active === document.documentElement) return previous;
  return active;
}

/** 关闭时只有焦点还在浮层里（或已经丢到 body）才交还触发元素，避免抢走用户刚点的别的控件。 */
export function shouldRestoreDialogFocus(
  container: HTMLElement,
  active: Element | null
): boolean {
  if (active == null || active === document.body || active === document.documentElement) {
    return true;
  }
  return active instanceof Node && container.contains(active);
}

/**
 * Esc 关闭；Tab 在面板内循环。入场尚未可见时先拦住 Tab，避免焦点漏到背景。
 * 上面还有别的层时什么都不做，把事件留给那一层。
 */
export function handleDialogKey(
  event: KeyboardEvent,
  container: HTMLElement,
  focusReady: boolean,
  onEscape: () => void
): void {
  if (event.key !== 'Escape' && event.key !== 'Tab') return;
  if (obscuredByAnotherDialog(container)) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    onEscape();
    return;
  }
  if (!focusReady) {
    event.preventDefault();
    return;
  }
  cycleTabFocus(container, event);
}
