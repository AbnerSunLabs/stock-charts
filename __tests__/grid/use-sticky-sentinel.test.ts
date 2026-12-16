import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { useStickySentinel } from '@/hooks/use-sticky-sentinel';

type IntersectionCallback = (entries: IntersectionObserverEntry[]) => void;

interface MockObserverRecord {
  callback: IntersectionCallback;
  options?: IntersectionObserverInit;
  disconnected: boolean;
}

function Probe({ scrollOverflow = 'auto' }: { scrollOverflow?: string }) {
  const [sentinelRef, isStuck] = useStickySentinel();
  return createElement(
    'div',
    {
      className: 'mock-scroll-root',
      style: { overflowY: scrollOverflow, paddingTop: '16px' },
    },
    createElement('div', { ref: sentinelRef, 'data-testid': 'sentinel' }),
    createElement('div', { 'data-stuck': String(isStuck) })
  );
}

describe('useStickySentinel', () => {
  let container: HTMLDivElement;
  let root: Root;
  let records: MockObserverRecord[];
  const originalIO = globalThis.IntersectionObserver;

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    records = [];
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    class MockIntersectionObserver {
      private record: MockObserverRecord;

      constructor(
        callback: IntersectionCallback,
        options?: IntersectionObserverInit
      ) {
        this.record = { callback, options, disconnected: false };
        records.push(this.record);
      }

      observe() {}

      unobserve() {}

      disconnect() {
        this.record.disconnected = true;
      }
    }

    Object.defineProperty(globalThis, 'IntersectionObserver', {
      configurable: true,
      value: MockIntersectionObserver,
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    Object.defineProperty(globalThis, 'IntersectionObserver', {
      configurable: true,
      value: originalIO,
    });
  });

  const emit = async (
    isIntersecting: boolean,
    top: number,
    rootTop = 68
  ): Promise<void> => {
    const active = records[records.length - 1];
    const entry = {
      isIntersecting,
      boundingClientRect: { top } as DOMRectReadOnly,
      rootBounds: { top: rootTop } as DOMRectReadOnly,
    } as IntersectionObserverEntry;
    await act(async () => {
      active?.callback([entry]);
    });
  };

  it('按最近滚动容器的 paddingTop 对齐 rootMargin，并在越过吸顶线时切换吸顶态', async () => {
    await act(async () => {
      root.render(createElement(Probe, { scrollOverflow: 'auto' }));
    });

    const scrollRoot = container.querySelector(
      '.mock-scroll-root'
    ) as HTMLElement;
    const sentinel = container.querySelector(
      '[data-testid="sentinel"]'
    ) as HTMLElement;
    const target = container.querySelector('[data-stuck]') as HTMLElement;
    expect(target.dataset.stuck).toBe('false');
    expect(records).toHaveLength(1);
    expect(records[0]?.options?.rootMargin).toBe('-16px 0px 0px 0px');

    // 容器发生纵向滚动且哨兵滚到吸顶线上方：通过 IntersectionObserver 进入吸顶态
    scrollRoot.scrollTop = 240;
    await emit(false, 50, 68);
    expect(target.dataset.stuck).toBe('true');

    // 哨兵在视口下方未进入（尚未滚到而非已滚过）：不应误判为吸顶
    await emit(false, 640, 68);
    expect(target.dataset.stuck).toBe('false');

    // 滚动事件同步触发几何核对：越过 (52 + 16 = 68) 即刻切换，滚回顶部即刻恢复
    scrollRoot.getBoundingClientRect = () => ({ top: 52 }) as DOMRect;
    let sentinelTop = 48;
    sentinel.getBoundingClientRect = () => ({ top: sentinelTop }) as DOMRect;
    await act(async () => {
      scrollRoot.dispatchEvent(new Event('scroll'));
    });
    expect(target.dataset.stuck).toBe('true');

    scrollRoot.scrollTop = 0;
    sentinelTop = 120;
    await act(async () => {
      scrollRoot.dispatchEvent(new Event('scroll'));
    });
    expect(target.dataset.stuck).toBe('false');
  });

  it('环境缺少 IntersectionObserver 且无局部滚动容器时，通过 window 滚动事件同步吸顶态', async () => {
    Object.defineProperty(globalThis, 'IntersectionObserver', {
      configurable: true,
      value: undefined,
    });
    const originalScrollY = window.scrollY;

    try {
      await act(async () => {
        root.render(createElement(Probe, { scrollOverflow: 'visible' }));
      });

      const sentinel = container.querySelector(
        '[data-testid="sentinel"]'
      ) as HTMLElement;
      const target = container.querySelector('[data-stuck]') as HTMLElement;
      expect(target.dataset.stuck).toBe('false');

      Object.defineProperty(window, 'scrollY', {
        configurable: true,
        value: 320,
      });
      sentinel.getBoundingClientRect = () => ({ top: -12 }) as DOMRect;
      await act(async () => {
        window.dispatchEvent(new Event('scroll'));
      });
      expect(target.dataset.stuck).toBe('true');

      Object.defineProperty(window, 'scrollY', {
        configurable: true,
        value: 0,
      });
      sentinel.getBoundingClientRect = () => ({ top: 180 }) as DOMRect;
      await act(async () => {
        window.dispatchEvent(new Event('scroll'));
      });
      expect(target.dataset.stuck).toBe('false');
    } finally {
      Object.defineProperty(window, 'scrollY', {
        configurable: true,
        value: originalScrollY,
      });
    }
  });
});
