/**
 * @jest-environment jsdom
 */
import { createElement, useEffect, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useGridParams } from '@/hooks/use-grid-params';
import { DEFAULT_GRID_PARAMS } from '@/types/grid';
import type { GridParams } from '@/types/grid';

interface HarnessApi {
  params: GridParams;
  priceDecimals: number;
  errors: string[];
  replaceParams: (next: GridParams) => void;
  updateParam: (key: keyof GridParams, value: number | null) => void;
}

/** 渲染一个使用 useGridParams 的空组件，把最新 hook 返回值捞到 latest */
function renderHarness(): { cleanup: () => void; getLatest: () => HarnessApi } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  let latest: HarnessApi | null = null;

  function Harness() {
    const api = useGridParams(DEFAULT_GRID_PARAMS);
    useEffect(() => {
      latest = {
        params: api.params,
        priceDecimals: api.priceDecimals,
        errors: api.errors,
        replaceParams: api.replaceParams,
        updateParam: api.updateParam,
      };
    });
    return null;
  }

  act(() => {
    root.render(createElement(Harness));
  });

  return {
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
    getLatest: () => latest!,
  };
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
});

describe('useGridParams.updateParam 数字输入清空行为', () => {
  let harness: ReturnType<typeof renderHarness>;

  beforeEach(() => {
    harness = renderHarness();
  });

  afterEach(() => {
    harness.cleanup();
  });

  it('正常数值更新生效', () => {
    act(() => {
      harness.getLatest().updateParam('basePrice', 3.5);
    });
    expect(harness.getLatest().params.basePrice).toBe(3.5);
  });

  it('清空（null）被忽略：保留上一次有效值，由受控输入失焦回弹如实显示', () => {
    act(() => {
      harness.getLatest().updateParam('basePrice', 3.5);
    });
    act(() => {
      harness.getLatest().updateParam('basePrice', null);
    });
    expect(harness.getLatest().params.basePrice).toBe(3.5);
  });

  it('清空不回退到隐藏默认值：保留的是当前有效值', () => {
    act(() => {
      harness.getLatest().updateParam('amountPerGrid', 2000);
    });
    act(() => {
      harness.getLatest().updateParam('amountPerGrid', null);
    });
    // 保留 2000（当前有效值），而不是 DEFAULT_GRID_PARAMS.amountPerGrid
    expect(harness.getLatest().params.amountPerGrid).toBe(2000);
  });
});

describe('useGridParams.replaceParams', () => {
  let harness: ReturnType<typeof renderHarness>;

  beforeEach(() => {
    harness = renderHarness();
  });

  afterEach(() => {
    harness.cleanup();
  });

  it('整体替换后同步参数、校验与价格精度', () => {
    act(() => {
      harness.getLatest().replaceParams({
        ...DEFAULT_GRID_PARAMS,
        basePrice: 2,
        priceUnit: 0.01,
      });
    });

    expect(harness.getLatest().params.basePrice).toBe(2);
    expect(harness.getLatest().params.priceUnit).toBe(0.01);
    expect(harness.getLatest().priceDecimals).toBe(2);
    expect(harness.getLatest().errors).toEqual([]);
  });
});
