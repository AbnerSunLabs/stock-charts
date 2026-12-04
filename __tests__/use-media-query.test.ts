import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { useMediaQuery } from '@/hooks/use-media-query';

const QUERY = '(max-width: 720px)';

function Probe({ query }: { query: string }) {
  return createElement('span', { 'data-matches': String(useMediaQuery(query)) });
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

  it('首帧按不匹配渲染，挂载后校正为真实结果，窗口变化时跟着变', async () => {
    const media = installMatchMedia(true);
    const probe = await render();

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
