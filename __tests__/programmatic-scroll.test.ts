/**
 * @jest-environment jsdom
 */
import { act, createElement, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useProgrammaticScroll } from '@/hooks/use-programmatic-scroll';
import {
  startProgrammaticScroll,
  userTookOverViewport,
  type ProgrammaticScrollHost,
} from '@/lib/programmatic-scroll';

interface Scheduled {
  id: number;
  at: number;
  fn: () => void;
}

/** 测试自己的时钟，不替换全局 setTimeout，避免假定时器漏到别的测试文件。 */
function makeHost(reducedMotion: boolean): {
  host: ProgrammaticScrollHost<number>;
  stopScroll: jest.Mock;
  advance: (ms: number) => void;
} {
  let now = 0;
  let nextId = 1;
  const queue: Scheduled[] = [];
  const stopScroll = jest.fn();
  const host: ProgrammaticScrollHost<number> = {
    setTimeout: (handler, timeout) => {
      const id = nextId;
      nextId += 1;
      queue.push({ id, at: now + timeout, fn: handler });
      return id;
    },
    clearTimeout: id => {
      const index = queue.findIndex(item => item.id === id);
      if (index >= 0) queue.splice(index, 1);
    },
    reducedMotion: () => reducedMotion,
    stopScroll,
  };
  const advance = (ms: number): void => {
    now += ms;
    let pending = queue.filter(item => item.at <= now);
    while (pending.length > 0) {
      pending.sort((a, b) => a.at - b.at || a.id - b.id);
      const item = pending[0];
      const index = queue.indexOf(item);
      if (index >= 0) queue.splice(index, 1);
      item.fn();
      pending = queue.filter(entry => entry.at <= now);
    }
  };
  return { host, stopScroll, advance };
}

function mountTarget(): HTMLElement {
  const target = document.createElement('div');
  target.scrollIntoView = jest.fn();
  document.body.appendChild(target);
  return target;
}

describe('userTookOverViewport', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('滚轮、触摸、滚动键、字段输入和焦点进入字段算用户接手', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    expect(userTookOverViewport(new Event('wheel'))).toBe(true);
    expect(userTookOverViewport(new Event('touchmove'))).toBe(true);
    expect(userTookOverViewport(new KeyboardEvent('keydown', { key: 'ArrowDown' }))).toBe(true);
    expect(userTookOverViewport(new KeyboardEvent('keydown', { key: 'a' }))).toBe(false);
    const typed = new KeyboardEvent('keydown', { key: 'a', bubbles: true });
    input.dispatchEvent(typed);
    expect(userTookOverViewport(typed)).toBe(true);
    const entered = new FocusEvent('focusin', { bubbles: true });
    input.dispatchEvent(entered);
    expect(userTookOverViewport(entered)).toBe(true);
  });

  it('修饰键快捷键和单独的 Shift 不算接手', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    const shortcut = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true });
    input.dispatchEvent(shortcut);
    expect(userTookOverViewport(shortcut)).toBe(false);
    expect(userTookOverViewport(new KeyboardEvent('keydown', { key: 'Shift' }))).toBe(false);
  });
});

