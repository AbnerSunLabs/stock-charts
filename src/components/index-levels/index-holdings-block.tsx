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
  HOLDINGS_OTHER_KEY,
  layoutHoldingsRing,
  toHoldingsSlices,
  type HoldingsCallout,
  type HoldingsRingLayout,
  type HoldingsSlice,
} from '@/lib/index-levels/holdings-ring';
import {
  HOLDINGS_SOURCE_NAME,
  type IndexTopHoldings,
} from '@/lib/market/index-top-holdings';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { fetchLatestIndexTopHoldings } from '@/lib/supabase/index-holdings-repository';

const EMPTY_HOLDINGS: IndexTopHoldings | null = null;
const TIP_OFFSET = 16;
const TIP_EDGE = 8;
const TOP_COUNT = 3;
const LONG_NAME_LENGTH = 7;

type Point = [number, number];

const pctText = (weight: number): string => `${weight.toFixed(2)}%`;
const descOf = (slice: HoldingsSlice): string =>
  [slice.code, slice.industry].filter(Boolean).join(' · ');
const stateClass = (base: string, active: string | null, key: string): string =>
  active === key ? `${base} is-active` : base;
const colorStyle = (color: string): CSSProperties => ({ '--c': color }) as CSSProperties;
const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * 点位跟踪页的「前十大持仓」：读共享表里最新一个数据日的十大权重，
 * 画成环形图、图例和「结构观察」卡片。库里没有这只指数的持仓时不出这一块。
 */
