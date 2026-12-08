'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { Spin } from 'antd';

import { useAsyncSeries } from '@/hooks/use-async-series';
import { INDEX_WATCHES } from '@/lib/index-levels/catalog';
import {
  fitsHoldingsColumns,
  fitsHoldingsTwoColumns,
  HOLDINGS_OTHER_KEY,
  holdingsRingCalloutWidth,
  layoutHoldingsRing,
  toHoldingsSlices,
  type HoldingsCallout,
  type HoldingsRingLayout,
  type HoldingsSlice,
} from '@/lib/index-levels/holdings-ring';
import {
  HOLDINGS_SOURCE_NAME,
  hasIndexHoldings,
  type IndexTopHoldings,
} from '@/lib/market/index-top-holdings';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { fetchLatestIndexTopHoldings } from '@/lib/supabase/index-holdings-repository';

const EMPTY_HOLDINGS: IndexTopHoldings | null = null;
const TIP_OFFSET = 16;
const TIP_EDGE = 8;
const TOP_COUNT = 3;
const LONG_NAME_LENGTH = 7;
/** 与 --motion-duration-micro 同值：提示卡淡出用这么久，淡完再清位置 */
const TIP_FADE_MS = 120;

type Point = [number, number];

/** 排版要用的三个实测宽度（像素）。读到 0 表示还没量。 */
interface MeasuredWidths {
  body: number;
  legend: number;
  chart: number;
}

const NOTHING_MEASURED: MeasuredWidths = { body: 0, legend: 0, chart: 0 };

const pctText = (weight: number): string => `${weight.toFixed(2)}%`;
const descOf = (slice: HoldingsSlice): string =>
  [slice.code, slice.industry].filter(Boolean).join(' · ');
const stateClass = (base: string, active: string | null, key: string): string =>
  active === key ? `${base} is-active` : base;
const colorStyle = (color: string): CSSProperties => ({ '--c': color }) as CSSProperties;
const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * 点位跟踪页的「前十大持仓」：读共享表里最新一个数据日的十大权重，
 * 画成环形图、图例和「结构观察」卡片。
 * 不在持仓名单里的指数（恒生、标普、汇率）不发请求；名单里的指数还没有行时也不出这一块。
 */
export function IndexHoldingsBlock({ code }: { code: string }) {
  const supported = hasIndexHoldings(code);
  const { data, phase, reload } = useAsyncSeries<IndexTopHoldings | null>({
    key: code,
    enabled: supported,
    initialValue: EMPTY_HOLDINGS,
    load: () => fetchLatestIndexTopHoldings(createBrowserSupabaseClient(), code),
  });
  // 首次读取不占位（没有持仓的指数不必先闪一下读取指示），手动重试时才显示。
  // 记下是给哪只指数按的重试：等待时切到别的指数，读取指示不会带到新指数的首次读取上
  const [retryCode, setRetryCode] = useState<string | null>(null);
  const [retryOwner, setRetryOwner] = useState(code);
  // 换了指数就把上一只的重试标记清掉。上一只的重试还没返回时切走、再快速切回来，
  // 这一轮是新的首次读取，不该被当成那次重试（占位，失败了还抢焦点）。
  // 用状态记住上一只：渲染被打断丢掉的那一轮改不到状态，不会把这次清理跳过
  if (retryOwner !== code) {
    setRetryOwner(code);
    if (retryCode !== null) setRetryCode(null);
  }
  useEffect(() => {
    if (phase !== 'loading') setRetryCode(null);
  }, [phase]);
  const retry = () => {
    setRetryCode(code);
    reload();
  };

  if (!supported) return null;
  const retrying = phase === 'loading' && retryCode === code;
  const failed = phase === 'error';
  const ready = phase === 'ready' && data != null;
  if (!retrying && !failed && !ready) return null;
  const indexName = INDEX_WATCHES.find((item) => item.code === code)?.name ?? code;
  return (
    <section className="fund-block holdings-block" aria-label="前十大持仓">
      {retrying ? (
        <HoldingsLoading />
      ) : failed ? (
        // 用户按了「重新加载」又失败的，把焦点交还给新出现的按钮，键盘可以接着试
        <HoldingsError onRetry={retry} refocus={retryCode === code} />
      ) : data ? (
        <HoldingsReady indexName={indexName} holdings={data} />
      ) : null}
    </section>
  );
}

