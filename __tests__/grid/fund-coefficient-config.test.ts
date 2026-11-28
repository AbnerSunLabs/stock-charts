/**
 * @jest-environment jsdom
 */
import { FundCoefficientConfig } from '@/components/grid/fund-coefficient-config';
import { App } from 'antd';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

describe('FundCoefficientConfig', () => {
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

  it('金额字段统一叫「单格金额」并带元单位与说明', () => {
    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(FundCoefficientConfig, {
            amountPerGrid: 10000,
            onAmountPerGridChange: () => undefined,
            amountMultiplier: 1,
            onAmountMultiplierChange: () => undefined,
            profitReserveMultiplier: 1,
            onProfitReserveMultiplierChange: () => undefined,
          })
        )
      );
    });

    expect(container.textContent).toContain('单格金额');
    expect(container.textContent).not.toContain('每份金额');
    expect(container.textContent).toContain('元');
  });

  it('区块内四个说明入口齐全（标题 + 三个字段）', () => {
    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(FundCoefficientConfig, {
            amountPerGrid: 10000,
            onAmountPerGridChange: () => undefined,
            amountMultiplier: 1,
            onAmountMultiplierChange: () => undefined,
            profitReserveMultiplier: 1,
            onProfitReserveMultiplierChange: () => undefined,
          })
        )
      );
    });

    const helpIcons = container.querySelectorAll('[aria-label="查看说明"]');
    expect(helpIcons).toHaveLength(4);
    expect(container.textContent).toContain('保留利润系数');
  });
});
