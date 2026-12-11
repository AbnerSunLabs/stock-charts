import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { IndexLevelChart } from '@/components/index-levels/index-level-chart';
import { useEtfJournalMarks } from '@/hooks/use-etf-journal-marks';
import type { EtfJournalMarks } from '@/lib/index-levels/etf-journal-marks';

const mockGetSession = jest.fn();
const mockListStrategies = jest.fn();
const mockListTrades = jest.fn();

jest.mock('@/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      getSession: mockGetSession,
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
    },
  }),
}));

jest.mock('@/lib/supabase/grid-strategy-repository', () => ({
  GridStrategyRepository: class {
    list() {
      return mockListStrategies();
    }
  },
}));

jest.mock('@/lib/supabase/grid-strategy-trade-repository', () => ({
  GridStrategyTradeRepository: class {
    list() {
      return mockListTrades();
    }
  },
}));

describe('点位跟踪三态与跨标的回归测试', () => {
  let container: HTMLDivElement;
  let root: Root;
  const originalResizeObserver = global.ResizeObserver;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    global.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
    mockListStrategies.mockResolvedValue([
      { id: 's1', symbol: '512170', name: '医疗ETF' },
    ]);
    mockListTrades.mockResolvedValue([
      {
        id: 't1',
        strategyId: 's1',
        side: 'buy',
        tradeDate: '2026-01-05',
        price: 0.45,
        qty: 1000,
        levelKey: 'small-0',
        createdAt: '2026-01-05T00:00:00Z',
      },
    ]);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    global.ResizeObserver = originalResizeObserver;
    jest.clearAllMocks();
  });

  it('切换 ETF 代码时立刻清空上一只标的的买卖点，新标的拉取失败也不残留旧标记', async () => {
    const holder: { current: EtfJournalMarks } = { current: { status: 'pending' } };
    function Harness({ etfCode }: { etfCode?: string }) {
      holder.current = useEtfJournalMarks(etfCode);
      return null;
    }

    await act(async () => {
      root.render(createElement(Harness, { etfCode: '512170' }));
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    expect(holder.current.status).toBe('live');
    if (holder.current.status === 'live') {
      expect(holder.current.marks).toHaveLength(1);
    }

    let rejectNext!: (err: Error) => void;
    mockListStrategies.mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectNext = reject;
      })
    );

    await act(async () => {
      root.render(createElement(Harness, { etfCode: '159938' }));
    });
    // 切换瞬间必须回到 pending，绝不能残留 512170 的 live 买卖点
    expect(holder.current.status).toBe('pending');

    await act(async () => {
      rejectNext(new Error('network error'));
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    });
    expect(holder.current.status).toBe('signed-out');
  });

  it('折线在 ready 且无数据或仅 1 点时渲染空态提示，支持自定义加载文案', () => {
    act(() =>
      root.render(
        createElement(IndexLevelChart, {
          name: '测试基金',
          code: '004752',
          points: [],
          phase: 'loading',
          loadingLabel: '正在读取净值…',
        })
      )
    );
    expect(container.textContent).toContain('正在读取净值…');

    act(() =>
      root.render(
        createElement(IndexLevelChart, {
          name: '测试基金',
          code: '004752',
          points: [],
          phase: 'ready',
        })
      )
    );
    expect(container.querySelector('.chart-empty')?.textContent).toContain('暂无走势数据');
    expect(container.querySelector('svg.chart')).toBeNull();

    act(() =>
      root.render(
        createElement(IndexLevelChart, {
          name: '测试基金',
          code: '004752',
          points: [{ tradeDate: '2026-01-05', close: 1.23 }],
          phase: 'ready',
        })
      )
    );
    expect(container.querySelector('.chart-empty')?.textContent).toContain('数据点不足');
    expect(container.querySelector('svg.chart')).toBeNull();
  });
});