function HoldingsLoading() {
  return (
    <div className="holdings-state" role="status">
      <Spin tip="正在读取持仓…">
        <div className="chart-loading-holder" />
      </Spin>
    </div>
  );
}

function HoldingsError({
  onRetry,
  refocus,
}: {
  onRetry: () => void;
  /** 挂载时把焦点放到按钮上：用在「按了重新加载、结果又失败」之后 */
  refocus: boolean;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // 焦点是随上一个按钮卸载丢掉的才交还。等待期间用户把焦点挪去了别处
    // （打开了菜单、切到别的控件）就不抢，否则会把焦点从盖在上面的菜单里拽出来
    if (refocus && document.activeElement === document.body) buttonRef.current?.focus();
  }, [refocus]);

  return (
    <div className="holdings-state" role="status">
      <span>持仓暂时无法读取</span>
      <button ref={buttonRef} type="button" className="chart-retry" onClick={onRetry}>
        重新加载
      </button>
    </div>
  );
}

function HoldingsReady({
  indexName,
  holdings,
}: {
  indexName: string;
  holdings: IndexTopHoldings;
}) {
  const slices = useMemo(() => toHoldingsSlices(holdings), [holdings]);
  const [hover, setHover] = useState<{ key: string; onSlice: boolean } | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  // 指针和键盘各记各的：指针移开不会抹掉仍在聚焦的扇区的提示卡；
  // 悬停图例时高亮换到那一行，提示卡跟着收起（它只跟扇区走），免得高亮和提示卡说的不是同一只
  const hoveringSlice = hover?.onSlice === true;
  // 悬停图例的某一行时提示卡收起（它只跟扇区走）；指针不在任何东西上时，回到仍在聚焦的扇区
  const tipKey = hover ? (hoveringSlice ? hover.key : null) : focusKey;
  const active = hover?.key ?? focusKey;
  const clearHover = useCallback(() => setHover(null), []);

  const bodyRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLUListElement>(null);
  const measured = useMeasuredWidths(bodyRef, chartRef, legendRef);
  const calloutWidth = holdingsRingCalloutWidth(slices);
  // 宽屏下三栏（图 | 图例 | 结构观察）放得下才用三栏：图那一栏要够画外侧标签。
  // 图例一宽（名称长）就放不下，这时让位成两栏，图例折到图下方
  const threeColumns = fitsHoldingsColumns(measured.body, measured.legend, calloutWidth);
  // 两栏（图 | 结构观察）里图那一栏也不够画外侧标签时，让图占整行，「结构观察」和图例并排在下。
  // 三种排布都按实测宽度定、不看窗口宽度：只按窗口断点换排布的话，窗口宽 1px 跨过断点，
  // 图反而变窄，外侧标签会突然消失；侧栏收起来多出的宽度也用不上
  const stacked = !threeColumns && !fitsHoldingsTwoColumns(measured.body, calloutWidth);
  const layoutMode = threeColumns ? 'three' : stacked ? 'stacked' : 'two';
  const layout = useMemo(
    () => layoutHoldingsRing(slices, measured.chart),
    [slices, measured.chart]
  );
  // 还没量到宽度时先按「画外侧标签」排：图例不显示占比、不占宽，量完再定，免得两头互相卡住
  const withCallouts = measured.chart > 0 ? layout.callouts.length > 0 : true;
  const holdingsOnly = slices.filter((slice) => slice.key !== HOLDINGS_OTHER_KEY);
  const top = holdingsOnly.slice(0, TOP_COUNT);

  return (
    <>
      <div className="group-head">
        <div className="group-title">
          <h2>前十大持仓</h2>
          <p className="holdings-sub">
            {/* 「前十合计 57.37%」不拆行：窄屏下数字不单独掉到下一行 */}
            {indexName}权重最大的十只成分股，
            <span className="nowrap">前十合计 {pctText(holdings.top10Sum)}</span>
          </p>
        </div>
      </div>
      <div
        ref={bodyRef}
        className="holdings-body"
        data-layout={layoutMode}
        data-active={active ?? undefined}
        data-callouts={withCallouts ? 'true' : 'false'}
        onPointerLeave={clearHover}
      >
        <HoldingsChart
          hostRef={chartRef}
          hostWidth={measured.chart}
          layout={layout}
          indexName={indexName}
          slices={slices}
          active={active}
          tipKey={tipKey}
          tipByPointer={hoveringSlice}
          onHover={(key) => setHover(key == null ? null : { key, onSlice: true })}
          onFocus={setFocusKey}
        />
        <HoldingsLegend
          legendRef={legendRef}
          slices={slices}
          active={active}
          onActivate={(key) => setHover({ key, onSlice: false })}
          onClear={clearHover}
        />
        <HoldingsObservationCard
          top={top}
          topSum={round2(top.reduce((sum, slice) => sum + slice.weight, 0))}
          holdings={holdings}
        />
      </div>
    </>
  );
}

