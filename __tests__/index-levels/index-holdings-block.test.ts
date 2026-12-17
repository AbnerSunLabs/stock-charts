import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { IndexHoldingsBlock } from '@/components/index-levels/index-holdings-block';
import { layoutHoldingsRing, toHoldingsSlices } from '@/lib/index-levels/holdings-ring';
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

/**
 * 图这么宽时，键盘聚焦第一个扇区的提示卡该停的位置：扇区中心往右 16px，上下收在图内（测试里图高 420）。
 * 图在页面上的外框默认和视口框一样大；比视口框窄时（320px 的手机屏）浏览器会等比缩小、居中留白，照这个规则算。
 */
function restingTipTransform(
  width: number,
  frame: { width: number; height: number } = { width, height: 420 }
): string {
  const layout = layoutHoldingsRing(toHoldingsSlices(HOLDINGS), width);
  const [anchorX, anchorY] = layout.segments[0].anchor;
  const scale = Math.min(frame.width / layout.width, frame.height / layout.height);
  const x = (frame.width - layout.width * scale) / 2 + anchorX * scale;
  const y = (frame.height - layout.height * scale) / 2 + anchorY * scale;
  return `translate3d(${x + 16}px, ${Math.min(Math.max(8, y), 420 - 8)}px, 0)`;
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

  /** 让接下来的一次读取停在半路，直到测试调用返回的函数让它失败。 */
  function holdNextLoad(): (reason: Error) => Promise<void> {
    let rejectPending: (reason: Error) => void = () => undefined;
    mockedFetch.mockReturnValueOnce(
      new Promise<IndexTopHoldings | null>((_resolve, reject) => {
        rejectPending = reject;
      })
    );
    return async (reason: Error) => {
      await act(async () => {
        rejectPending(reason);
        for (let tick = 0; tick < 6; tick += 1) await Promise.resolve();
      });
    };
  }

  /** 挂一个区块外面的控件并让焦点停在它上面，模拟「等待期间用户把焦点挪去了别处」。 */
  async function focusElsewhere(): Promise<HTMLButtonElement> {
    const elsewhere = document.createElement('button');
    elsewhere.textContent = '别处的控件';
    document.body.appendChild(elsewhere);
    await act(async () => {
      elsewhere.focus();
    });
    return elsewhere;
  }

  const clickRetry = async () => {
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.chart-retry')?.click();
      for (let tick = 0; tick < 6; tick += 1) await Promise.resolve();
    });
  };

  it('等待重试期间焦点挪到了别处（比如打开了菜单）：再次失败时不把焦点抢回来', async () => {
    mockedFetch.mockRejectedValueOnce(new Error('first'));
    await settle();
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.chart-retry')?.focus();
    });
    // 这次重试停在半路
    const failRetry = holdNextLoad();
    await clickRetry();
    expect(block()?.textContent).toContain('正在读取持仓');
    const elsewhere = await focusElsewhere();

    await failRetry(new Error('second'));

    // 新的「重新加载」出来了，焦点还留在别处
    expect(container.querySelector('.chart-retry')).not.toBeNull();
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });

  it('A 指数的重试还没返回时切到 B 指数：B 的首次读取不占位，B 读失败也不抢焦点', async () => {
    mockedFetch.mockRejectedValueOnce(new Error('first'));
    await settle('399989.SZ');
    // 中证医疗的重试停在半路，一直到这个用例结束都不返回
    holdNextLoad();
    await clickRetry();
    expect(block()?.textContent).toContain('正在读取持仓');

    // 切到中证500：它的首次读取也还没返回，不该出现读取指示
    const failFirstLoadOfB = holdNextLoad();
    await settle('000905.SH');
    expect(block()).toBeNull();

    // 中证500 的首次读取失败了。这时候焦点是空的（上一个按钮卸载时丢的）：
    // 只要把焦点拉到新的「重新加载」上，就说明 A 的重试标记漏给了 B
    expect(document.activeElement).toBe(document.body);
    await failFirstLoadOfB(new Error('B failed'));
    expect(block()?.textContent).toContain('持仓暂时无法读取');
    expect(document.activeElement).toBe(document.body);
  });

  it('A 的重试没返回时切到 B、再快速切回 A：A 新的一轮读取是首次读取，不占位，失败了也不抢焦点', async () => {
    mockedFetch.mockRejectedValueOnce(new Error('first'));
    await settle('399989.SZ');
    // 中证医疗的重试停在半路，一直到这个用例结束都不返回
    holdNextLoad();
    await clickRetry();
    expect(block()?.textContent).toContain('正在读取持仓');

    // 切到中证500，它的首次读取也停在半路
    holdNextLoad();
    await settle('000905.SH');
    expect(block()).toBeNull();

    // 又切回中证医疗：阶段一直停在读取中，上一次的重试标记还在。新一轮是首次读取，不该出现读取指示
    const failReloadOfA = holdNextLoad();
    await settle('399989.SZ');
    expect(block()).toBeNull();

    // 这一轮失败了：不抢焦点
    expect(document.activeElement).toBe(document.body);
    await failReloadOfA(new Error('A again'));
    expect(block()?.textContent).toContain('持仓暂时无法读取');
    expect(document.activeElement).toBe(document.body);

    // 用户自己按了「重新加载」又失败：焦点照常交还给新按钮
    const failRetry = holdNextLoad();
    await clickRetry();
    await failRetry(new Error('A third'));
    expect(document.activeElement).toBe(container.querySelector('.chart-retry'));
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

  it('键盘聚焦与鼠标悬停混用：指针移开后，仍在聚焦的扇区的提示卡回来，位置也回到它的中心', async () => {
    await settle();
    const focused = container.querySelector<SVGPathElement>('.slice[data-key="1"]');
    const hovered = container.querySelector<SVGPathElement>('.slice[data-key="2"]');

    act(() => {
      focused?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    const resting = tip()?.style.transform;
    expect(tip()?.textContent).toContain('股票1');
    // 停在第 1 个扇区的中心
    expect(resting).toBe(restingTipTransform(640));

    act(() => {
      pointerTo(hovered, 'over');
    });
    expect(body()?.dataset.active).toBe('2');
    expect(tip()?.textContent).toContain('股票2');
    const hoveredAt = tip()?.style.transform;
    expect(hoveredAt).not.toBe(resting);

    act(() => {
      pointerTo(hovered, 'out');
    });
    // 第 1 个扇区还有焦点：高亮和提示卡回到它
    expect(body()?.dataset.active).toBe('1');
    expect(tip()?.dataset.show).toBe('true');
    expect(tip()?.textContent).toContain('股票1');
    // 位置也回到第 1 个扇区的中心，不是停在最后悬停的第 2 个扇区那里
    expect(tip()?.style.transform).toBe(resting);

    act(() => {
      focused?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(body()?.dataset.active).toBeUndefined();
    expect(tip()?.dataset.show).toBe('false');
  });

  it('提示卡收起后，等淡出结束就把位置清掉：看不见的卡片不会带着旧坐标把页面撑宽', async () => {
    jest.useFakeTimers();
    try {
      await settle();
      const slice = container.querySelector<SVGPathElement>('.slice[data-key="2"]');
      act(() => {
        slice?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      });
      expect(tip()?.style.transform).toMatch(/^translate3d\(/);

      act(() => {
        slice?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      });
      // 淡出的这一小会儿还在原位
      expect(tip()?.dataset.show).toBe('false');
      expect(tip()?.style.transform).toMatch(/^translate3d\(/);

      await act(async () => {
        jest.advanceTimersByTime(130);
      });
      expect(tip()?.style.transform).toBe('');
    } finally {
      jest.useRealTimers();
    }
  });

  it('键盘聚焦着扇区时图变窄：提示卡跟着扇区挪到新图里的位置，不留在旧坐标上', async () => {
    await settle();
    const slice = container.querySelector<SVGPathElement>('.slice[data-key="1"]');
    act(() => {
      slice?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    const before = tip()?.style.transform;
    expect(before).toBe(restingTipTransform(640));

    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360);
    // 图这一栏现在量出来是 360px：图本身的边界框跟着改成 360，和它的视口宽度对得上
    jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const width = this.tagName.toLowerCase() === 'svg' ? 360 : 640;
      return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: 420, width, height: 420, toJSON: () => ({}) };
    });
    await act(async () => {
      notifyResize();
    });

    expect(body()?.dataset.callouts).toBe('false');
    expect(tip()?.dataset.show).toBe('true');
    // 停在新图里这个扇区中心的右侧 16px，不是旧图里的坐标
    const after = restingTipTransform(360);
    expect(after).not.toBe(before);
    expect(tip()?.style.transform).toBe(after);
  });

  it('图比它的视口框还窄时（320px 的手机屏，图 202px）：浏览器把图等比缩小、上下留白，提示卡仍然对准扇区', async () => {
    // 视口框最小 260 宽、高 300；图只有 202px 宽，所以图缩到 202×233、上下各留 33.5px
    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(202);
    jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const width = this.tagName.toLowerCase() === 'svg' ? 202 : 640;
      const height = this.tagName.toLowerCase() === 'svg' ? 300 : 420;
      return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) };
    });

    await settle();
    const slice = container.querySelector<SVGPathElement>('.slice[data-key="1"]');
    act(() => {
      slice?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });

    const expected = restingTipTransform(202, { width: 202, height: 300 });
    // 留白的那 33.5px 算进去了：位置比「只按宽度比例乘」要靠下
    expect(expected).not.toBe(restingTipTransform(202));
    expect(tip()?.style.transform).toBe(expected);
    const top = Number(/,\s*(-?[\d.]+)px/.exec(expected)?.[1]);
    expect(top).toBeGreaterThan(33);
  });

  it('悬停还在、图被缩窄时，提示卡收进新的右边界，不会停在缩窄前的坐标上', async () => {
    await settle();
    const slice = container.querySelector<SVGPathElement>('.slice[data-key="1"]');
    act(() => {
      slice?.dispatchEvent(
        new MouseEvent('pointerover', {
          bubbles: true,
          clientX: 600,
          clientY: 200,
          relatedTarget: document.body,
        })
      );
    });
    expect(tip()?.dataset.show).toBe('true');
    const before = Number(/translate3d\(([-\d.]+)px/.exec(tip()?.style.transform ?? '')?.[1]);
    expect(before).toBeGreaterThan(300);

    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(320);
    await act(async () => {
      notifyResize();
    });

    expect(tip()?.dataset.show).toBe('true');
    const left = Number(/translate3d\(([-\d.]+)px/.exec(tip()?.style.transform ?? '')?.[1]);
    const rightEdge = Math.max(8, 320 - (tip()?.offsetWidth ?? 0) - 8);
    expect(left).toBeLessThanOrEqual(rightEdge + 0.01);
    expect(left).toBeGreaterThanOrEqual(8);
  });

  it('提示卡收起之后图变窄了：马上把位置清掉，不等淡出，看不见的卡片不撑宽页面', async () => {
    jest.useFakeTimers();
    try {
      await settle();
      const slice = container.querySelector<SVGPathElement>('.slice[data-key="2"]');
      act(() => {
        slice?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      });
      act(() => {
        slice?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      });
      expect(tip()?.style.transform).not.toBe('');

      // 淡出还没结束，用户把窗口缩窄了
      jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(320);
      await act(async () => {
        jest.advanceTimersByTime(20);
        notifyResize();
      });

      expect(tip()?.style.transform).toBe('');
    } finally {
      jest.useRealTimers();
    }
  });

  it('系统关了动效时提示卡收起：仍等透明度淡出结束再清位置', async () => {
    jest.useFakeTimers();
    // 测试环境本来没有 matchMedia：临时装一个，报告「用户关掉了动效」
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: () => ({ matches: true }) as unknown as MediaQueryList,
    });
    try {
      await settle();
      const slice = container.querySelector<SVGPathElement>('.slice[data-key="2"]');
      act(() => {
        slice?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      });
      act(() => {
        slice?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      });

      // 减少动态效果仍保留透明度淡出，定位要留到淡出结束，避免卡片中途跳走
      expect(tip()?.style.transform).not.toBe('');
      await act(async () => {
        jest.advanceTimersByTime(120);
      });
      expect(tip()?.style.transform).toBe('');
    } finally {
      Reflect.deleteProperty(window, 'matchMedia');
      jest.useRealTimers();
    }
  });

  it('浏览器没有尺寸观察（旧内核）：窗口大小变了也重量一次，排布跟着变', async () => {
    // 整块内容 1176px、图 800px 时是三栏
    let bodyWidth = 1176;
    jest
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('holdings-body') ? bodyWidth : 800;
      });
    jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const width = this.tagName.toLowerCase() === 'span' ? 56 : 800;
      return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: 420, width, height: 420, toJSON: () => ({}) };
    });
    global.ResizeObserver = undefined as unknown as typeof ResizeObserver;
    await settle();
    expect(body()?.dataset.layout).toBe('three');

    // 窗口缩窄：没有尺寸观察来叫，改由窗口的 resize 事件触发重量
    bodyWidth = 700;
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
    });

    expect(body()?.dataset.layout).toBe('stacked');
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
      indexCode: '399606.SZ',
      source: 'cnindex',
      asOf: '2026-12-02',
    });

    await settle('399606.SZ');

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
      expect(body()?.dataset.layout).toBe('three');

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
      expect(body()?.dataset.layout).toBe('two');
    });

    it('两栏里图那一栏不够画外侧标签时，让图占整行；够的那 1px 之差就回到两栏', async () => {
      // 两栏里图以外要占 372px：内容宽度 931px 时图只有 559px，不够
      stubWidths(931, 559);
      await settle();
      expect(body()?.dataset.layout).toBe('stacked');

      stubWidths(932, 560);
      await act(async () => {
        notifyResize();
      });
      expect(body()?.dataset.layout).toBe('two');
    });

    it('还没量到宽度时按两栏排，和样式的默认排布一致', async () => {
      stubWidths(0, 0);

      await settle();

      expect(body()?.dataset.layout).toBe('two');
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
