/** 平滑滚动没有取消接口。这段时间内用户滚轮或输入仍要能掐断，超时后不再监听。 */
export const PROGRAMMATIC_SCROLL_SETTLE_MS = 600;

const SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
]);

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

const TAKEOVER_EVENTS = ['wheel', 'touchmove', 'keydown', 'focusin'] as const;

export interface ProgrammaticScrollRequest {
  /** 等布局提交后再滚。生成结果刚 setState 时目标可能还没就位。 */
  delayMs?: number;
  block?: ScrollLogicalPosition;
  resolveTarget: () => HTMLElement | null;
  /** 到点再确认。宽屏图表已在视野内时返回 false。 */
  shouldScroll?: () => boolean;
}

export interface ProgrammaticScrollHost<T = unknown> {
  setTimeout: (handler: () => void, timeout: number) => T;
  clearTimeout: (id: T) => void;
  reducedMotion: () => boolean;
  stopScroll: (target: HTMLElement) => void;
}

/** 输入框、文本域、下拉和可编辑区域。焦点进了这些地方，就不要再替用户滚页面。 */
export function isEditableField(node: EventTarget | null): node is HTMLElement {
  if (!(node instanceof HTMLElement)) return false;
  if (node.isContentEditable) return true;
  return EDITABLE_TAGS.has(node.tagName);
}

/**
 * 用户开始自己控制视口：滚轮、触摸拖动、滚动按键、在字段里打字，或焦点进入字段。
 * 不把 Ctrl/⌘ 快捷键算进去，那些不是在改当前表单。
 */
export function userTookOverViewport(event: Event): boolean {
  if (event.type === 'wheel' || event.type === 'touchmove') return true;
  if (event.type === 'focusin') return isEditableField(event.target);
  if (!(event instanceof KeyboardEvent)) return false;
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  if (SCROLL_KEYS.has(event.key)) return true;
  if (!isEditableField(event.target)) return false;
  if (event.isComposing) return true;
  return event.key.length === 1 || event.key === 'Backspace' || event.key === 'Delete';
}

/** 只滚到刚好看见。减少动态效果时不做平滑滚动。 */
export function scrollIntoViewOptions(
  reducedMotion: boolean,
  block: ScrollLogicalPosition = 'nearest'
): ScrollIntoViewOptions {
  return {
    behavior: reducedMotion ? 'auto' : 'smooth',
    block,
    inline: 'nearest',
  };
}

/** 把滚动位置钉住，进行中的平滑滚动会因此停住。 */
export function stopProgrammaticScroll(target: HTMLElement): void {
  const seen = new Set<Element>();
  let node: Element | null = target.parentElement;
  const root = document.scrollingElement;
  while (node) {
    pinScroll(node);
    seen.add(node);
    node = node.parentElement;
  }
  if (root && !seen.has(root)) pinScroll(root);
}

function pinScroll(node: Element): void {
  if (typeof node.scrollTo !== 'function') return;
  node.scrollTo({
    top: node.scrollTop,
    left: node.scrollLeft,
    behavior: 'auto',
  });
}

function connectedTarget(request: ProgrammaticScrollRequest): HTMLElement | null {
  const target = request.resolveTarget();
  return target?.isConnected ? target : null;
}

function listenForTakeover(onIntent: (event: Event) => void): () => void {
  const options: AddEventListenerOptions = { capture: true };
  for (const type of TAKEOVER_EVENTS) {
    window.addEventListener(type, onIntent, options);
  }
  return () => {
    for (const type of TAKEOVER_EVENTS) {
      window.removeEventListener(type, onIntent, options);
    }
  };
}

function armTimer<T>(
  host: ProgrammaticScrollHost<T>,
  ms: number,
  handler: () => void
): () => void {
  const id = host.setTimeout(handler, ms);
  let cleared = false;
  return () => {
    if (cleared) return;
    cleared = true;
    host.clearTimeout(id);
  };
}

/**
 * 安排一次可被用户打断的滚动。返回的函数立即放弃：还没滚就不滚，已经在平滑滚动就钉住。
 */
export function startProgrammaticScroll<T>(
  request: ProgrammaticScrollRequest,
  host: ProgrammaticScrollHost<T>
): () => void {
  let dropped = false;
  let started = false;
  let settled = false;
  let clearDelay = (): void => undefined;
  let clearSettle = (): void => undefined;
  const unlisten = listenForTakeover(event => {
    if (settled || !userTookOverViewport(event)) return;
    dropped = true;
    if (started) {
      const target = connectedTarget(request);
      if (target) host.stopScroll(target);
    }
    finish();
  });

  function finish(): void {
    if (settled) return;
    settled = true;
    unlisten();
    clearDelay();
    clearSettle();
  }

  clearDelay = armTimer(host, request.delayMs ?? 0, () => {
    if (dropped || settled) return;
    if (request.shouldScroll && !request.shouldScroll()) {
      finish();
      return;
    }
    const target = connectedTarget(request);
    if (!target) {
      finish();
      return;
    }
    target.scrollIntoView(scrollIntoViewOptions(host.reducedMotion(), request.block));
    started = true;
    if (host.reducedMotion()) {
      finish();
      return;
    }
    clearSettle = armTimer(host, PROGRAMMATIC_SCROLL_SETTLE_MS, finish);
  });

  return finish;
}