function HoldingsLegend({
  legendRef,
  slices,
  active,
  onActivate,
  onClear,
}: {
  legendRef: RefObject<HTMLUListElement>;
  slices: HoldingsSlice[];
  active: string | null;
  onActivate: (key: string) => void;
  onClear: () => void;
}) {
  return (
    <ul ref={legendRef} className="holdings-legend" aria-label="图例">
      {slices.map((slice) => {
        // 「其他」是其余成分股的合计，不参与联动
        const interactive = slice.key !== HOLDINGS_OTHER_KEY;
        const className = [
          active === slice.key ? 'is-active' : '',
          interactive ? '' : 'is-other',
        ].filter(Boolean).join(' ');
        return (
          <li
            key={slice.key}
            data-key={slice.key}
            className={className}
            onPointerEnter={interactive ? () => onActivate(slice.key) : undefined}
            onPointerLeave={interactive ? onClear : undefined}
          >
            <i style={colorStyle(slice.color)} aria-hidden="true" />
            <span>{slice.name}</span>
            <b className="pct">{pctText(slice.weight)}</b>
          </li>
        );
      })}
    </ul>
  );
}

function HoldingsObservationCard({
  top,
  topSum,
  holdings,
}: {
  top: HoldingsSlice[];
  topSum: number;
  holdings: IndexTopHoldings;
}) {
  return (
    <aside className="holdings-card" aria-label="结构观察">
      <p className="holdings-card-label">结构观察</p>
      <h3>持仓最重的三只</h3>
      <p className="holdings-card-sub">
        三只合计 {pctText(topSum)}，数据截至{' '}
        <span className="nowrap">{holdings.asOf.replaceAll('-', '/')}</span>
      </p>
      <ol className="holdings-top">
        {top.map((slice) => (
          <li key={slice.key}>
            <div className="holdings-top-row">
              <i className="holdings-top-dot" style={colorStyle(slice.color)} aria-hidden="true" />
              <span className="holdings-top-name">{slice.name}</span>
              <b className="holdings-top-pct">{pctText(slice.weight)}</b>
            </div>
            <p className="holdings-top-desc">{descOf(slice)}</p>
          </li>
        ))}
      </ol>
      <p className="holdings-card-source">来源：{HOLDINGS_SOURCE_NAME[holdings.source]}</p>
    </aside>
  );
}

interface RingHandlers {
  onEnter: (event: ReactPointerEvent<SVGPathElement>, key: string) => void;
  onMove: (event: ReactPointerEvent<SVGPathElement>) => void;
  onLeave: () => void;
  onFocus: (event: FocusEvent<SVGPathElement>, key: string) => void;
  onBlur: () => void;
}

/**
 * 环形图和它的提示卡。提示卡跟着指针走，键盘聚焦时停在扇区中心。
 * 指针和键盘的位置各记各的，指针移开后提示卡回到仍在聚焦的扇区，而不是停在最后悬停的地方。
 */
