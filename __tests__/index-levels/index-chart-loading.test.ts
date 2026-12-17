import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { IndexLevelTracker } from '@/components/index-levels/index-level-tracker';
import { attachIndexPe } from '@/lib/index-levels/pe-series';
import { fetchIndexCloseSeries } from '@/lib/supabase/index-daily-repository';

let mockQuery = 'index=000905.SH';

jest.mock('next/navigation', () => ({
  usePathname: () => '/view/index-levels',
  useRouter: () => ({ replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams(mockQuery),
}));
jest.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => ({}) }));
jest.mock('@/lib/supabase/index-daily-repository', () => ({ fetchIndexCloseSeries: jest.fn() }));
jest.mock('@/lib/supabase/etf-daily-repository', () => ({
  fetchEtfCloseSeries: jest.fn(() => Promise.resolve([])),
}));
jest.mock('@/lib/index-levels/fund-nav-loader', () => ({
  loadChartFundNav: jest.fn(() => Promise.resolve([])),
}));
jest.mock('@/lib/index-levels/pe-series', () => ({
  ...jest.requireActual('@/lib/index-levels/pe-series'),
  attachIndexPe: jest.fn(),
}));
// 前十大持仓区块有自己的读取时序，这里只测折线，直接略去
jest.mock('@/components/index-levels/index-holdings-block', () => ({
  IndexHoldingsBlock: () => null,
}));
jest.mock('@/hooks/use-etf-journal-marks', () => ({
  useEtfJournalMarks: () => ({ status: 'signed-out' }),
}));
jest.mock('@/components/index-levels/index-level-chart', () => ({
  CLOSE_SPANS: [
    { id: 'all', label: '有记录以来' },
    { id: '10', label: '近 10 年' },
    { id: '5', label: '近 5 年' },
  ],
  // SpanTabs 与图表同模块导出（页面统一渲染时间范围分段），mock 需一并提供
  SpanTabs: () => null,
  IndexLevelChart: ({ code, phase, points, onRetry, peMissing }: {
    code: string;
    phase: string;
    points: Array<{ peTtm?: number }>;
    onRetry?: () => void;
    peMissing?: boolean;
  }) => require('react').createElement('div', {
    'data-chart-code': code,
    'data-phase': phase,
    'data-pe-count': points.filter(point => point.peTtm != null).length,
    'data-pe-missing': peMissing ? 'true' : 'false',
    // 出错态的「重新加载」入口由 tracker 以 onRetry 注入
    'data-has-retry': typeof onRetry === 'function' ? 'true' : 'false',
  }),
}));

const mockFetchIndexCloseSeries = jest.mocked(fetchIndexCloseSeries);
const mockAttachIndexPe = jest.mocked(attachIndexPe);
const closes = [
  { tradeDate: '2026-01-05', close: 1000 },
  { tradeDate: '2026-01-06', close: 1010 },
];

describe('指数折线加载时序', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockQuery = 'index=000905.SH';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    mockFetchIndexCloseSeries.mockResolvedValue(closes);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
  });

  const chart = () => document.querySelector<HTMLElement>('[data-chart-code="000905.SH"]');

  it('点位先到时仍保持加载，市盈率到齐后才进入 ready', async () => {
    let resolvePe!: (points: typeof closes & Array<{ peTtm?: number }>) => void;
    mockAttachIndexPe.mockReturnValue(new Promise(resolve => { resolvePe = resolve; }));

    await act(async () => {
      root.render(createElement(IndexLevelTracker));
      await Promise.resolve();
    });
    expect(chart()?.dataset.phase).toBe('loading');
    expect(chart()?.dataset.peCount).toBe('0');

    await act(async () => {
      resolvePe(closes.map((point, index) => ({ ...point, peTtm: 20 + index })));
    });
    expect(chart()?.dataset.phase).toBe('ready');
    expect(chart()?.dataset.peCount).toBe('2');
    expect(chart()?.dataset.peMissing).toBe('false');
  });

  it('市盈率请求结束但没有有效值时仍进入就绪，并标明缺失', async () => {
    mockAttachIndexPe.mockResolvedValue(closes);
    await act(async () => {
      root.render(createElement(IndexLevelTracker));
      await Promise.resolve();
    });

    expect(chart()?.dataset.phase).toBe('ready');
    expect(chart()?.dataset.peMissing).toBe('true');
    expect(chart()?.dataset.peCount).toBe('0');
  });

  it('只有一个市盈率点、无法构成折线时降级为收盘线', async () => {
    mockAttachIndexPe.mockResolvedValue([
      { ...closes[0], peTtm: 20 },
      closes[1],
    ]);
    await act(async () => {
      root.render(createElement(IndexLevelTracker));
      await Promise.resolve();
    });

    expect(chart()?.dataset.phase).toBe('ready');
    expect(chart()?.dataset.peMissing).toBe('true');
  });

  it('收盘数据本身失败时才进入错误态', async () => {
    mockFetchIndexCloseSeries.mockRejectedValue(new Error('down'));
    await act(async () => {
      root.render(createElement(IndexLevelTracker));
      await Promise.resolve();
    });

    expect(chart()?.dataset.phase).toBe('error');
    expect(chart()?.dataset.peMissing).toBe('false');
    expect(chart()?.dataset.hasRetry).toBe('true');
  });

  it('关联场内 ETF 与场外基金在标题下方渲染各自的成立日期', async () => {
    mockQuery = 'index=000510.SH';
    mockAttachIndexPe.mockResolvedValue(
      closes.map((point, index) => ({ ...point, peTtm: 14 + index }))
    );

    await act(async () => {
      root.render(createElement(IndexLevelTracker));
      await Promise.resolve();
    });

    const items = Array.from(
      container.querySelectorAll<HTMLElement>('.linked-fund-panel .fund-established')
    ).map(node => ({
      text: node.textContent?.trim(),
      datetime: node.querySelector('time')?.getAttribute('datetime'),
    }));

    expect(items).toEqual([
      { text: '成立于 2024/09/25', datetime: '2024-09-25' },
      { text: '成立于 2024/11/05', datetime: '2024-11-05' },
    ]);
  });
});
