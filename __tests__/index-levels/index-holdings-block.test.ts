import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { IndexHoldingsBlock } from '@/components/index-levels/index-holdings-block';
import type { IndexTopHoldings } from '@/lib/market/index-top-holdings';
import { fetchLatestIndexTopHoldings } from '@/lib/supabase/index-holdings-repository';

jest.mock('@/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({}),
}));
jest.mock('@/lib/supabase/index-holdings-repository', () => ({
  fetchLatestIndexTopHoldings: jest.fn(),
}));

const mockedFetch = jest.mocked(fetchLatestIndexTopHoldings);

/** 中证医疗 2026-12-03 的十大权重。 */
const HOLDINGS: IndexTopHoldings = {
  indexCode: '399989.SZ',
  source: 'csindex',
  asOf: '2026-12-03',
  top10Sum: 57.37,
  items: [14.04, 11.02, 7, 5.55, 4.96, 3.52, 3.03, 2.92, 2.76, 2.57].map(
    (weight, index) => ({
      rank: index + 1,
      code: `60000${index}`,
      name: `股票${index + 1}`,
      weight,
      industry: '医疗',
    })
  ),
};

describe('前十大持仓区块', () => {
  let container: HTMLDivElement;
  let root: Root;
  /** 最近一次挂上的尺寸监听回调：测试里改了宽度后手动叫它一次，模拟窗口变化 */
  let notifyResize: () => void;
  const originalResizeObserver = global.ResizeObserver;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    notifyResize = () => undefined;
    global.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) {
        notifyResize = () => callback([], this as unknown as ResizeObserver);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    // 一栏 640px：够宽，会画外侧标签
    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(640);
    jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(420);
    jest.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 640, bottom: 420,
      width: 640, height: 420, toJSON: () => ({}),
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    mockedFetch.mockResolvedValue(HOLDINGS);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    global.ResizeObserver = originalResizeObserver;
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  /** 挂载（或按当前属性重渲染）区块，等读取落定。 */
  async function settle(code = '399989.SZ'): Promise<void> {
    await act(async () => {
      root.render(createElement(IndexHoldingsBlock, { code }));
      for (let tick = 0; tick < 4; tick += 1) await Promise.resolve();
    });
  }

  const block = () => container.querySelector<HTMLElement>('section[aria-label="前十大持仓"]');
  const body = () => container.querySelector<HTMLElement>('.holdings-body');

  it('读到了数据：环形图十一个扇区、十一条图例、最重的三只，并标明来源和数据日', async () => {
    await settle();

    expect(mockedFetch).toHaveBeenCalledWith(expect.anything(), '399989.SZ');
    expect(container.querySelectorAll('.holdings-ring .slice')).toHaveLength(11);
    expect(container.querySelectorAll('.holdings-legend li')).toHaveLength(11);
    const legend = Array.from(container.querySelectorAll('.holdings-legend li'));
    expect(legend[0].textContent).toBe('股票114.04%');
    expect(legend[10].className).toBe('is-other');
    expect(legend[10].textContent).toBe('其他42.63%');
    expect(container.querySelectorAll('.holdings-top li')).toHaveLength(3);
    expect(container.querySelector('.holdings-top li')?.textContent).toBe(
      '股票114.04%600000 · 医疗'
    );
    expect(container.querySelector('.holdings-sub')?.textContent).toBe(
      '中证医疗权重最大的十只成分股，前十合计 57.37%'
    );
    // 日期与本页其他地方一致，用斜杠
    expect(container.querySelector('.holdings-card-sub')?.textContent).toBe(
      '三只合计 32.06%，更新时间 2026/12/03'
    );
    expect(container.querySelector('.holdings-card-source')?.textContent).toBe(
      '来源：中证指数官网'
    );
    expect(container.querySelector('.holdings-ring .ring-title')?.textContent).toBe('中证医疗');
    // 外侧标签排在圆心文字前面：第一个文本是名次第一的名称
    expect(container.querySelector('.holdings-ring text')?.textContent).toBe('股票1');
  });

  it('一栏够宽时每个扇区带外侧标签；不够宽时不画，占比改由图例给出', async () => {
    await settle();
    expect(body()?.dataset.callouts).toBe('true');
    expect(container.querySelectorAll('.holdings-callout')).toHaveLength(11);

    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(320);
    await act(async () => {
      notifyResize();
    });

    expect(body()?.dataset.callouts).toBe('false');
    expect(container.querySelectorAll('.holdings-callout')).toHaveLength(0);
    // 图例仍在，带占比
    expect(container.querySelectorAll('.holdings-legend li .pct')).toHaveLength(11);
  });

  it('库里没有这只指数的持仓时什么都不显示', async () => {
    mockedFetch.mockResolvedValue(null);

    await settle('HSI.HI');

    expect(block()).toBeNull();
  });

  it('首次读取时不占位：没有持仓的指数不会先闪一下读取指示', async () => {
    mockedFetch.mockReturnValue(new Promise(() => undefined));

    await settle('HSI.HI');

    expect(block()).toBeNull();
  });

  it('读取出错时在区块里给出重试，重试成功后恢复，不影响页面其他部分', async () => {
    mockedFetch.mockRejectedValueOnce(new Error('PostgrestError'));
    await settle();

    expect(block()).not.toBeNull();
    expect(block()?.textContent).toContain('持仓暂时无法读取');
    const retry = container.querySelector<HTMLButtonElement>('.chart-retry');
    expect(retry?.textContent).toBe('重新加载');

    await act(async () => {
      retry?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      for (let tick = 0; tick < 6; tick += 1) await Promise.resolve();
    });

    expect(mockedFetch).toHaveBeenCalledTimes(2);
    expect(container.querySelectorAll('.holdings-ring .slice')).toHaveLength(11);
  });

  it('悬停某个扇区：其余扇区、引导线、图例退后，对应的一行点亮，并出现提示卡', async () => {
    await settle();
    const slice = container.querySelector<SVGPathElement>('.slice[data-key="2"]');

    act(() => {
      // 指针从区块外面（body）移到扇区上
      slice?.dispatchEvent(
        new MouseEvent('pointerover', { bubbles: true, relatedTarget: document.body })
      );
      slice?.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 300, clientY: 200 }));
    });

    expect(body()?.dataset.active).toBe('2');
    expect(container.querySelectorAll('.slice.is-active')).toHaveLength(1);
    expect(container.querySelectorAll('.leader.is-active')).toHaveLength(1);
    expect(container.querySelectorAll('.callout.is-active')).toHaveLength(1);
    expect(container.querySelectorAll('.callout-pct.is-active')).toHaveLength(1);
    expect(container.querySelector('.holdings-legend li.is-active')?.textContent).toBe('股票211.02%');
    const tip = container.querySelector<HTMLElement>('.holdings-tip');
    expect(tip?.dataset.show).toBe('true');
    expect(tip?.textContent).toBe('股票2权重：11.02%600001 · 医疗');
    expect(tip?.style.transform).toMatch(/^translate3d\(/);

    act(() => {
      slice?.dispatchEvent(
        new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body })
      );
    });

    expect(body()?.dataset.active).toBeUndefined();
    expect(container.querySelectorAll('.slice.is-active')).toHaveLength(0);
    expect(container.querySelector<HTMLElement>('.holdings-tip')?.dataset.show).toBe('false');
  });

  it('键盘聚焦到扇区时同样点亮并出提示卡，离开后复原', async () => {
    await settle();
    const slice = container.querySelector<SVGPathElement>('.slice[data-key="10"]');

    act(() => {
      slice?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });

    expect(body()?.dataset.active).toBe('10');
    expect(container.querySelector<HTMLElement>('.holdings-tip')?.textContent).toBe('股票10权重：2.57%600009 · 医疗');

    act(() => {
      slice?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });

    expect(body()?.dataset.active).toBeUndefined();
    expect(container.querySelector<HTMLElement>('.holdings-tip')?.dataset.show).toBe('false');
  });

  it('换到另一只指数后换成新指数的持仓，不残留上一只的内容', async () => {
    await settle('399989.SZ');
    mockedFetch.mockResolvedValue({
      ...HOLDINGS,
      indexCode: '399006.SZ',
      source: 'cnindex',
      asOf: '2026-12-02',
    });

    await settle('399006.SZ');

    expect(container.querySelector('.holdings-card-source')?.textContent).toBe('来源：国证指数官网');
    expect(container.querySelector('.holdings-card-sub')?.textContent).toContain('2026/12/02');
  });
});