function HoldingsChart({
  hostRef,
  hostWidth,
  layout,
  indexName,
  slices,
  active,
  tipKey,
  tipByPointer,
  onHover,
  onFocus,
}: {
  hostRef: RefObject<HTMLDivElement>;
  /** 图这一栏量到的宽度：变了就重新给提示卡定位，它不会停在旧位置把页面撑宽 */
  hostWidth: number;
  layout: HoldingsRingLayout;
  indexName: string;
  slices: HoldingsSlice[];
  active: string | null;
  tipKey: string | null;
  /** 现在的提示卡是指针悬停出来的（否则是键盘聚焦） */
  tipByPointer: boolean;
  onHover: (key: string | null) => void;
  onFocus: (key: string | null) => void;
}) {
  const tipRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [pointerPoint, setPointerPoint] = useState<Point | null>(null);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [focusPoint, setFocusPoint] = useState<Point | null>(null);

  const toLocal = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = hostRef.current?.getBoundingClientRect();
      return rect ? [clientX - rect.left, clientY - rect.top] : [0, 0];
    },
    [hostRef]
  );
  // 键盘聚焦的位置不记聚焦那一刻的像素，每次要用时按扇区在图里的位置现算：
  // 窗口缩放、侧栏折叠后环形图变了大小，提示卡仍贴着那个扇区
  useLayoutEffect(() => {
    const svg = svgRef.current;
    const anchor = focusedKey
      ? layout.segments.find((segment) => segment.slice.key === focusedKey)?.anchor
      : null;
    if (!svg || !anchor) {
      setFocusPoint(null);
      return;
    }
    const [clientX, clientY] = svgPointToClient(svg, layout.width, layout.height, anchor);
    setFocusPoint(toLocal(clientX, clientY));
  }, [focusedKey, hostWidth, layout, toLocal]);

  const point = tipByPointer ? pointerPoint : focusPoint;
  useHoldingsTipPosition(tipRef, hostRef, tipKey, point, hostWidth);

  const handlers: RingHandlers = {
    onEnter: (event, key) => {
      onHover(key);
      setPointerPoint(toLocal(event.clientX, event.clientY));
    },
    onMove: (event) => setPointerPoint(toLocal(event.clientX, event.clientY)),
    onLeave: () => onHover(null),
    onFocus: (_event, key) => {
      setFocusedKey(key);
      onFocus(key);
    },
    onBlur: () => {
      setFocusedKey(null);
      onFocus(null);
    },
  };
  const tip = slices.find((slice) => slice.key === tipKey) ?? null;
  return (
    <div className="holdings-chart" ref={hostRef}>
      <HoldingsRing
        svgRef={svgRef}
        layout={layout}
        indexName={indexName}
        active={active}
        handlers={handlers}
      />
      <HoldingsTip tipRef={tipRef} slice={tip} />
    </div>
  );
}

/**
 * 图内坐标的一点换算到页面上。交给浏览器算：图比它的视口框窄时会等比缩小、上下留白
 * （320px 的手机屏就是这样），自己按宽度比例乘会漏掉这段留白，提示卡就偏上。
 * 没有这个接口的环境（测试）按同样的规则手算。
 */
function svgPointToClient(
  svg: SVGSVGElement,
  width: number,
  height: number,
  point: readonly [number, number]
): Point {
  const matrix = typeof svg.getScreenCTM === 'function' ? svg.getScreenCTM() : null;
  if (matrix) {
    return [
      matrix.a * point[0] + matrix.c * point[1] + matrix.e,
      matrix.b * point[0] + matrix.d * point[1] + matrix.f,
    ];
  }
  const box = svg.getBoundingClientRect();
  const scale = width > 0 && height > 0 ? Math.min(box.width / width, box.height / height) : 1;
  return [
    box.left + (box.width - width * scale) / 2 + point[0] * scale,
    box.top + (box.height - height * scale) / 2 + point[1] * scale,
  ];
}

