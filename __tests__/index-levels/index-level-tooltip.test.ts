import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { IndexLevelChart } from '@/components/index-levels/index-level-chart';
import { A500_LINK_TRADES } from '@/lib/index-levels/a500-link-trades';
import { filterCloseSpan, type CloseSpan } from '@/lib/index-levels/close-series';
import { MEDIA_ETF_TRADES } from '@/lib/index-levels/media-etf-trades';

const POINTS = [
  { tradeDate: '2010-01-05', close: 100, peTtm: 10 },
  { tradeDate: '2016-01-05', close: 200, peTtm: 20 },
  { tradeDate: '2021-01-05', close: 80, peTtm: 30 },
  { tradeDate: '2026-01-05', close: 120, peTtm: 15 },
];

describe('指数悬停', () => {
  let container: HTMLDivElement;
  let root: Root;
  const originalResizeObserver = global.ResizeObserver;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    global.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
    jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(420);
    jest.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 420,
      width: 1000, height: 420, toJSON: () => ({}),
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    global.ResizeObserver = originalResizeObserver;
    jest.restoreAllMocks();
  });

  function hoverLatest(): HTMLElement {
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    act(() => {
      for (const type of ['mousemove', 'pointermove']) {
        svg!.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 943, clientY: 240 }));
      }
    });
    // tooltip 常驻挂载，显隐走 data-show 属性淡显（不再切换 .show 类）
    const tip = container.querySelector<HTMLElement>('.tip[data-show="true"]');
    expect(tip).not.toBeNull();
    return tip!;
  }

  it('市盈率缺失时仍画收盘线，图例标注暂无市盈率', () => {
    const closes = POINTS.map(({ tradeDate, close }) => ({ tradeDate, close }));
    act(() => root.render(createElement(IndexLevelChart, {
      name: '中证传媒', code: '399971.SZ', points: closes, phase: 'ready',
      hasPeSeries: true, peMissing: true,
    })));

    expect(container.querySelector('.chart-error')).toBeNull();
    expect(container.querySelector('svg.chart')).not.toBeNull();
    expect(container.querySelector('.pe-line')).toBeNull();
    expect(container.textContent).toContain('暂无市盈率');
  });

  it('加载失败时显示错误说明，不绘制只有点位的折线', () => {
    act(() => root.render(createElement(IndexLevelChart, {
      name: '中证传媒', code: '399971.SZ', points: POINTS,
      phase: 'error', errorLabel: '点位或市盈率暂时读不出来',
    })));

    expect(container.querySelector('.chart-error')?.textContent).toBe('点位或市盈率暂时读不出来');
    expect(container.querySelector('svg.chart')).toBeNull();
  });

  it('加载态显示正在读取收盘的占位，出错态带「重新加载」按钮并回调重试', () => {
    act(() => root.render(createElement(IndexLevelChart, {
      name: '中证传媒', code: '399971.SZ', points: [], phase: 'loading',
    })));
    expect(container.querySelector('.chart-loading')).not.toBeNull();
    expect(container.textContent).toContain('正在读取收盘');
    expect(container.querySelector('svg.chart')).toBeNull();

    const onRetry = jest.fn();
    act(() => root.render(createElement(IndexLevelChart, {
      name: '中证传媒', code: '399971.SZ', points: [], phase: 'error',
      errorLabel: '点位或市盈率暂时读不出来', onRetry,
    })));
    expect(container.querySelector('.chart-error')?.getAttribute('role')).toBe('status');
    const retry = container.querySelector<HTMLButtonElement>('.chart-retry');
    expect(retry?.textContent).toBe('重新加载');
    act(() => retry!.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('点击时间胶囊后，累计涨跌显示实际基准日期和对应数值', () => {
    act(() => root.render(createElement(IndexLevelChart, {
      name: '中证传媒', code: '399971.SZ', points: POINTS, peHistory: POINTS, phase: 'ready',
    })));
    const cases = [
      { tab: '近 5 年', label: '自 2021/01/05 以来累计涨跌', change: '+50.00%' },
      { tab: '近 10 年', label: '自 2016/01/05 以来累计涨跌', change: '-40.00%' },
      { tab: '有记录以来', label: '自 2010/01/05 以来累计涨跌', change: '+20.00%' },
    ];
    for (const item of cases) {
      const button = Array.from(container.querySelectorAll('button')).find(node => node.textContent === item.tab);
      act(() => button!.click());
      const tip = hoverLatest();
      expect(tip.textContent).toContain(item.label);
      expect(tip.textContent).toContain(item.change);
      expect(tip.textContent).toContain('历史分位： 50.00%');
      expect(tip.textContent).toContain('市盈率 5 年均值： 22.50');
    }
  });

  it.each<CloseSpan>(['5', '10', 'all'])(
    '页面传入已切片的 %s 范围时，悬停使用同一时间文案',
    span => {
      act(() => root.render(createElement(IndexLevelChart, {
        bare: true, presliced: true, name: '中证传媒', code: '399971.SZ',
        points: filterCloseSpan(POINTS, span), peHistory: POINTS, phase: 'ready', span,
      })));
      const tip = hoverLatest();
      const baseDate = span === 'all' ? '2010/01/05' : span === '10' ? '2016/01/05' : '2021/01/05';
      expect(tip.textContent).toContain(`自 ${baseDate} 以来累计涨跌`);
    },
  );

  it('近五年只用所选区间最高点，忽略窗口外更早的高点', () => {
    act(() => root.render(createElement(IndexLevelChart, {
      bare: true, presliced: true, name: '中证传媒', code: '399971.SZ',
      points: filterCloseSpan(POINTS, '5'),
      phase: 'ready', span: '5',
    })));

    const tip = hoverLatest();
    expect(tip.textContent).toContain('距离最高点（2026/01/05）：0.00%');
  });

  it('悬停区间早期日期时，仍以整个所选区间的最高点为基准', () => {
    act(() => root.render(createElement(IndexLevelChart, {
      bare: true, presliced: true, name: '中证传媒', code: '399971.SZ',
      points: filterCloseSpan(POINTS, '5'), phase: 'ready', span: '5',
    })));
    const svg = container.querySelector('svg')!;
    act(() => svg.dispatchEvent(new MouseEvent('pointermove', {
      bubbles: true, clientX: 53, clientY: 240,
    })));

    expect(container.querySelector('.tip[data-show="true"]')?.textContent)
      .toContain('距离最高点（2026/01/05）：-33.33%');
  });

  it('悬停在区间中途时，明确显示区间起点而非完整五年收益', () => {
    act(() => root.render(createElement(IndexLevelChart, {
      name: '中证传媒', code: '399971.SZ', phase: 'ready',
      points: [
        { tradeDate: '2021-01-05', close: 80 },
        { tradeDate: '2023-01-05', close: 100 },
        { tradeDate: '2026-01-05', close: 120 },
      ],
    })));
    const svg = container.querySelector('svg')!;
    act(() => svg.dispatchEvent(new MouseEvent('pointermove', {
      bubbles: true, clientX: 408, clientY: 240,
    })));
    const tip = container.querySelector<HTMLElement>('.tip[data-show="true"]')!;
    expect(tip.textContent).toContain('2023/01/05');
    expect(tip.textContent).toContain('自 2021/01/05 以来累计涨跌');
    expect(tip.textContent).toContain('+25.00%');
  });

  it('缩放后累计涨跌仍以所选范围的首个交易日为基准', () => {
    const points = Array.from({ length: 20 }, (_, index) => ({
      tradeDate: `${2007 + index}-01-05`, close: 100 + index,
    }));
    act(() => root.render(createElement(IndexLevelChart, {
      name: '中证传媒', code: '399971.SZ', points, phase: 'ready', span: 'all',
    })));
    const hoverLastPoint = () => {
      act(() => container.querySelector('svg')!.dispatchEvent(new MouseEvent('pointermove', {
        bubbles: true, clientX: 975, clientY: 240,
      })));
      return container.querySelector<HTMLElement>('.tip[data-show="true"]')!;
    };
    expect(hoverLastPoint().textContent).toContain('自 2007/01/05 以来累计涨跌：+19.00%');
    act(() => container.querySelector('svg')!.dispatchEvent(new WheelEvent('wheel', {
      bubbles: true, cancelable: true, clientX: 943, deltaY: -100,
    })));
    expect(hoverLastPoint().textContent).toContain('自 2007/01/05 以来累计涨跌：+19.00%');
  });

  it('缩放隐藏区间最高点后，距离最高点仍使用整个所选区间', () => {
    const points = Array.from({ length: 20 }, (_, index) => ({
      tradeDate: `${2007 + index}-01-05`, close: 200 - index * 5,
    }));
    act(() => root.render(createElement(IndexLevelChart, {
      name: '中证传媒', code: '399971.SZ', points, phase: 'ready', span: 'all',
    })));
    const svg = container.querySelector('svg')!;
    act(() => svg.dispatchEvent(new WheelEvent('wheel', {
      bubbles: true, cancelable: true, clientX: 943, deltaY: -100,
    })));
    act(() => svg.dispatchEvent(new MouseEvent('pointermove', {
      bubbles: true, clientX: 975, clientY: 240,
    })));

    expect(container.querySelector('.tip[data-show="true"]')?.textContent)
      .toContain('距离最高点（2007/01/05）：-47.50%');
  });

  it('隐藏市盈率后仍保留当前时间范围的收盘提示', () => {
    act(() => root.render(createElement(IndexLevelChart, {
      name: '中证传媒', code: '399971.SZ', points: POINTS, peHistory: POINTS, phase: 'ready',
    })));
    const button = Array.from(container.querySelectorAll('button')).find(node => node.textContent?.trim() === '市盈率');
    act(() => button!.click());
    const tip = hoverLatest();
    expect(tip.textContent).toContain('自 2021/01/05 以来累计涨跌');
    expect(tip.textContent).not.toContain('历史分位');
  });

  it('触屏点选后保留日期提示，切换时间范围时清除旧提示', () => {
    act(() => root.render(createElement(IndexLevelChart, {
      name: '中证传媒', code: '399971.SZ', points: POINTS, peHistory: POINTS, phase: 'ready',
    })));
    const svg = container.querySelector('svg')!;
    act(() => {
      for (const type of ['pointerdown', 'pointerout']) {
        const event = new MouseEvent(type, { bubbles: true, clientX: 943, clientY: 240 });
        Object.defineProperty(event, 'pointerType', { value: 'touch' });
        svg.dispatchEvent(event);
      }
    });
    expect(container.querySelector('.tip[data-show="true"]')?.textContent).toContain('2026/01/05');
    expect(svg.classList.contains('dragging')).toBe(false);
    const button = Array.from(container.querySelectorAll('button')).find(node => node.textContent === '近 10 年');
    act(() => button!.click());
    // 提示卡常驻挂载：切换范围后收起（data-show=false）且旧内容同步卸载
    expect(container.querySelector('.tip[data-show="true"]')).toBeNull();
    expect(container.querySelector('.tip')).not.toBeNull();
    expect(container.querySelector('.tip')?.textContent).not.toContain('2026/01/05');
  });

  it('ETF 悬停保留成交价精度和买点说明', () => {
    act(() => root.render(createElement(IndexLevelChart, {
      name: '传媒ETF', code: '512980', phase: 'ready', priceDigits: 3,
      points: [
        { tradeDate: '2020-12-15', close: 0.95 },
        { tradeDate: '2020-12-16', close: 0.945 },
      ],
      marks: MEDIA_ETF_TRADES,
    })));
    const tip = hoverLatest();
    expect(tip.textContent).toContain('自 2020/12/15 以来累计涨跌');
    expect(tip.textContent).toContain('0.945');
    expect(tip.textContent).toContain('买入 B');
    expect(tip.textContent).toContain('24.82 倍');
    expect(tip.textContent).toContain('首笔');
  });

  it('切换指数后不沿用上一只指数的触屏提示', () => {
    const props = { name: '中证传媒', code: '399971.SZ', points: POINTS, peHistory: POINTS, phase: 'ready' as const };
    act(() => root.render(createElement(IndexLevelChart, props)));
    const event = new MouseEvent('pointerdown', { bubbles: true, clientX: 943, clientY: 240 });
    Object.defineProperty(event, 'pointerType', { value: 'touch' });
    act(() => container.querySelector('svg')!.dispatchEvent(event));
    expect(container.querySelector('.tip[data-show="true"]')).not.toBeNull();
    act(() => root.render(createElement(IndexLevelChart, {
      ...props, name: '沪深300', code: '000300.SH', phase: 'loading', points: [],
    })));
    act(() => root.render(createElement(IndexLevelChart, {
      ...props, name: '沪深300', code: '000300.SH',
    })));
    // 提示卡常驻挂载，但不得沿用上一只指数的触屏提示
    expect(container.querySelector('.tip[data-show="true"]')).toBeNull();
    expect(container.querySelector('.tip')?.textContent).not.toContain('2026/01/05');
  });

  it('完整提示高于手机图表时向上展开，卡片底部保持可见', () => {
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(272);
    jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(363);
    jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(352);
    jest.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 321, left: 0, top: 321, right: 1000, bottom: 673,
      width: 1000, height: 352, toJSON: () => ({}),
    });
    act(() => root.render(createElement(IndexLevelChart, {
      name: '中证传媒', code: '399971.SZ', points: POINTS, peHistory: POINTS, phase: 'ready',
    })));
    const tip = hoverLatest();
    // 定位统一走 transform: translate3d（绘制前一次落位），不再写 left/top
    expect(tip.style.left).toBe('');
    expect(tip.style.top).toBe('');
    const placed = /translate3d\(([-\d.]+)px, ([-\d.]+)px, 0\)/.exec(tip.style.transform);
    expect(placed).not.toBeNull();
    const top = Number.parseFloat(placed![2]);
    expect(321 + top).toBeGreaterThanOrEqual(0);
    expect(top + tip.offsetHeight).toBeLessThanOrEqual(352);
    expect(321 + top + tip.offsetHeight).toBeLessThanOrEqual(window.innerHeight);
  });

  it('022424 滚轮缩放或窗口截断到 12 月 11 日时，12 月 14 日买点消失且不会吸附到 12 月 11 日悬停卡', () => {
    const fullFundPoints = [
      { tradeDate: '2026-11-16', close: 1.0241 },
      { tradeDate: '2026-11-18', close: 1.0220 },
      { tradeDate: '2026-11-19', close: 1.0250 },
      { tradeDate: '2026-11-20', close: 1.0210 },
      { tradeDate: '2026-11-23', close: 1.0180 },
      { tradeDate: '2026-11-24', close: 1.0136 },
      { tradeDate: '2026-11-25', close: 0.9927 },
      { tradeDate: '2026-11-26', close: 0.9919 },
      { tradeDate: '2026-11-27', close: 1.0408 },
      { tradeDate: '2026-11-30', close: 1.0609 },
      { tradeDate: '2026-12-01', close: 1.0522 },
      { tradeDate: '2026-12-03', close: 1.0512 },
      { tradeDate: '2026-12-07', close: 1.0290 },
      { tradeDate: '2026-12-09', close: 1.0342 },
      { tradeDate: '2026-12-11', close: 1.0319 },
      { tradeDate: '2026-12-14', close: 1.0349 },
    ];

    act(() => root.render(createElement(IndexLevelChart, {
      bare: true,
      presliced: true,
      name: '广发中证A500ETF联接A',
      code: '022424',
      points: fullFundPoints,
      fullPoints: fullFundPoints,
      phase: 'ready',
      span: '5',
      marks: A500_LINK_TRADES,
      priceDigits: 4,
    })));

    expect(container.querySelectorAll('.trade-mark')).toHaveLength(2);
    const initialTip = hoverLatest();
    expect(initialTip.textContent).toContain('2026/12/14');
    expect(initialTip.textContent).toContain('买入 B');
    expect(initialTip.textContent).toContain('1.0349');

    // Ctrl + 滚轮向左侧锚点放大一档（16 -> MIN_WINDOW 15），可见窗口右端正好停在 2026-12-11
    const svg = container.querySelector('svg')!;
    act(() => {
      svg.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          ctrlKey: true,
          clientX: 0,
          deltaY: -100,
        })
      );
    });

    expect(container.querySelectorAll('.trade-mark')).toHaveLength(1);
    const zoomedTip = hoverLatest();
    expect(zoomedTip.textContent).toContain('2026/12/11');
    expect(zoomedTip.textContent).not.toContain('买入 B');
    expect(zoomedTip.textContent).not.toContain('1.0349');

    // 父级 sliceSpan 截止到 2026-12-11 时同样只剩 11-16 一笔买点，不把 12-14 贴到 12-11
    act(() => root.render(createElement(IndexLevelChart, {
      bare: true,
      presliced: true,
      name: '广发中证A500ETF联接A',
      code: '022424',
      points: fullFundPoints.slice(0, -1),
      fullPoints: fullFundPoints,
      phase: 'ready',
      span: '5',
      marks: A500_LINK_TRADES,
      priceDigits: 4,
    })));
    expect(container.querySelectorAll('.trade-mark')).toHaveLength(1);
    const slicedTip = hoverLatest();
    expect(slicedTip.textContent).toContain('2026/12/11');
    expect(slicedTip.textContent).not.toContain('买入 B');
    expect(slicedTip.textContent).not.toContain('1.0349');
  });
});
