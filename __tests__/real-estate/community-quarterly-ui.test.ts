/**
 * @jest-environment jsdom
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { CommunityQuarterlyCard } from '@/components/real-estate/community-quarterly-card';
import { CommunityQuarterlyChart } from '@/components/real-estate/community-quarterly-chart';
import { CommunityQuarterlyDrilldown } from '@/components/real-estate/community-quarterly-drilldown';
import {
  buildCommunityQuarterlyOverview,
  decomposeCommunityQuarterPair,
} from '@/lib/real-estate/community-quarterly';
import type { CommunityDealRow } from '@/lib/real-estate/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

jest.mock('antd', () => {
  const React = require('react');
  return {
    App: {
      useApp: () => ({
        message: { success: jest.fn(), error: jest.fn() },
      }),
    },
    Tooltip: ({ children }: { children: unknown }) => children,
    Select: ({
      value,
      options,
      onChange,
      'aria-label': ariaLabel,
    }: {
      value: string;
      options: Array<{ value: string; label: string }>;
      onChange: (val: string) => void;
      'aria-label'?: string;
    }) =>
      React.createElement(
        'select',
        {
          'aria-label': ariaLabel,
          value,
          onChange: (e: { target: { value: string } }) => onChange(e.target.value),
        },
        options.map(opt =>
          React.createElement('option', { key: opt.value, value: opt.value }, opt.label)
        )
      ),
  };
});

function makeDeal(
  id: number,
  communityName: string,
  dealDate: string,
  areaSqm: number,
  unitPriceYuan: number
): CommunityDealRow {
  return {
    id,
    deal_date: dealDate,
    ym: dealDate.slice(0, 7),
    community_name: communityName,
    area_sqm: areaSqm,
    total_price_wan: Math.round((areaSqm * unitPriceYuan) / 10000),
    unit_price_yuan: unitPriceYuan,
    unit_price_approx: true,
    layout: '3室2厅',
    source: '西安房小团',
  };
}

const SAMPLE_DEALS: CommunityDealRow[] = [
  makeDeal(1, '中海天谷时代', '2026-10-25', 133, 17500),
  makeDeal(2, '中海天谷时代', '2026-10-20', 118, 17100),
  makeDeal(3, '中海天谷时代', '2026-10-10', 128, 18800),
  makeDeal(4, '中海天谷时代', '2026-10-08', 133, 17400),
  makeDeal(5, '中海天谷时代', '2026-10-01', 118, 17200),
  makeDeal(6, '中海天谷时代', '2026-09-27', 116, 16600),
  makeDeal(7, '中海天谷时代', '2026-09-13', 128, 17700),
  makeDeal(8, '中海天谷时代', '2026-08-23', 135, 17000),
  makeDeal(9, '中海天谷时代', '2026-06-30', 133, 17200),
  makeDeal(10, '中海天谷时代', '2026-06-01', 128, 19100),
  makeDeal(11, '中海天谷时代', '2026-03-03', 128, 18900),
  makeDeal(12, '中海天谷时代', '2026-03-01', 116, 18000),
  makeDeal(13, '中海天谷时代', '2025-12-30', 116, 19200),
  makeDeal(14, '中海天谷时代', '2025-12-28', 128, 18800),
  makeDeal(15, '中海天谷时代', '2025-12-27', 116, 17900),
  makeDeal(16, '中海天谷时代', '2025-11-16', 134, 17900),
  makeDeal(17, '中海天谷时代', '2025-10-12', 117, 19100),
  makeDeal(18, '中海天谷时代', '2025-09-10', 116, 17500),
  makeDeal(19, '中海天谷时代', '2025-09-03', 117, 18800),
  makeDeal(20, '中海天谷时代', '2025-08-26', 117, 20200),
  makeDeal(21, '中海天谷时代', '2025-07-30', 133, 20400),
  makeDeal(22, '中海天谷时代', '2025-06-25', 116, 20700),
  makeDeal(23, '中海天谷时代', '2025-02-08', 116, 24900),
];

describe('community-quarterly UI components', () => {
  let container: HTMLDivElement;
  let root: Root;
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    globalThis.ResizeObserver = originalResizeObserver;
  });

  test('空态切回有数据后重新绑定 ResizeObserver 并同步最新容器宽度', () => {
    let observedEl: Element | null = null;
    let widthValue = 900;
    const observers: Array<() => void> = [];

    class FakeResizeObserver {
      private cb: () => void;
      constructor(cb: () => void) {
        this.cb = cb;
      }
      observe(el: Element) {
        observedEl = el;
        Object.defineProperty(el, 'clientWidth', {
          configurable: true,
          get: () => widthValue,
        });
        observers.push(this.cb);
      }
      disconnect() {
        observedEl = null;
      }
    }
    globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;

    const overview2025 = buildCommunityQuarterlyOverview(SAMPLE_DEALS, '中海天谷时代', '2025');

    // 先渲染有数据的环比图，再切到无数据的 2025 同比空态，期间模拟视口缩至 390px，再切回环比
    act(() => {
      root.render(
        createElement(CommunityQuarterlyChart, {
          communityName: '中海天谷时代',
          mode: 'qoq',
          rows: overview2025.rows,
          selectedQuarter: null,
          onSelectQuarter: jest.fn(),
          registerColumnRef: jest.fn(),
        })
      );
    });
    expect(container.querySelector('svg')).not.toBeNull();

    act(() => {
      root.render(
        createElement(CommunityQuarterlyChart, {
          communityName: '中海天谷时代',
          mode: 'yoy',
          rows: overview2025.rows,
          selectedQuarter: null,
          onSelectQuarter: jest.fn(),
          registerColumnRef: jest.fn(),
        })
      );
    });
    expect(container.querySelector('.re-q-chart-empty')).not.toBeNull();

    widthValue = 362;
    act(() => {
      root.render(
        createElement(CommunityQuarterlyChart, {
          communityName: '中海天谷时代',
          mode: 'qoq',
          rows: overview2025.rows,
          selectedQuarter: null,
          onSelectQuarter: jest.fn(),
          registerColumnRef: jest.fn(),
        })
      );
    });
    expect(observedEl).not.toBeNull();
    // 触发刚绑定的 ResizeObserver 回调，验证 viewBox 已切换到紧凑手机宽度
    act(() => {
      observers[observers.length - 1]?.();
    });
    expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 362 225');
  });

  test('「全部」模式下稀疏季度在无成交空季处显式断线，不跨空季连线', () => {
    const gapDeals = [
      makeDeal(1, '中海天谷时代', '2024-05-10', 118, 20000),
      makeDeal(2, '中海天谷时代', '2024-11-10', 118, 19500),
      makeDeal(3, '中海天谷时代', '2025-05-10', 118, 19000),
      makeDeal(4, '中海天谷时代', '2025-11-10', 118, 18500),
    ];
    const overview = buildCommunityQuarterlyOverview(gapDeals, '中海天谷时代', 'all');

    act(() => {
      root.render(
        createElement(CommunityQuarterlyChart, {
          communityName: '中海天谷时代',
          mode: 'yoy',
          rows: overview.rows,
          selectedQuarter: null,
          onSelectQuarter: jest.fn(),
          registerColumnRef: jest.fn(),
        })
      );
    });

    const pathD = container.querySelector('svg path')?.getAttribute('d') ?? '';
    // 2025-Q2 与 2025-Q4 之间隔着 2025-Q3 空季，因此必须分成两段独立 M 起点且不含 L 连线
    expect(pathD.match(/M/g)).toHaveLength(2);
    expect(pathD).not.toContain('L');
  });

  test('SVG 使用 role="group"，键盘聚焦季度点可直接读出完整数值并显示提示浮层', () => {
    const overview = buildCommunityQuarterlyOverview(SAMPLE_DEALS, '中海天谷时代', '2026');

    act(() => {
      root.render(
        createElement(CommunityQuarterlyChart, {
          communityName: '中海天谷时代',
          mode: 'qoq',
          rows: overview.rows,
          selectedQuarter: null,
          onSelectQuarter: jest.fn(),
          registerColumnRef: jest.fn(),
        })
      );
    });

    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('role')).toBe('group');

    const q2Col = container.querySelector(
      '[role="button"][aria-label^="查看 2026-Q2 环比拆解"]'
    ) as SVGGElement | null;
    expect(q2Col).not.toBeNull();
    const label = q2Col?.getAttribute('aria-label') ?? '';
    expect(label).toContain('18,132');
    expect(label).toContain('−1.8%');
    expect(label).toContain('+0.6%');
    expect(label).toContain('−2.4%');

    act(() => {
      q2Col?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    const tip = container.querySelector('.re-q-hover-tip');
    expect(tip).not.toBeNull();
    expect(tip?.textContent).toContain('18,132 元/㎡');
    expect(tip?.textContent).toContain('−1.8%');
  });

  test('下钻公式在元值或百分比出现独立取整差时展示「≈」与取整提示，精确闭合时不误报', () => {
    const q2 = decomposeCommunityQuarterPair(SAMPLE_DEALS, '中海天谷时代', '2026-Q2', 'qoq')!;
    const y25q4 = decomposeCommunityQuarterPair(SAMPLE_DEALS, '中海天谷时代', '2025-Q4', 'qoq')!;

    act(() => {
      root.render(createElement(CommunityQuarterlyDrilldown, { detail: q2, onBack: jest.fn() }));
    });
    expect(container.querySelector('.re-q-rounding-hint')).toBeNull();
    expect(container.querySelector('.re-q-eq-op')?.textContent).toBe('=');

    act(() => {
      root.render(
        createElement(CommunityQuarterlyDrilldown, { detail: y25q4, onBack: jest.fn() })
      );
    });
    expect(container.querySelector('.re-q-eq-op')?.textContent).toBe('≈');
    expect(container.querySelector('.re-q-rounding-hint')?.textContent).toContain('独立四舍五入');
  });

  test('切到目标口径无数据时清除选中态，切回原口径不会自动重开已消失的下钻', () => {
    // 只有 2025-Q2 同比存在，2026-Q3 仅环比有数据、无去年同季 2025-Q3 数据
    const partialDeals = SAMPLE_DEALS.filter(d => !d.deal_date.startsWith('2025-07') && !d.deal_date.startsWith('2025-08') && !d.deal_date.startsWith('2025-09'));

    act(() => {
      root.render(
        createElement(CommunityQuarterlyCard, {
          communityDeals: partialDeals,
          estates: ['中海天谷时代'],
          selectedCommunity: '中海天谷时代',
          onSelectCommunity: jest.fn(),
        })
      );
    });

    const q3Col = container.querySelector(
      '[role="button"][aria-label^="查看 2026-Q3 环比拆解"]'
    ) as SVGGElement | null;
    expect(q3Col).not.toBeNull();

    act(() => {
      q3Col?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container.querySelector('.re-q-drawer')).not.toBeNull();

    const yoyBtn = Array.from(container.querySelectorAll('button')).find(
      b => b.textContent === '同比'
    );
    const qoqBtn = Array.from(container.querySelectorAll('button')).find(
      b => b.textContent === '环比'
    );

    act(() => {
      yoyBtn?.click();
    });
    expect(container.querySelector('.re-q-drawer')).toBeNull();

    // 切回环比：不应复活已经消失的 2026-Q3 下钻
    act(() => {
      qoqBtn?.click();
    });
    expect(container.querySelector('.re-q-drawer')).toBeNull();
  });

  test('同一已获焦季度连续点击两次后再按 Tab，新聚焦季度仍正常显示键盘高亮与数值浮层', () => {
    const overview = buildCommunityQuarterlyOverview(SAMPLE_DEALS, '中海天谷时代', '2026');
    const onSelectQuarter = jest.fn();

    act(() => {
      root.render(
        createElement(CommunityQuarterlyChart, {
          communityName: '中海天谷时代',
          mode: 'qoq',
          rows: overview.rows,
          selectedQuarter: null,
          onSelectQuarter,
          registerColumnRef: jest.fn(),
        })
      );
    });

    const q2Col = container.querySelector(
      '[role="button"][aria-label^="查看 2026-Q2 环比拆解"]'
    ) as SVGGElement | null;
    const q3Col = container.querySelector(
      '[role="button"][aria-label^="查看 2026-Q3 环比拆解"]'
    ) as SVGGElement | null;
    expect(q2Col).not.toBeNull();
    expect(q3Col).not.toBeNull();

    // 第 1 次点击 Q2（触发 pointerdown + focus + click）
    act(() => {
      q2Col?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      q2Col?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      q2Col?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(q2Col?.classList.contains('is-kb-focus')).toBe(false);

    // 第 2 次点击已获焦的 Q2（仅触发 pointerdown + click，不再触发 focus）
    act(() => {
      q2Col?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      q2Col?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // 接着按 Tab 切到相邻的 Q3
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      q3Col?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(q3Col?.classList.contains('is-kb-focus')).toBe(true);
    const tip = container.querySelector('.re-q-hover-tip');
    expect(tip).not.toBeNull();
    expect(tip?.textContent).toContain('2026-Q3');
  });

  test('触屏轻点派发兼容 mousemove 后不残留悬浮浮层，且正常展开下方明细', () => {
    act(() => {
      root.render(
        createElement(CommunityQuarterlyCard, {
          communityDeals: SAMPLE_DEALS,
          estates: ['中海天谷时代'],
          selectedCommunity: '中海天谷时代',
          onSelectCommunity: jest.fn(),
        })
      );
    });

    const q2Col = container.querySelector(
      '[role="button"][aria-label^="查看 2026-Q2 环比拆解"]'
    ) as SVGGElement | null;
    expect(q2Col).not.toBeNull();

    const makeTouchPointerEvent = (type: string) => {
      const ev = new Event(type, { bubbles: true });
      Object.defineProperty(ev, 'pointerType', { value: 'touch' });
      return ev;
    };

    // 复现 Chromium 触屏轻点事件序：pointerdown(touch) → pointermove(touch) → pointerup(touch) → mousemove → focusin → click
    act(() => {
      q2Col?.dispatchEvent(makeTouchPointerEvent('pointerdown'));
      q2Col?.dispatchEvent(makeTouchPointerEvent('pointermove'));
      q2Col?.dispatchEvent(makeTouchPointerEvent('pointerup'));
      q2Col?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 120, clientY: 160 }));
      q2Col?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      q2Col?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(container.querySelector('.re-q-drawer')).not.toBeNull();
    expect(container.querySelector('.re-q-hover-tip')).toBeNull();
  });
});