/** 系统有没有关掉动效。关了的话提示卡的淡出是瞬间完成的，不用等它淡完。 */
const prefersNoMotion = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * 提示卡贴着锚点放：靠右就翻到左侧，左右上下都收在图内。
 * 内容换过以后尺寸才对，所以放在布局效果里量；直接写 transform，不为此再渲染一次。
 * 收起后等淡出结束就把位置清掉：看不见的卡片带着旧坐标，窗口变窄后仍会把页面撑宽。
 */
function useHoldingsTipPosition(
  tipRef: RefObject<HTMLDivElement>,
  hostRef: RefObject<HTMLDivElement>,
  tipKey: string | null,
  point: Point | null,
  hostWidth: number
): void {
  // 提示卡收起那一刻图的宽度。之后宽度一变就是用户在缩放窗口，不等淡出、马上清位置
  const hiddenAtWidthRef = useRef<number | null>(null);
  const shownAtWidthRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    const tip = tipRef.current;
    const host = hostRef.current;
    if (!tip || !host) return undefined;
    if (!tipKey || !point) {
      // 缩窗和收起撞在一起时，桌面那帧的位移还在，会把窄屏撑出横向滚动，空卡再闪到左上角
      const widthChanged =
        shownAtWidthRef.current !== null && shownAtWidthRef.current !== hostWidth;
      shownAtWidthRef.current = null;
      if (hiddenAtWidthRef.current === null) hiddenAtWidthRef.current = hostWidth;
      if (widthChanged || hostWidth !== hiddenAtWidthRef.current || prefersNoMotion()) {
        tip.style.transform = '';
        tip.style.opacity = '0';
        tip.style.visibility = 'hidden';
        return undefined;
      }
      const timer = window.setTimeout(() => {
        tip.style.transform = '';
      }, TIP_FADE_MS);
      return () => window.clearTimeout(timer);
    }
    hiddenAtWidthRef.current = null;
    shownAtWidthRef.current = hostWidth;
    tip.style.opacity = '';
    tip.style.visibility = '';
    const [x, y] = point;
    // 图比提示卡还窄时，至少留出左边的边距
    const rightEdge = Math.max(TIP_EDGE, host.clientWidth - tip.offsetWidth - TIP_EDGE);
    let left = x + TIP_OFFSET;
    if (left > rightEdge) left = x - tip.offsetWidth - TIP_OFFSET;
    left = Math.min(rightEdge, Math.max(TIP_EDGE, left));
    const top = Math.min(
      Math.max(TIP_EDGE, y - tip.offsetHeight / 2),
      Math.max(TIP_EDGE, host.clientHeight - tip.offsetHeight - TIP_EDGE)
    );
    tip.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    return undefined;
  }, [tipRef, hostRef, tipKey, point, hostWidth]);
}

function HoldingsTip({
  tipRef,
  slice,
}: {
  tipRef: RefObject<HTMLDivElement>;
  slice: HoldingsSlice | null;
}) {
  return (
    <div ref={tipRef} className="holdings-tip" data-show={slice ? 'true' : 'false'} role="status">
      {slice ? (
        <>
          <b>{slice.name}</b>
          <div>
            权重：<span className="tip-pct">{pctText(slice.weight)}</span>
          </div>
          {descOf(slice) ? <div className="tip-desc">{descOf(slice)}</div> : null}
        </>
      ) : null}
    </div>
  );
}

