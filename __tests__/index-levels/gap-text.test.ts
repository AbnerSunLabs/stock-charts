import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { GapText } from '@/components/index-levels/index-level-tracker';
import type { IndexLevelMark } from '@/lib/index-levels/catalog';
import type { IndexLatestClose } from '@/lib/supabase/index-daily-repository';

const CLOSE: IndexLatestClose = {
  indexCode: '000922.SH',
  tradeDate: '2026-11-27',
  close: 4700,
  previousClose: 4690,
};

/** 单点位指数（如中证红利只有补仓 4650 一档）：收盘高于全部点位，above 恒为 null。 */
const SINGLE_BELOW: IndexLevelMark = { name: '补仓', point: 4650, label: '4650–4750' };

const BELOW: IndexLevelMark = { name: '支撑', point: 4600, label: '4600' };
const ABOVE: IndexLevelMark = { name: '压力', point: 4800, label: '4800' };

describe('页头区间对照行 GapText', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    // 容器挂上模块类名：HelpTooltip 的弹出层容器按 .index-levels 落位
    container = document.createElement('div');
    container.className = 'index-levels';
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function renderGap(props: {
    close: IndexLatestClose | null;
    below: IndexLevelMark | null;
    above: IndexLevelMark | null;
  }): void {
    act(() => root.render(createElement(GapText, props)));
  }

  it('上下两档齐全时显示「介于…与…」，不带问号说明', () => {
    renderGap({ close: CLOSE, below: BELOW, above: ABOVE });
    const gap = container.querySelector('.gap');
    expect(gap?.textContent).toContain('介于');
    expect(gap?.textContent).toContain('支撑 4,600');
    expect(gap?.textContent).toContain('压力 4,800');
    expect(container.querySelector('[aria-label="查看说明"]')).toBeNull();
  });

  it('收盘未就绪时保持「—」占位，不误报「暂无记录区间」', () => {
    renderGap({ close: null, below: null, above: null });
    expect(container.querySelector('.gap')?.textContent).toBe('—');
    expect(container.querySelector('[aria-label="查看说明"]')).toBeNull();
  });

  it('单点位指数缺上档时显示「暂无记录区间」并带问号说明', () => {
    renderGap({ close: CLOSE, below: SINGLE_BELOW, above: null });
    const gap = container.querySelector('.gap');
    expect(gap?.textContent).toContain('暂无记录区间');
    expect(container.querySelector('[aria-label="查看说明"]')).not.toBeNull();
  });

  it('无任何点位（如中证A500）时同样显示「暂无记录区间」并带问号说明', () => {
    renderGap({ close: CLOSE, below: null, above: null });
    expect(container.querySelector('.gap')?.textContent).toContain('暂无记录区间');
    expect(container.querySelector('[aria-label="查看说明"]')).not.toBeNull();
  });

  it('聚焦问号后浮层解释三种给不出区间的成因', async () => {
    renderGap({ close: CLOSE, below: null, above: null });
    const trigger = container.querySelector<HTMLElement>('[aria-label="查看说明"]');
    expect(trigger).not.toBeNull();
    await act(async () => {
      trigger!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      trigger!.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    });
    const popupText = document.body.textContent ?? '';
    expect(popupText).toContain('只记录了单个点位');
    expect(popupText).toContain('高出或低于全部档位');
    expect(popupText).toContain('尚未记录任何点位');
  });
});