export function IndexHoldingsBlock({ code }: { code: string }) {
  const { data, phase, reload } = useAsyncSeries<IndexTopHoldings | null>({
    key: code,
    enabled: true,
    initialValue: EMPTY_HOLDINGS,
    load: () => fetchLatestIndexTopHoldings(createBrowserSupabaseClient(), code),
  });
  // 首次读取不占位（没有持仓的指数不必先闪一下读取指示），手动重试时才显示
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (phase !== 'loading') setPending(false);
  }, [phase]);
  const retry = () => {
    setPending(true);
    reload();
  };

  const loading = phase === 'loading' && pending;
  const failed = phase === 'error';
  const ready = phase === 'ready' && data != null;
  if (!loading && !failed && !ready) return null;
  const indexName = INDEX_WATCHES.find((item) => item.code === code)?.name ?? code;
  return (
    <section className="fund-block holdings-block" aria-label="前十大持仓">
      {loading ? (
        <HoldingsLoading />
      ) : failed ? (
        <HoldingsError onRetry={retry} />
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

function HoldingsError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="holdings-state" role="status">
      <span>持仓暂时无法读取</span>
      <button type="button" className="chart-retry" onClick={onRetry}>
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
  const [active, setActive] = useState<string | null>(null);
  const [tipKey, setTipKey] = useState<string | null>(null);
  // 悬停、聚焦联动：被指到的扇区、引导线、图例保持，其余退后；扇区上再给一张提示卡
  const clear = useCallback(() => {
    setActive(null);
    setTipKey(null);
  }, []);
  const showTip = useCallback((key: string) => {
    setActive(key);
    setTipKey(key);
  }, []);
  // 环形图按容器的实际宽度排版；画不了外侧标签时，占比改由图例给出
  const hostRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(hostRef);
  const layout = useMemo(() => layoutHoldingsRing(slices, width), [slices, width]);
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
        className="holdings-body"
        data-active={active ?? undefined}
        data-callouts={layout.callouts.length > 0 ? 'true' : 'false'}
        onPointerLeave={clear}
      >
        <HoldingsChart
          hostRef={hostRef}
          layout={layout}
          indexName={indexName}
          slices={slices}
          active={active}
          tipKey={tipKey}
          onShowTip={showTip}
          onClear={clear}
        />
        <HoldingsLegend slices={slices} active={active} onActivate={setActive} onClear={clear} />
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
  slices,
  active,
  onActivate,
  onClear,
}: {
  slices: HoldingsSlice[];
  active: string | null;
  onActivate: (key: string) => void;
  onClear: () => void;
}) {
  return (
    <ul className="holdings-legend" aria-label="图例">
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
        三只合计 {pctText(topSum)}，更新时间{' '}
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

/** 环形图和它的提示卡。提示卡跟着指针走，键盘聚焦时停在扇区中心。 */
function HoldingsChart({
  hostRef,
  layout,
  indexName,
  slices,
  active,
  tipKey,
  onShowTip,
  onClear,
}: {
  hostRef: RefObject<HTMLDivElement>;
  layout: HoldingsRingLayout;
  indexName: string;
  slices: HoldingsSlice[];
  active: string | null;
  tipKey: string | null;
  onShowTip: (key: string) => void;
  onClear: () => void;
}) {
  const tipRef = useRef<HTMLDivElement>(null);
  const [tipPoint, setTipPoint] = useState<Point | null>(null);
  useHoldingsTipPosition(tipRef, hostRef, tipKey, tipPoint);

  const toLocal = (clientX: number, clientY: number): Point => {
    const rect = hostRef.current?.getBoundingClientRect();
    return rect ? [clientX - rect.left, clientY - rect.top] : [0, 0];
  };
  const clear = () => {
    setTipPoint(null);
    onClear();
  };
  const handlers: RingHandlers = {
    onEnter: (event, key) => {
      onShowTip(key);
      setTipPoint(toLocal(event.clientX, event.clientY));
    },
    onMove: (event) => setTipPoint(toLocal(event.clientX, event.clientY)),
    onLeave: clear,
    onFocus: (event, key) => {
      const box = event.currentTarget.getBoundingClientRect();
      setTipPoint(toLocal(box.left + box.width / 2, box.top + box.height / 2));
      onShowTip(key);
    },
    onBlur: clear,
  };
  const tip = slices.find((slice) => slice.key === tipKey) ?? null;
  return (
    <div className="holdings-chart" ref={hostRef}>
      <HoldingsRing layout={layout} indexName={indexName} active={active} handlers={handlers} />
      <HoldingsTip tipRef={tipRef} slice={tip} />
    </div>
  );
}

/**
 * 提示卡贴着锚点放：靠右就翻到左侧，上下收在图内。
 * 内容换过以后尺寸才对，所以放在布局效果里量；直接写 transform，不为此再渲染一次。
 */
function useHoldingsTipPosition(
  tipRef: RefObject<HTMLDivElement>,
  hostRef: RefObject<HTMLDivElement>,
  tipKey: string | null,
  point: Point | null
): void {
  useLayoutEffect(() => {
    const tip = tipRef.current;
    const host = hostRef.current;
    if (!tip || !host || !point) return;
    const [x, y] = point;
    let left = x + TIP_OFFSET;
    if (left + tip.offsetWidth > host.clientWidth - TIP_EDGE) {
      left = x - tip.offsetWidth - TIP_OFFSET;
    }
    const top = Math.min(
      Math.max(TIP_EDGE, y - tip.offsetHeight / 2),
      Math.max(TIP_EDGE, host.clientHeight - tip.offsetHeight - TIP_EDGE)
    );
    tip.style.transform = `translate3d(${Math.max(TIP_EDGE, left)}px, ${top}px, 0)`;
  }, [tipRef, hostRef, tipKey, point]);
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
  layout,
  indexName,
  active,
  handlers,
}: {
  layout: HoldingsRingLayout;
  indexName: string;
  active: string | null;
  handlers: RingHandlers;
}) {
  const [cx, cy] = layout.center;
  const titleClass = indexName.length >= LONG_NAME_LENGTH ? 'ring-title is-long' : 'ring-title';
  return (
    <svg
      className="holdings-ring"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      height={layout.height}
      role="group"
      aria-label={`${indexName}前十大持仓环形图`}
    >
      <g strokeLinejoin="round">
        {layout.segments.map(({ slice, path, gap }) => (
          <path
            key={slice.key}
            className={stateClass('slice', active, slice.key)}
            data-key={slice.key}
            d={path}
            fill={slice.color}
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

/** 元素的可用宽度，随窗口变化更新；读不到宽度的环境（服务端、旧内核）保持 0。 */
function useElementWidth(ref: RefObject<HTMLElement>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const measure = () => {
      const next = node.clientWidth;
      setWidth((current) => (Math.abs(current - next) < 1 ? current : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
