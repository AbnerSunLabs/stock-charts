/**
 * @jest-environment jsdom
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useGridLatestCloses } from '@/hooks/use-grid-latest-close';
import type { EtfLatestClose } from '@/lib/supabase/etf-daily-repository';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockFetchLatestEtfCloses = jest.fn();

jest.mock('@/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({}),
}));

jest.mock('@/lib/supabase/etf-daily-repository', () => ({
  fetchLatestEtfCloses: (...args: unknown[]) =>
    mockFetchLatestEtfCloses(...args),
}));

async function flushMicrotasks() {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

describe('useGridLatestCloses 刷新信号', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    mockFetchLatestEtfCloses.mockReset();
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('同 ETF 代码集合在 refreshTrigger 变化时重新拉取最新收盘价并覆盖旧值或失败空态', async () => {
    mockFetchLatestEtfCloses
      .mockRejectedValueOnce(new Error('network blip'))
      .mockResolvedValueOnce(
        new Map<string, EtfLatestClose>([
          ['512980', { etfCode: '512980', close: 0.912, tradeDate: '2026-12-01' }],
        ])
      )
      .mockResolvedValueOnce(
        new Map<string, EtfLatestClose>([
          ['512980', { etfCode: '512980', close: 0.935, tradeDate: '2026-12-02' }],
        ])
      );

    let latest: Map<string, EtfLatestClose> = new Map();
    function Harness({
      symbols,
      trigger,
    }: {
      symbols: string[];
      trigger: unknown;
    }) {
      latest = useGridLatestCloses(symbols, trigger);
      return null;
    }

    const batch1 = [{ id: 's1' }];
    await act(async () => {
      root.render(
        createElement(Harness, { symbols: ['512980.SH'], trigger: batch1 })
      );
      await flushMicrotasks();
    });
    expect(latest.size).toBe(0);

    // 看板策略列表刷新（同代码集合，但 trigger 引用变化）→ 恢复拉取
    const batch2 = [{ id: 's1' }];
    await act(async () => {
      root.render(
        createElement(Harness, { symbols: ['512980.SH'], trigger: batch2 })
      );
      await flushMicrotasks();
    });
    expect(latest.get('512980')?.close).toBe(0.912);

    // 再次刷新 → 取得新收盘价
    const batch3 = [{ id: 's1' }];
    await act(async () => {
      root.render(
        createElement(Harness, { symbols: ['512980.SH'], trigger: batch3 })
      );
      await flushMicrotasks();
    });
    expect(latest.get('512980')?.close).toBe(0.935);
    expect(mockFetchLatestEtfCloses).toHaveBeenCalledTimes(3);
  });

  it('enabled 为 false 时不请求，重新允许后再拉', async () => {
    mockFetchLatestEtfCloses.mockResolvedValue(
      new Map<string, EtfLatestClose>([
        ['512980', { etfCode: '512980', close: 1, tradeDate: '2026-12-01' }],
      ])
    );

    function Harness({ enabled }: { enabled: boolean }) {
      useGridLatestCloses(['512980.SH'], 'same', enabled);
      return null;
    }

    await act(async () => {
      root.render(createElement(Harness, { enabled: false }));
      await flushMicrotasks();
    });
    expect(mockFetchLatestEtfCloses).not.toHaveBeenCalled();

    await act(async () => {
      root.render(createElement(Harness, { enabled: true }));
      await flushMicrotasks();
    });
    expect(mockFetchLatestEtfCloses).toHaveBeenCalledTimes(1);
  });
});
