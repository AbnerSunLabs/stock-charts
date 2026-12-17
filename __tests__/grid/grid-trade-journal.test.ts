/**
 * @jest-environment jsdom
 */
import { GridPortfolioBoard } from '@/components/grid/grid-portfolio-board';
import { GridTradeJournal } from '@/components/grid/grid-trade-journal';
import { runGridCalculation } from '@/lib/grid/grid-run-calculation';
import { validateGridParams } from '@/lib/grid/grid-validate-params';
import { DEFAULT_GRID_PARAMS } from '@/types/grid';
import type { GridStrategyTrade } from '@/types/grid-strategy-trade';
import type { SavedGridStrategyV1 } from '@/types/grid-strategy-storage';
import { App } from 'antd';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const trades: GridStrategyTrade[] = [
  {
    id: 'trade-a',
    strategyId: 'strategy-a',
    levelKey: 'level-a',
    side: 'buy',
    price: 1,
    qty: 111,
    tradeDate: '2026-09-28',
    createdAt: '2026-09-28T08:00:00.000Z',
  },
  {
    id: 'trade-b',
    strategyId: 'strategy-b',
    levelKey: 'level-b',
    side: 'buy',
    price: 2,
    qty: 222,
    tradeDate: '2026-09-29',
    createdAt: '2026-09-29T08:00:00.000Z',
  },
];

const resultSnapshot = runGridCalculation(
  DEFAULT_GRID_PARAMS,
  { dynamicGridEnabled: false, dynamicGridMode: 'stable' },
  validateGridParams(DEFAULT_GRID_PARAMS)
);

function strategy(id: string, name: string): SavedGridStrategyV1 {
  return {
    id,
    name,
    symbol: '',
    note: '',
    schemaVersion: 1,
    createdAt: '2026-09-28T08:00:00.000Z',
    updatedAt: '2026-09-29T08:00:00.000Z',
    config: {
      params: DEFAULT_GRID_PARAMS,
      dynamicGridEnabled: false,
      dynamicGridMode: 'stable',
    },
    resultSnapshot,
  };
}

