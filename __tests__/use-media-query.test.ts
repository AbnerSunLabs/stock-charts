import { act, createElement, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { useMediaQuery } from '@/hooks/use-media-query';

const QUERY = '(max-width: 720px)';

/**
 * 探针：`onFirstCommit` 在第一次提交的原生事件之后立刻拿到那一刻的取值，
 * 早于 Hook 里读取真实结果的副作用，所以看到的就是首帧。
 */
function Probe({
  query,
  onFirstCommit,
}: {
  query: string;
  onFirstCommit?: (matches: string) => void;
}) {
  const matches = String(useMediaQuery(query));
  useLayoutEffect(() => {
    onFirstCommit?.(matches);
    // 只看第一次提交
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createElement('span', { 'data-matches': matches });
}

type Listener = (event: { matches: boolean }) => void;

/** 造一个可手动改匹配结果、可触发变更的媒体查询对象。 */
function installMatchMedia(initial: boolean) {
  const listeners = new Set<Listener>();
  const mql = {
    matches: initial,
    addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
  };
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: jest.fn(() => mql),
  });
  return {
    query: window.matchMedia as jest.Mock,
    listeners,
    change: async (matches: boolean) => {
      mql.matches = matches;
      await act(async () => {
        listeners.forEach((listener) => listener({ matches }));
      });
    },
  };
}

describe('useMediaQuery', () => {
  let container: HTMLDivElement;
  let root: Root;
  const originalMatchMedia = window.matchMedia;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: originalMatchMedia });
  });

  const render = async () => {
    await act(async () => {
      root.render(createElement(Probe, { query: QUERY }));
    });
    return container.firstElementChild as HTMLElement;
  };

  it('首帧按不匹配渲染（副作用还没跑的那一帧），挂载后校正为真实结果，窗口变化时跟着变', async () => {
    const media = installMatchMedia(true);
    const firstCommits: string[] = [];

    await act(async () => {
      root.render(
        createElement(Probe, { query: QUERY, onFirstCommit: (matches) => firstCommits.push(matches) })
      );
    });
    // 第一次提交时副作用还没跑：即使媒体查询其实匹配，首帧也是不匹配
    expect(firstCommits).toEqual(['false']);

    const probe = container.firstElementChild as HTMLElement;

    expect(media.query).toHaveBeenCalledWith(QUERY);
    expect(probe.dataset.matches).toBe('true');

    await media.change(false);
    expect(probe.dataset.matches).toBe('false');

    await media.change(true);
    expect(probe.dataset.matches).toBe('true');
  });

  it('卸载后不再监听窗口变化', async () => {
    const media = installMatchMedia(false);
    await render();
    expect(media.listeners.size).toBe(1);

    act(() => root.unmount());

    expect(media.listeners.size).toBe(0);
  });

  it('环境不支持 matchMedia 时恒为不匹配，不报错', async () => {
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: undefined });
    const probe = await render();

    expect(probe.dataset.matches).toBe('false');
  });
});