describe('startProgrammaticScroll', () => {
  const cancels: Array<() => void> = [];

  afterEach(() => {
    for (const cancel of cancels) cancel();
    cancels.length = 0;
    document.body.replaceChildren();
  });

  function start(
    request: Parameters<typeof startProgrammaticScroll>[0],
    clock: ReturnType<typeof makeHost>
  ): void {
    cancels.push(startProgrammaticScroll(request, clock.host));
  }

  it('延时结束后用 nearest 滚到目标；减少动态效果时不做平滑滚动', () => {
    const target = mountTarget();
    const smooth = makeHost(false);
    start({ delayMs: 180, resolveTarget: () => target }, smooth);
    smooth.advance(179);
    expect(target.scrollIntoView).not.toHaveBeenCalled();
    smooth.advance(1);
    expect(target.scrollIntoView).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });

    const reducedTarget = mountTarget();
    const reduced = makeHost(true);
    start({ delayMs: 10, resolveTarget: () => reducedTarget }, reduced);
    reduced.advance(10);
    expect(reducedTarget.scrollIntoView).toHaveBeenCalledWith({
      behavior: 'auto',
      block: 'nearest',
      inline: 'nearest',
    });
  });

  it('延时期间滚轮、打字或焦点进入字段则放弃，不再滚动', () => {
    const wheelTarget = mountTarget();
    const wheelClock = makeHost(false);
    start({ delayMs: 120, resolveTarget: () => wheelTarget }, wheelClock);
    window.dispatchEvent(new Event('wheel'));
    wheelClock.advance(120);
    expect(wheelTarget.scrollIntoView).not.toHaveBeenCalled();

    const input = document.createElement('input');
    document.body.appendChild(input);
    const typeTarget = mountTarget();
    const typeClock = makeHost(false);
    start({ delayMs: 120, resolveTarget: () => typeTarget }, typeClock);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }));
    typeClock.advance(120);
    expect(typeTarget.scrollIntoView).not.toHaveBeenCalled();

    const focusTarget = mountTarget();
    const focusClock = makeHost(false);
    start({ delayMs: 120, resolveTarget: () => focusTarget }, focusClock);
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    focusClock.advance(120);
    expect(focusTarget.scrollIntoView).not.toHaveBeenCalled();
  });

  it('已经开始的平滑滚动被用户滚轮掐断', () => {
    const target = mountTarget();
    const clock = makeHost(false);
    start({ delayMs: 10, resolveTarget: () => target }, clock);
    clock.advance(10);
    window.dispatchEvent(new Event('wheel'));
    expect(clock.stopScroll).toHaveBeenCalledWith(target);
  });

  it('到点时 shouldScroll 为 false、目标已卸下，或调用方提前取消，都不滚', () => {
    const skipped = mountTarget();
    const skipClock = makeHost(false);
    start(
      { delayMs: 10, resolveTarget: () => skipped, shouldScroll: () => false },
      skipClock
    );
    skipClock.advance(10);
    expect(skipped.scrollIntoView).not.toHaveBeenCalled();

    const gone = mountTarget();
    const goneClock = makeHost(false);
    start(
      { delayMs: 10, resolveTarget: () => (gone.isConnected ? gone : null) },
      goneClock
    );
    gone.remove();
    goneClock.advance(10);
    expect(gone.scrollIntoView).not.toHaveBeenCalled();

    const cancelled = mountTarget();
    const cancelClock = makeHost(false);
    const cancel = startProgrammaticScroll(
      { delayMs: 50, resolveTarget: () => cancelled },
      cancelClock.host
    );
    cancels.push(cancel);
    cancel();
    cancelClock.advance(50);
    expect(cancelled.scrollIntoView).not.toHaveBeenCalled();
  });
});

describe('useProgrammaticScroll', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    try {
      act(() => root.unmount());
    } catch {
      // 用例里已经卸过，用来确认卸载会取消滚动
    }
    container.remove();
  });

  it('卸载时取消尚未执行的滚动', async () => {
    const target = mountTarget();
    const schedule = {
      current: null as
        | ((request: { delayMs: number; resolveTarget: () => HTMLElement }) => void)
        | null,
    };

    function Harness() {
      const scroll = useProgrammaticScroll();
      const once = useRef(false);
      if (!once.current) {
        once.current = true;
        schedule.current = scroll;
      }
      return null;
    }

    act(() => {
      root.render(createElement(Harness));
    });
    act(() => {
      schedule.current?.({ delayMs: 40, resolveTarget: () => target });
    });
    act(() => root.unmount());
    await act(async () => {
      await new Promise(resolve => {
        setTimeout(resolve, 60);
      });
    });
    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });
});