describe('GridTradeJournal', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({
        matches: false,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }),
    });
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('按页面传入的策略筛选值只展示对应卡片的流水', () => {
    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(GridTradeJournal, {
            strategies: [],
            trades,
            strategyId: 'strategy-b',
            onStrategyChange: () => undefined,
          })
        )
      );
    });

    expect(container.textContent).toContain('222');
    expect(container.textContent).not.toContain('111');
  });

  it('点击组合卡片的流水后切换并只展示该策略流水', () => {
    function Harness() {
      const [tab, setTab] = useState<'board' | 'journal'>('board');
      const [strategyId, setStrategyId] = useState<string | 'all'>('all');
      const strategies = [
        strategy('strategy-a', '策略 A'),
        strategy('strategy-b', '策略 B'),
      ];

      return tab === 'board'
        ? createElement(GridPortfolioBoard, {
            strategies,
            trades,
            onOpenCalculator: () => undefined,
            onOpenJournal: id => {
              setStrategyId(id);
              setTab('journal');
            },
          })
        : createElement(GridTradeJournal, {
            strategies,
            trades,
            strategyId,
            onStrategyChange: setStrategyId,
          });
    }

    act(() => root.render(createElement(App, null, createElement(Harness))));

    const strategyCard = Array.from(
      container.querySelectorAll<HTMLElement>('.grid-portfolio-card')
    ).find(card => card.textContent?.includes('策略 B'));
    const cardButtons = strategyCard?.querySelectorAll('button');
    expect(cardButtons).toHaveLength(2);
    expect(
      container.querySelector('.grid-portfolio-board__ref')?.getAttribute('href')
    ).toBe('https://ashare.laoqianriritan.com/#panel-valuation');

    act(() =>
      cardButtons?.[1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    );

    expect(container.textContent).toContain('222');
    expect(container.textContent).not.toContain('111');
    expect(container.textContent).not.toContain('打开计算器');
  });

  it('流水加载中且暂无数据时显示骨架占位，不闪烁空态文案', () => {
    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(GridTradeJournal, {
            strategies: [],
            trades: [],
            strategyId: 'all',
            onStrategyChange: () => undefined,
            loading: true,
          })
        )
      );
    });

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(container.textContent).not.toContain('还没有成交流水');
  });

  it('组合看板加载失败时展示错误横幅与重试按钮，不伪装成空策略列表', () => {
    const onRetry = jest.fn();
    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(GridPortfolioBoard, {
            strategies: [],
            trades: [],
            fetched: false,
            loadError: '网络异常',
            onRetry,
            onOpenCalculator: () => undefined,
            onOpenJournal: () => undefined,
          })
        )
      );
    });

    expect(container.textContent).toContain('组合看板加载失败');
    expect(container.textContent).not.toContain('还没有保存的策略');
    const retryBtn = Array.from(container.querySelectorAll('button')).find(
      btn => btn.textContent?.replace(/\s+/g, '') === '重试'
    );
    expect(retryBtn).toBeDefined();
    act(() => retryBtn?.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('组合看板空态提供「去计算器创建」快捷按钮', () => {
    const onGoCalculator = jest.fn();
    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(GridPortfolioBoard, {
            strategies: [],
            trades: [],
            fetched: true,
            onGoCalculator,
            onOpenCalculator: () => undefined,
            onOpenJournal: () => undefined,
          })
        )
      );
    });

    expect(container.textContent).toContain('还没有保存的策略');
    const goBtn = Array.from(container.querySelectorAll('button')).find(btn =>
      btn.textContent?.includes('去计算器创建')
    );
    expect(goBtn).toBeDefined();
    act(() => goBtn?.click());
    expect(onGoCalculator).toHaveBeenCalledTimes(1);
  });

  it('同档多笔流水：全部行均可编辑，非最后录入行的删除按钮呈禁用状态', () => {
    const levelTrades: GridStrategyTrade[] = [
      {
        id: 'buy-1',
        strategyId: 'strategy-a',
        levelKey: 'level-a',
        side: 'buy',
        price: 1,
        qty: 1000,
        tradeDate: '2026-09-28',
        createdAt: '2026-09-28T08:00:00.000Z',
      },
      {
        id: 'sell-1',
        strategyId: 'strategy-a',
        levelKey: 'level-a',
        side: 'sell',
        price: 1.1,
        qty: 800,
        tradeDate: '2026-09-29',
        createdAt: '2026-09-29T08:00:00.000Z',
      },
    ];
    const onEdit = jest.fn().mockResolvedValue(undefined);
    const onDelete = jest.fn().mockResolvedValue(undefined);

    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(GridTradeJournal, {
            strategies: [strategy('strategy-a', '恒生消费ETF')],
            trades: levelTrades,
            strategyId: 'all',
            onStrategyChange: () => undefined,
            onEdit,
            onDelete,
          })
        )
      );
    });

    const rows = Array.from(container.querySelectorAll('tbody tr.ant-table-row'));
    expect(rows).toHaveLength(2);

    // 表格按日期倒序：第 0 行是 sell-1（末笔），第 1 行是 buy-1（历史非末笔）
    const findRowBtn = (row: Element, label: string) =>
      Array.from(row.querySelectorAll<HTMLButtonElement>('button')).find(
        b => b.textContent?.replace(/\s+/g, '') === label
      );

    const sellEdit = findRowBtn(rows[0], '编辑');
    const sellDelete = findRowBtn(rows[0], '删除');
    const buyEdit = findRowBtn(rows[1], '编辑');
    const buyDelete = findRowBtn(rows[1], '删除');

    expect(sellEdit?.disabled).toBe(false);
    expect(sellDelete?.disabled).toBe(false);
    expect(buyEdit?.disabled).toBe(false);
    expect(buyDelete).toBeDefined();
    expect(buyDelete?.disabled).toBe(true);
  });

  it('编辑历史买入：低于安全下限被表单拦截，合法值提交并支持失败重试', async () => {
    const levelTrades: GridStrategyTrade[] = [
      {
        id: 'buy-1',
        strategyId: 'strategy-a',
        levelKey: 'level-a',
        side: 'buy',
        price: 1,
        qty: 1000,
        tradeDate: '2026-09-28',
        createdAt: '2026-09-28T08:00:00.000Z',
      },
      {
        id: 'sell-1',
        strategyId: 'strategy-a',
        levelKey: 'level-a',
        side: 'sell',
        price: 1.1,
        qty: 800,
        tradeDate: '2026-09-29',
        createdAt: '2026-09-29T08:00:00.000Z',
      },
    ];
    const onEdit = jest
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(undefined);

    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(GridTradeJournal, {
            strategies: [strategy('strategy-a', '恒生消费ETF')],
            trades: levelTrades,
            strategyId: 'all',
            onStrategyChange: () => undefined,
            onEdit,
            onDelete: jest.fn().mockResolvedValue(undefined),
          })
        )
      );
    });

    const rows = Array.from(container.querySelectorAll('tbody tr.ant-table-row'));
    const buyEditBtn = Array.from(
      rows[1].querySelectorAll<HTMLButtonElement>('button')
    ).find(b => b.textContent?.replace(/\s+/g, '') === '编辑');
    act(() => buyEditBtn?.click());

    const modal = document.querySelector('.grid-trade-entry-modal .ant-modal');
    expect(modal).not.toBeNull();
    expect(modal?.textContent).toContain('编辑买入');

    const setInputValue = (input: HTMLInputElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      )?.set;
      setter?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    const qtyInput = document.querySelector<HTMLInputElement>(
      '.grid-trade-entry-modal input#qty'
    );
    const submitBtn = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '.grid-trade-entry-modal button[type="submit"]'
      )
    )[0];
    expect(qtyInput).not.toBeNull();
    expect(submitBtn).toBeDefined();

    // 低于后续卖出 800 约束：拦截并不调 onEdit
    await act(async () => {
      setInputValue(qtyInput!, '500');
    });
    await act(async () => {
      submitBtn.click();
      await new Promise(resolve => setTimeout(resolve, 50));
    });
    expect(onEdit).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('不能少于 800');

    // 改为合法股数 1500：首次失败保留弹窗，再次提交成功关闭
    await act(async () => {
      setInputValue(qtyInput!, '1500');
    });
    await act(async () => {
      submitBtn.click();
      await new Promise(resolve => setTimeout(resolve, 50));
    });
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenLastCalledWith('buy-1', {
      price: 1,
      qty: 1500,
      tradeDate: '2026-09-28',
    });
    expect(document.body.textContent).toContain('更新失败，请重试');
    expect(
      document.querySelector('.grid-trade-entry-modal .ant-modal')
    ).not.toBeNull();

    await act(async () => {
      submitBtn.click();
      await new Promise(resolve => setTimeout(resolve, 50));
    });
    expect(onEdit).toHaveBeenCalledTimes(2);
    expect(document.body.textContent).toContain('已更新该笔流水');
  });

  it('编辑卖出流水：超过可卖上限被拦截，修改价格与股数后提交成功', async () => {
    const levelTrades: GridStrategyTrade[] = [
      {
        id: 'buy-1',
        strategyId: 'strategy-a',
        levelKey: 'level-a',
        side: 'buy',
        price: 1,
        qty: 1000,
        tradeDate: '2026-09-28',
        createdAt: '2026-09-28T08:00:00.000Z',
      },
      {
        id: 'sell-1',
        strategyId: 'strategy-a',
        levelKey: 'level-a',
        side: 'sell',
        price: 1.1,
        qty: 800,
        tradeDate: '2026-09-29',
        createdAt: '2026-09-29T08:00:00.000Z',
      },
    ];
    const onEdit = jest.fn().mockResolvedValue(undefined);

    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(GridTradeJournal, {
            strategies: [strategy('strategy-a', '恒生消费ETF')],
            trades: levelTrades,
            strategyId: 'all',
            onStrategyChange: () => undefined,
            onEdit,
            onDelete: jest.fn().mockResolvedValue(undefined),
          })
        )
      );
    });

    const rows = Array.from(container.querySelectorAll('tbody tr.ant-table-row'));
    const sellEditBtn = Array.from(
      rows[0].querySelectorAll<HTMLButtonElement>('button')
    ).find(b => b.textContent?.replace(/\s+/g, '') === '编辑');
    act(() => sellEditBtn?.click());

    const modal = document.querySelector('.grid-trade-entry-modal .ant-modal');
    expect(modal?.textContent).toContain('编辑卖出');

    const setInputValue = (input: HTMLInputElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      )?.set;
      setter?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    const priceInput = document.querySelector<HTMLInputElement>(
      '.grid-trade-entry-modal input#price'
    );
    const qtyInput = document.querySelector<HTMLInputElement>(
      '.grid-trade-entry-modal input#qty'
    );
    const submitBtn = document.querySelector<HTMLButtonElement>(
      '.grid-trade-entry-modal button[type="submit"]'
    );

    await act(async () => {
      setInputValue(qtyInput!, '1200');
    });
    await act(async () => {
      submitBtn!.click();
      await new Promise(resolve => setTimeout(resolve, 50));
    });
    expect(onEdit).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('可卖上限 1000');

    await act(async () => {
      setInputValue(priceInput!, '1.150');
      setInputValue(qtyInput!, '900');
    });
    await act(async () => {
      submitBtn!.click();
      await new Promise(resolve => setTimeout(resolve, 50));
    });
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith('sell-1', {
      price: 1.15,
      qty: 900,
      tradeDate: '2026-09-29',
    });
  });
});
