/**
 * @jest-environment jsdom
 */
import { StatsCards } from '@/components/grid/stats-cards';
import type { StressTest } from '@/types/grid';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/** 只覆盖被 StatsCards 读取的字段，数值取非零便于断言 */
const stressTest: StressTest = {
  totalBuyAmount: 100000,
  totalBuyShares: 80000,
  totalSellAmount: 60000,
  totalSellShares: 50000,
  remainingShares: 30000,
  profit: 1200,
  profitRate: 1.2,
  v2: {
    totalBudget: 500000,
    amountPerGrid: 10000,
    totalBudgetRequired: 100000,
    budgetUsageRate: 20,
    maxClusterCashDemand: 30000,
    totalBuyShares: 80000,
    totalSellShares: 50000,
    realizedGridProfit: 1200,
    realizedGridProfitRate: 1.2,
    basePositionShares: 30000,
    basePositionCost: 20000,
    basePositionMarketValue: 21000,
    basePositionUnrealizedPnL: 1000,
    totalNetProfit: 2200,
    totalNetProfitRate: 2.2,
    totalCommission: 12,
    totalSlippageCost: 40,
    costCoverageStepPct: 0.312,
  },
};

describe('StatsCards', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT = true;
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

  it('底仓计量单位统一为「股数」', () => {
    act(() => {
      root.render(createElement(StatsCards, { stressTest }));
    });

    expect(container.textContent).toContain('底仓股数');
    expect(container.textContent).not.toContain('底仓份额');
    expect(container.textContent).toContain('底仓成本');
  });
});
