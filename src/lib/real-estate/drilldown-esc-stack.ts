/**
 * 同页多下钻面板共享的 Esc 退出调度栈：
 * 确保按一次 Esc 只关闭当前聚焦或最近交互的那一个下钻面板，避免同页多个下钻同时关闭。
 */

interface DrilldownEscEntry {
  getElement: () => HTMLElement | null;
  onEscape: () => void;
}

const escStack: DrilldownEscEntry[] = [];
let windowListenerAttached = false;

/** 判断当前活跃元素所在面板，否则回退到栈顶（最近打开或最近交互）的面板。 */
function resolveTargetEntry(): DrilldownEscEntry | null {
  if (escStack.length === 0) return null;
  const active =
    typeof document !== 'undefined' ? (document.activeElement as Node | null) : null;
  if (active) {
    for (let i = escStack.length - 1; i >= 0; i -= 1) {
      const el = escStack[i].getElement();
      if (el && el.contains(active)) {
        return escStack[i];
      }
    }
  }
  return escStack[escStack.length - 1];
}

function handleWindowKeyDown(e: KeyboardEvent): void {
  if (
    e.key !== 'Escape' ||
    e.repeat ||
    e.defaultPrevented ||
    document.querySelector('.ant-select-open')
  ) {
    return;
  }
  const target = resolveTargetEntry();
  if (!target) return;
  e.preventDefault();
  target.onEscape();
}

function ensureWindowListener(): void {
  if (windowListenerAttached || typeof window === 'undefined') return;
  window.addEventListener('keydown', handleWindowKeyDown);
  windowListenerAttached = true;
}

function detachWindowListenerIfEmpty(): void {
  if (!windowListenerAttached || escStack.length > 0 || typeof window === 'undefined') {
    return;
  }
  window.removeEventListener('keydown', handleWindowKeyDown);
  windowListenerAttached = false;
}

function promoteEntry(entry: DrilldownEscEntry): void {
  const idx = escStack.indexOf(entry);
  if (idx >= 0 && idx < escStack.length - 1) {
    escStack.splice(idx, 1);
    escStack.push(entry);
  }
}

/**
 * 注册一个下钻面板到共享 Esc 栈，返回注销函数。
 * 在面板内发生点击或聚焦时自动置顶，保证键盘 Esc 始终关闭当前交互面板。
 */
export function registerDrilldownEscHandler(
  getElement: () => HTMLElement | null,
  onEscape: () => void
): () => void {
  const entry: DrilldownEscEntry = { getElement, onEscape };
  escStack.push(entry);
  ensureWindowListener();

  const el = getElement();
  const handleActivate = () => promoteEntry(entry);
  el?.addEventListener('pointerdown', handleActivate, true);
  el?.addEventListener('focusin', handleActivate, true);

  return () => {
    el?.removeEventListener('pointerdown', handleActivate, true);
    el?.removeEventListener('focusin', handleActivate, true);
    const idx = escStack.indexOf(entry);
    if (idx >= 0) escStack.splice(idx, 1);
    detachWindowListenerIfEmpty();
  };
}
