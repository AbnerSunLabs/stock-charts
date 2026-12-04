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
function medicalHoldings(names?: readonly string[]): IndexTopHoldings {
  const weights = [14.04, 11.02, 7, 5.55, 4.96, 3.52, 3.03, 2.92, 2.76, 2.57];
  return {
    indexCode: '399989.SZ',
    source: 'csindex',
    asOf: '2026-12-03',
    top10Sum: 57.37,
    items: weights.map((weight, index) => ({
      rank: index + 1,
      code: `60000${index}`,
      name: names?.[index] ?? `股票${index + 1}`,
      weight,
      industry: '医疗',
    })),
  };
}
const HOLDINGS = medicalHoldings();

/** 把指针从区块外面（body）移到节点上 / 从节点移回 body。 */
function pointerTo(node: Element | null, type: 'over' | 'out') {
  node?.dispatchEvent(
    new MouseEvent(`pointer${type}`, { bubbles: true, relatedTarget: document.body })
  );
}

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
    jest
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        // 图例里的名称按四个汉字算宽，其余元素按整栏宽
        const width = this.tagName.toLowerCase() === 'span' ? 56 : 640;
        return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: 420, width, height: 420, toJSON: () => ({}) };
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
      for (let tick = 0; tick < 6; tick += 1) await Promise.resolve();
    });
  }

  const block = () => container.querySelector<HTMLElement>('section[aria-label="前十大持仓"]');
  const body = () => container.querySelector<HTMLElement>('.holdings-body');
  const tip = () => container.querySelector<HTMLElement>('.holdings-tip');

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
    // 写的是数据截至日，不是「更新时间」：补录、假期延后时两者不是一天
    expect(container.querySelector('.holdings-card-sub')?.textContent).toBe(
      '三只合计 32.06%，数据截至 2026/12/03'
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

  it('量不到宽度时先按「画外侧标签」排：图例不显示占比，不会把它旁边的图那一栏挤窄', async () => {
    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(0);

    await settle();

    expect(body()?.dataset.callouts).toBe('true');
  });

  it.each(['HSI.HI', 'HSHCI.HI', 'SPX.OTH', 'USDCNH.OTH'])(
    '%s 不在持仓名单里：不发请求，接口出错也不出区块',
    async (code) => {
      mockedFetch.mockRejectedValue(new Error('PostgrestError'));

      await settle(code);

      expect(mockedFetch).not.toHaveBeenCalled();
      expect(block()).toBeNull();
    }
  );

  it('库里没有这只指数的行时什么都不显示', async () => {
    mockedFetch.mockResolvedValue(null);

    await settle('000905.SH');

    expect(mockedFetch).toHaveBeenCalledWith(expect.anything(), '000905.SH');
    expect(block()).toBeNull();
  });

  it('首次读取时不占位：还没读到数据前不出读取指示', async () => {
    mockedFetch.mockReturnValue(new Promise(() => undefined));

    await settle('000905.SH');

    expect(block()).toBeNull();
  });

  it('读取出错时在区块里给出重试，重试成功后恢复，不影响页面其他部分', async () => {
    mockedFetch.mockRejectedValueOnce(new Error('PostgrestError'));
    await settle();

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

  it('键盘按了「重新加载」又失败时，焦点交还给新出现的按钮，可以接着试', async () => {
    mockedFetch.mockRejectedValueOnce(new Error('first'));
    await settle();
    const first = container.querySelector<HTMLButtonElement>('.chart-retry');
    await act(async () => {
      first?.focus();
    });
    expect(document.activeElement).toBe(first);

    mockedFetch.mockRejectedValueOnce(new Error('second'));
    await act(async () => {
      first?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      for (let tick = 0; tick < 6; tick += 1) await Promise.resolve();
    });

    const second = container.querySelector<HTMLButtonElement>('.chart-retry');
    expect(second).not.toBe(first);
    expect(document.activeElement).toBe(second);
  });

  it('悬停某个扇区：其余扇区、引导线、外侧文字、图例退后，对应的一行点亮，并出现提示卡', async () => {
    await settle();
    const slice = container.querySelector<SVGPathElement>('.slice[data-key="2"]');

    act(() => {
      pointerTo(slice, 'over');
      slice?.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 300, clientY: 200 }));
    });

    expect(body()?.dataset.active).toBe('2');
    expect(container.querySelectorAll('.slice.is-active')).toHaveLength(1);
    expect(container.querySelectorAll('.leader.is-active')).toHaveLength(1);
    expect(container.querySelectorAll('.callout.is-active')).toHaveLength(1);
    expect(container.querySelectorAll('.callout-pct.is-active')).toHaveLength(1);
    expect(container.querySelector('.holdings-legend li.is-active')?.textContent).toBe('股票211.02%');
    expect(tip()?.dataset.show).toBe('true');
    expect(tip()?.textContent).toBe('股票2权重：11.02%600001 · 医疗');
    expect(tip()?.style.transform).toMatch(/^translate3d\(/);

    act(() => {
      pointerTo(slice, 'out');
    });

    expect(body()?.dataset.active).toBeUndefined();
    expect(container.querySelectorAll('.slice.is-active')).toHaveLength(0);
    expect(tip()?.dataset.show).toBe('false');
  });

  it('键盘聚焦到扇区时同样点亮并出提示卡，离开后复原', async () => {
    await settle();
    const slice = container.querySelector<SVGPathElement>('.slice[data-key="10"]');

    act(() => {
      slice?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });

    expect(body()?.dataset.active).toBe('10');
    expect(tip()?.textContent).toBe('股票10权重：2.57%600009 · 医疗');

    act(() => {
      slice?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });

    expect(body()?.dataset.active).toBeUndefined();
    expect(tip()?.dataset.show).toBe('false');
  });

  it('键盘聚焦与鼠标悬停混用：指针移开后，仍在聚焦的扇区的提示卡回来', async () => {
    await settle();
    const focused = container.querySelector<SVGPathElement>('.slice[data-key="1"]');
    const hovered = container.querySelector<SVGPathElement>('.slice[data-key="2"]');

    act(() => {
      focused?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(tip()?.textContent).toContain('股票1');

    act(() => {
      pointerTo(hovered, 'over');
    });
    expect(body()?.dataset.active).toBe('2');
    expect(tip()?.textContent).toContain('股票2');

    act(() => {
      pointerTo(hovered, 'out');
    });
    // 第 1 个扇区还有焦点：高亮和提示卡回到它
    expect(body()?.dataset.active).toBe('1');
    expect(tip()?.dataset.show).toBe('true');
    expect(tip()?.textContent).toContain('股票1');

    act(() => {
      focused?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(body()?.dataset.active).toBeUndefined();
    expect(tip()?.dataset.show).toBe('false');
  });

  it('键盘聚焦一个扇区时去悬停图例的另一行：高亮换到那一行，提示卡收起，不说两只股票', async () => {
    await settle();
    const focused = container.querySelector<SVGPathElement>('.slice[data-key="1"]');
    const row = container.querySelectorAll<HTMLLIElement>('.holdings-legend li')[3];

    act(() => {
      focused?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(tip()?.dataset.show).toBe('true');

    act(() => {
      pointerTo(row, 'over');
    });
    expect(body()?.dataset.active).toBe('4');
    expect(tip()?.dataset.show).toBe('false');

    act(() => {
      pointerTo(row, 'out');
    });
    expect(body()?.dataset.active).toBe('1');
    expect(tip()?.dataset.show).toBe('true');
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

  describe('分栏', () => {
    /** 让「整块内容」量出来是 bodyWidth，「图那一栏」量出来是 chartWidth。 */
    function stubWidths(bodyWidth: number, chartWidth: number) {
      jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('holdings-body') ? bodyWidth : chartWidth;
      });
    }

    it('区块内容够宽时用三栏；名称一长放不下，就让位成两栏（图例折到图下方）', async () => {
      // 四个汉字的名称占 80px：图以外要 96 + 354 + 80 = 530px，图自己要 560px
      stubWidths(560 + 530, 640);
      await settle();
      expect(body()?.classList.contains('is-squeezed')).toBe(false);

      // 同样的宽度，名称是六个汉字（多 26px）：放不下
      jest
        .spyOn(Element.prototype, 'getBoundingClientRect')
        .mockImplementation(function (this: Element) {
          const width = this.tagName.toLowerCase() === 'span' ? 82 : 640;
          return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: 420, width, height: 420, toJSON: () => ({}) };
        });
      await act(async () => {
        notifyResize();
      });
      expect(body()?.classList.contains('is-squeezed')).toBe(true);
    });

    it('名称很长时，图那一栏不到抬高后的门槛就不画外侧标签，名称不会伸出图外', async () => {
      // 八个汉字的名称：门槛从 560 抬到 612
      mockedFetch.mockResolvedValue(
        medicalHoldings(['中国国际航空股份', '股票2', '股票3', '股票4', '股票5', '股票6', '股票7', '股票8', '股票9', '股票10'])
      );
      stubWidths(2000, 570);
      await settle();
      expect(body()?.dataset.callouts).toBe('false');
      expect(container.querySelectorAll('.holdings-callout')).toHaveLength(0);
    });
  });
});