function HoldingsRing({
  svgRef,
  layout,
  indexName,
  active,
  handlers,
}: {
  svgRef: RefObject<SVGSVGElement>;
  layout: HoldingsRingLayout;
  indexName: string;
  active: string | null;
  handlers: RingHandlers;
}) {
  const [cx, cy] = layout.center;
  const titleClass = indexName.length >= LONG_NAME_LENGTH ? 'ring-title is-long' : 'ring-title';
  return (
    <svg
      ref={svgRef}
      className="holdings-ring"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      height={layout.height}
      role="group"
      aria-label={`${indexName}前十大持仓环形图`}
    >
      <g>
        {layout.segments.map(({ slice, path, gap }) => (
          <path
            key={slice.key}
            className={stateClass('slice', active, slice.key)}
            data-key={slice.key}
            d={path}
            fill={slice.color}
            // 平时不描边。键盘聚焦时的描边和这条缝一样宽、画在填充的下面，
            // 露出来的正好是它自己让出的那半个缝，压不到隔壁的扇区
            strokeWidth={gap}
            tabIndex={0}
            role="img"
            aria-label={`${slice.name} ${pctText(slice.weight)}`}
            onPointerEnter={(event) => handlers.onEnter(event, slice.key)}
            onPointerMove={handlers.onMove}
            onPointerLeave={handlers.onLeave}
            onFocus={(event) => handlers.onFocus(event, slice.key)}
            onBlur={handlers.onBlur}
          />
        ))}
      </g>
      {layout.callouts.map((callout) => (
        <HoldingsCalloutMark key={callout.key} callout={callout} active={active} />
      ))}
      <text className={titleClass} x={cx} y={cy - 4} textAnchor="middle">
        {indexName}
      </text>
      <text className={titleClass} x={cx} y={cy + 18} textAnchor="middle">
        前十大持仓
      </text>
    </svg>
  );
}

/** 外侧的一组标注：引导线、名称、占比。只用于看，不接指针事件（样式里关掉）。 */
function HoldingsCalloutMark({
  callout,
  active,
}: {
  callout: HoldingsCallout;
  active: string | null;
}) {
  const position = { x: callout.textX, textAnchor: callout.anchor };
  return (
    <g className="holdings-callout">
      <path
        className={stateClass('leader', active, callout.key)}
        data-key={callout.key}
        d={callout.leader}
        stroke={callout.leaderColor}
      />
      <text
        {...position}
        className={stateClass('callout', active, callout.key)}
        data-key={callout.key}
        y={callout.nameY}
      >
        {callout.name}
      </text>
      <text
        {...position}
        className={stateClass('callout-pct', active, callout.key)}
        data-key={callout.key}
        y={callout.weightY}
      >
        {pctText(callout.weight)}
      </text>
    </g>
  );
}

/**
 * 排版要用的实测宽度，随窗口和内容变化更新；读不到宽度的环境（服务端、旧内核）保持 0。
 * - body：整块内容的宽度，用来判断三栏放不放得下
 * - legend：图例里最长的名称占多宽（色块和间距另算），图例显示占比与否不影响它
 * - chart：环形图那一栏的宽度，决定画不画外侧标签
 */
function useMeasuredWidths(
  bodyRef: RefObject<HTMLDivElement>,
  chartRef: RefObject<HTMLDivElement>,
  legendRef: RefObject<HTMLUListElement>
): MeasuredWidths {
  const [measured, setMeasured] = useState<MeasuredWidths>(NOTHING_MEASURED);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    const chart = chartRef.current;
    const legend = legendRef.current;
    if (!body || !chart || !legend) return undefined;
    const measure = () => {
      const names = Array.from(legend.querySelectorAll('span')).map(
        (node) => node.getBoundingClientRect().width
      );
      const next = { body: body.clientWidth, legend: Math.max(0, ...names), chart: chart.clientWidth };
      setMeasured((current) =>
        Math.abs(current.body - next.body) < 1 &&
        Math.abs(current.legend - next.legend) < 1 &&
        Math.abs(current.chart - next.chart) < 1
          ? current
          : next
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      // 没有尺寸观察的旧内核：窗口大小变了就重量一次。排布只认量到的宽度。
      // 这次量到的图宽还是换栏前的，下一帧栏位变了再量一次，外侧标签才跟得上。
      let frame = 0;
      const onResize = () => {
        measure();
        if (typeof window.requestAnimationFrame !== 'function') return;
        window.cancelAnimationFrame(frame);
        frame = window.requestAnimationFrame(() => {
          frame = window.requestAnimationFrame(measure);
        });
      };
      window.addEventListener('resize', onResize);
      return () => {
        window.cancelAnimationFrame(frame);
        window.removeEventListener('resize', onResize);
      };
    }
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    observer.observe(chart);
    observer.observe(legend);
    return () => observer.disconnect();
  }, [bodyRef, chartRef, legendRef]);
  return measured;
}
