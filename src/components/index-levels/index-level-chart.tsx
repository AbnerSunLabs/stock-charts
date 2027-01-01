"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Spin } from "antd";

import {
  filterCloseSpan,
  type CloseSpan,
  type IndexClosePoint,
} from "@/lib/index-levels/close-series";
import {
  buildChartGeom,
  domainOf,
  findSeriesPeak,
  fmtClose,
  labelOf,
  nearestIndex,
  slashDate,
  type ChartGeom,
  type SeriesPeak,
} from "@/lib/index-levels/chart-geometry";
import {
  snapTradeMarksToSeries,
  type BuyPointNote,
  type EtfTradeMark,
} from "@/lib/index-levels/trade-marks";
import {
  peHoverStats,
  type PeHoverStats,
  type PePoint,
} from "@/lib/index-levels/pe-series";
import { SALUTE_BUY_LABEL, SALUTE_SELL_LABEL } from "@/lib/index-levels/catalog";
import {
  applyForwardSplit,
  forwardClose,
  splitAnchorIndex,
  splitHoverText,
  splitMarkLabel,
  usableSplit,
  type ForwardSplit,
} from "@/lib/index-levels/forward-split";

export { domainOf, labelOf };

/** 区间档位表：tracker 的 localStorage 恢复校验也用它（单一事实来源） */
export const CLOSE_SPANS: Array<{ id: CloseSpan; label: string }> = [
  { id: "all", label: "有记录以来" },
  { id: "10", label: "近 10 年" },
  { id: "5", label: "近 5 年" },
];

const SPANS = CLOSE_SPANS;

/** 折线用聚焦页的靛色。买卖徽章仍是 A 股语系：买入绿、卖出红。 */
const LINE = "#8183d8";
const PE_LINE = "#c4a15a";
const BUY = "#05b169";
const SELL = "#cf202f";
/** EB（致敬买入）。沿用买卖点圆形徽章。 */
const SALUTE = "#d97706";
/** ES（致敬卖出）。和买点、成交绿红都分开。 */
const SALUTE_SELL = "#1d4ed8";
const SALUTE_MARK_R = 6.5;
const SALUTE_TAG_H = SALUTE_MARK_R * 2;
/** EB / ES 两个字母的胶囊宽。高度仍与买卖点圆标一致。 */
const SALUTE_CAP_W = 22;
const MIN_WINDOW = 15;
const NO_LEVELS: number[] = [];

type Geom = ChartGeom;

const digitsOf = (priceDigits?: number): number => priceDigits ?? 2;

/** 标题。场外基金把中文名称链到且慢，代码仍是普通文本。 */
function ChartTitle({
  name,
  code,
  href,
}: {
  name: string;
  code: string;
  href?: string;
}) {
  const codeNode = <span className="code">{code}</span>;
  if (!href) {
    return (
      <>
        {name} {codeNode}
      </>
    );
  }
  return (
    <>
      <a className="name-link" href={href} target="_blank" rel="noreferrer">
        {name}
      </a>
      {codeNode}
    </>
  );
}

/** 折线还没到时占住图高，用 Ant Design 的 Spin。 */
function ChartLoading({ label }: { label: string }) {
  return (
    <div className="chart chart-loading">
      <Spin tip={label}>
        <div className="chart-loading-holder" />
      </Spin>
    </div>
  );
}

/** 已就绪但当前时间窗口没有足够点数绘制折线时的空态。 */
function ChartEmpty({ label }: { label: string }) {
  return (
    <div className="chart chart-empty" role="status">
      <span>{label}</span>
    </div>
  );
}

/** 出错态与加载态同构淡入，并带上「重新加载」入口（复用各自的加载函数）。 */
function ChartError({ label, onRetry }: { label: string; onRetry?: () => void }) {
  return (
    <div className="chart chart-error" role="status">
      <span>{label}</span>
      {onRetry ? (
        <button type="button" className="chart-retry" onClick={onRetry}>
          重新加载
        </button>
      ) : null}
    </div>
  );
}

/**
 * 时间范围分段：等宽分段 + 白色滑块 thumb。
 * 状态变化「切换时间范围」由 thumb 的 translateX 滑动交代（CSS 见 .tab-thumb）。
 */
export function SpanTabs({
  span,
  onChange,
  ariaLabel = "时间范围",
}: {
  span: CloseSpan;
  onChange: (next: CloseSpan) => void;
  ariaLabel?: string;
}) {
  const activeIndex = Math.max(
    0,
    SPANS.findIndex((item) => item.id === span),
  );
  const thumbStyle = { "--tab-index": activeIndex } as CSSProperties;
  return (
    <div className="tabs" role="group" aria-label={ariaLabel}>
      <span className="tab-thumb" aria-hidden="true" style={thumbStyle} />
      {SPANS.map((item) => (
        <button
          key={item.id}
          type="button"
          className={span === item.id ? "tab active" : "tab"}
          aria-pressed={span === item.id}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/**
 * 收盘折线。走势线深绿配渐变面积，买卖点用 B/S 圆形徽章。
 * 滚轮缩放、拖拽平移、双击复位，与预览页一致。
 */
export function IndexLevelChart({
  name,
  code,
  points,
  phase,
  loadingLabel = "正在读取收盘…",
  errorLabel = "收盘数据暂时无法读取",
  onRetry,
  marks = [],
  priceDigits,
  wide = false,
  titleHelp,
  codeHref,
  bare = false,
  span: spanProp,
  axisFromZero = false,
  levels = NO_LEVELS,
  activeLevel = null,
  onActiveLevel,
  presliced = false,
  fullPoints,
  peHistory = [],
  hasPeSeries = false,
  peMissing = false,
  salutePrice = null,
  saluteDate = null,
  saluteSells = [],
  forwardSplit = null,
}: {
  name: string;
  code: string;
  points: IndexClosePoint[];
  phase: "loading" | "ready" | "error";
  loadingLabel?: string;
  errorLabel?: string;
  /** 出错态的「重新加载」回调：复用父级各自的加载函数。 */
  onRetry?: () => void;
  /** 画在收盘线上的买卖点。 */
  marks?: EtfTradeMark[];
  /** 悬停收盘的小数位。 */
  priceDigits?: number;
  /** ETF / 联接基金用整行宽版卡片。 */
  wide?: boolean;
  /** 标题旁的说明，例如问号提示。 */
  titleHelp?: ReactNode;
  /** 代码外链。缺省时代码只作文本。 */
  codeHref?: string;
  /** 只画折线，标题和时间范围由页面统一放。 */
  bare?: boolean;
  /** 页面统一的时间范围。传入后图内不再画分段按钮。 */
  span?: CloseSpan;
  /** 有记录以来且未缩放时，纵轴从 0 起。 */
  axisFromZero?: boolean;
  /** 纳入纵轴的判断点位。 */
  levels?: number[];
  /** 当前选中的判断点位，画出虚线。 */
  activeLevel?: number | null;
  /** 点击虚线时切换这一档。 */
  onActiveLevel?: () => void;
  /** 点数已经按页面时间范围切过，图内不再按自身最后一天重切。 */
  presliced?: boolean;
  /**
   * 全历史收盘序列，用来先确定买卖点的真实成交落点，再按当前可见窗口裁剪。
   * 避免缩放或按时间段切分时，窗口外的成交被吸附到可见窗口边缘。
   */
  fullPoints?: readonly IndexClosePoint[];
  /**
   * 全历史市盈率，用来算悬停分位。
   * 可见窗口只决定折线，分位不能跟着「近 5 年」被截短。
   */
  peHistory?: PePoint[];
  /** 是否预期存在市盈率曲线（用于加载期预留图例高度，消除就绪后的垂直跳动）。 */
  hasPeSeries?: boolean;
  /** 预期有市盈率但画不出折线。只画收盘，图例标注「暂无市盈率」。 */
  peMissing?: boolean;
  /** 致敬买点价格。纵轴按这个价格留位置。 */
  salutePrice?: number | null;
  /** 成交日。徽章落在这一天，不是离价格最近的收盘。 */
  saluteDate?: string | null;
  /** 致敬卖出。每笔落在自己的成交日，portion 是占致敬仓位的百分比。 */
  saluteSells?: ReadonlyArray<{ price: number; date: string; portion?: number }>;
  /** 前复权。除权日之前的收盘和买点落点按倍数折算。 */
  forwardSplit?: ForwardSplit | null;
}) {
  const [innerSpan, setSpan] = useState<CloseSpan>("5");
  const span = spanProp ?? innerSpan;
  const [view, setView] = useState<[number, number] | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hover, setHover] = useState<{
    index: number;
    left: number;
    top: number;
    salute: SaluteHover | null;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [seriesOn, setSeriesOn] = useState({ price: true, pe: true });

  const hostRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const indexTip = /\.(SH|SZ|CSI|HI|OTH)$/.test(code);
  const drag = useRef<{
    startX: number;
    startView: [number, number];
    moved: boolean;
  } | null>(null);

  const full = useMemo(
    () => (presliced ? points : filterCloseSpan(points, span)),
    [points, span, presliced],
  );
  const plotted = useMemo(
    () => applyForwardSplit(full, forwardSplit),
    [full, forwardSplit],
  );
  const win = useMemo<[number, number]>(() => {
    if (!view || view[1] - view[0] < 2 || view[1] > plotted.length)
      return [0, plotted.length];
    return view;
  }, [view, plotted.length]);
  const rows = useMemo(() => plotted.slice(win[0], win[1]), [plotted, win]);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const measure = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      setSize((current) =>
        Math.abs(current.width - width) < 1 &&
        Math.abs(current.height - height) < 1
          ? current
          : { width, height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  /** 提示卡尺寸缓存：内容变高/变矮后钳位也只算一次，直接写 transform，不再二次 setState。 */
  const tipSizeRef = useRef({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const tip = tipRef.current;
    const host = hostRef.current;
    if (!tip || !host) return;
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    // 仅在提示卡真实显示（有悬停内容）时缓存尺寸：隐藏态内容已卸载，
    // 量到的只有内边距尺寸，写进缓存会污染靠近右缘时的翻面判定。
    if (hover && width > 0 && height > 0) tipSizeRef.current = { width, height };
    if (!hover) return;
    const left = Math.max(8, Math.min(hover.left, host.clientWidth - width - 8));
    const hostTop = host.getBoundingClientRect().top;
    // 手机图高可能小于完整提示卡，允许向上展开，优先保证视口内可读。
    const top = Math.max(
      8 - hostTop,
      Math.min(hover.top, host.clientHeight - height - 4, window.innerHeight - hostTop - height - 8),
    );
    // 定位统一走 translate3d（不写 left/top），绘制前一次性落位消除二次跳位。
    tip.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  }, [hover, size, seriesOn.pe, peHistory, phase]);

  const digits = digitsOf(priceDigits);
  const fromZero =
    axisFromZero &&
    span === "all" &&
    (view == null || (win[0] === 0 && win[1] === plotted.length));
  const rangePeak = useMemo(() => findSeriesPeak(plotted), [plotted]);
  const salutePlotPrice =
    salutePrice == null || saluteDate == null
      ? salutePrice
      : forwardClose(saluteDate, salutePrice, forwardSplit);
  const splitAt = useMemo(
    () => splitAnchorIndex(rows.map(row => row.tradeDate), forwardSplit),
    [rows, forwardSplit],
  );
  const placedMarks = useMemo(
    () => snapTradeMarksToSeries(fullPoints ?? points, marks),
    [fullPoints, points, marks],
  );
  const geom = useMemo(
    () =>
      buildChartGeom([...rows], code, marks, size, {
        fromZero,
        extras: levels,
        digits,
        level: activeLevel,
        showNow:
          levels.length > 0 &&
          rows[rows.length - 1]?.tradeDate === plotted[plotted.length - 1]?.tradeDate,
        salutePrice,
        saluteDate,
        saluteSells,
        salutePlotPrice,
        placedMarks,
      }),
    [
      rows,
      code,
      marks,
      size,
      fromZero,
      levels,
      digits,
      activeLevel,
      plotted,
      salutePrice,
      saluteDate,
      saluteSells,
      salutePlotPrice,
      placedMarks,
    ],
  );
  const last = rows[rows.length - 1];

  const zoomAt = useCallback(
    (clientX: number, deltaY: number) => {
      const host = hostRef.current;
      if (!host) return;
      const len = plotted.length;
      const width = host.clientWidth;
      const left = geom.left;
      const rect = host.getBoundingClientRect();
      const plotRight = geom.width - geom.left - geom.innerW;
      const frac = Math.min(
        1,
        Math.max(
          0,
          (((clientX - rect.left) / (rect.width || 1)) * width - left) /
            (width - left - plotRight || 1),
        ),
      );
      const [start, end] = win;
      const oldLen = end - start;
      const newLen = Math.max(
        MIN_WINDOW,
        Math.min(len, Math.round(oldLen * (deltaY > 0 ? 1.25 : 0.8))),
      );
      if (newLen === oldLen) return;
      let ns = start + frac * (oldLen - newLen);
      ns = Math.max(0, Math.min(len - newLen, ns));
      setView([Math.round(ns), Math.round(ns + newLen)]);
    },
    [plotted.length, geom.left, geom.innerW, geom.width, win],
  );

  useEffect(() => {
    setView(null);
    setHover(null);
  }, [span]);

  useEffect(() => {
    setView(null);
    setHover(null);
    setSeriesOn({ price: true, pe: true });
  }, [code]);

  useEffect(() => {
    const svg = hostRef.current?.querySelector("svg");
    if (!svg) return undefined;
    // 仅在捏合缩放（ctrlKey）或按住 Cmd/Ctrl 滚轮时拦截缩放，不劫持正常页面纵向滚动。
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomAt(event.clientX, event.deltaY);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [zoomAt, phase, rows.length]);

  useEffect(() => {
    const stop = () => {
      drag.current = null;
      setDragging(false);
    };
    window.addEventListener("mouseup", stop);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("mouseup", stop);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, []);

  // 触控点出悬停卡后，点按图表外部任意处即可收起。
  useEffect(() => {
    if (!hover) return undefined;
    const onDocPointerDown = (event: PointerEvent) => {
      if (!hostRef.current?.contains(event.target as Node)) {
        setHover(null);
      }
    };
    document.addEventListener("pointerdown", onDocPointerDown);
    return () => document.removeEventListener("pointerdown", onDocPointerDown);
  }, [hover]);

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const svg = event.currentTarget;
    const rect = svg.getBoundingClientRect();
    const x = (event.clientX - rect.left) * (geom.width / (rect.width || 1));
    const y = (event.clientY - rect.top) * (geom.height / (rect.height || 1));

    const state = drag.current;
    if (state && geom.width > 0 && geom.innerW > 0) {
      const dx = event.clientX - state.startX;
      if (Math.abs(dx) > 3) state.moved = true;
      if (state.moved) {
        const winLen = state.startView[1] - state.startView[0];
        let start = state.startView[0] - Math.round((dx / geom.innerW) * winLen);
        start = Math.max(0, Math.min(plotted.length - winLen, start));
        setView((prev) =>
          prev && prev[0] === start && prev[1] === start + winLen
            ? prev
            : [start, start + winLen],
        );
      }
      return;
    }

    if (x < geom.left || x > geom.left + geom.innerW || rows.length === 0) {
      setHover(null);
      return;
    }
    // 落在 B/S 徽章上时直接取那个买卖点，指标点太密时也能读到成交价。
    const badge = geom.marks.find((mark) => Math.abs(mark.x - x) <= 6);
    const nearest = nearestIndex(geom.xs, x);
    const salute = saluteUnderPointer(
      geom,
      x,
      y,
      rows[nearest]?.tradeDate ?? "",
      forwardSplit,
    );
    const index = salute?.index ?? (badge ? badge.index : nearest);
    const onSplit = splitAt != null && index === splitAt;
    const showPeTip =
      !peMissing &&
      seriesOn.pe &&
      peHistory.some((point) => point.tradeDate === rows[index]?.tradeDate);
    // 优先用上次实测宽度决定翻面，避免首拍按估算值翻错边。
    const tipWidth =
      tipSizeRef.current.width ||
      (indexTip ? 280 : showPeTip ? 260 : badge?.note ? 320 : 190);
    const host = hostRef.current;
    const hostRect = host?.getBoundingClientRect();
    let left = event.clientX - (hostRect?.left ?? rect.left) + 14;
    if (host && left + tipWidth > host.clientWidth - 8) {
      left = event.clientX - (hostRect?.left ?? rect.left) - tipWidth - 14;
    }
    const lift = (indexTip
      ? showPeTip ? 370 : 150
      : showPeTip ? 292 : badge?.note ? 168 : 118) + (salute?.side === "sell" ? 44 : salute ? 24 : 0) + (onSplit ? 22 : 0);
    const top = Math.max(4, event.clientY - (hostRect?.top ?? rect.top) - lift);
    setHover({ index, left, top, salute });
  };

  const ariaLabel = wide
    ? `${name}收盘折线与策略信号`
    : `${name}历史走势${usableSplit(forwardSplit) ? "，前复权" : ""}`;
  const zoomed = view != null && (win[0] > 0 || win[1] < plotted.length);
  const showLegendSlot = hasPeSeries || peHistory.length > 0 || peMissing;
  const drawPe = seriesOn.pe && !peMissing;
  const plot = (
    <>
      <div className="chart-host" ref={hostRef}>
        {phase === "loading" ? (
          <ChartLoading label={loadingLabel} />
        ) : phase === "error" ? (
          <ChartError label={errorLabel} onRetry={onRetry} />
        ) : rows.length < 2 ? (
          <ChartEmpty label={rows.length === 0 ? "当前时间范围暂无走势数据，可切换更长时间范围查看" : "当前区间数据点不足，可切换时间范围查看"} />
        ) : (
          <>
            {zoomed ? (
              <button
                type="button"
                className="chart-reset-zoom"
                onClick={() => setView(null)}
              >
                重置缩放
              </button>
            ) : null}
            <svg
              className={dragging ? "chart dragging" : "chart"}
              viewBox={`0 0 ${Math.max(geom.width, 1)} ${Math.max(geom.height, 1)}`}
              role="img"
              aria-label={ariaLabel}
              onPointerMove={onPointerMove}
              onPointerLeave={event => {
                if (event.pointerType !== "touch") setHover(null);
              }}
              onPointerDown={event => {
                if (event.pointerType === "touch") {
                  onPointerMove(event);
                  return;
                }
                drag.current = { startX: event.clientX, startView: win, moved: false };
                setDragging(true);
              }}
              onDoubleClick={() => setView(null)}
            >
              <ChartPlot
                geom={geom}
                code={code}
                showPrice={seriesOn.price}
                showPe={drawPe}
                hoverIndex={hover?.index ?? null}
                hoverLabel={
                  hover && rows[hover.index]
                    ? fmtClose(rows[hover.index].close, digits)
                    : null
                }
                onActiveLevel={onActiveLevel}
                adjustLabel={usableSplit(forwardSplit) ? "前复权" : null}
                splitMark={
                  splitAt == null || forwardSplit == null || geom.xs[splitAt] == null
                    ? null
                    : { x: geom.xs[splitAt], label: splitMarkLabel(forwardSplit) }
                }
              />
            </svg>
            <div
              ref={tipRef}
              className={indexTip ? "tip index-tip" : "tip"}
              data-show={hover && rows[hover.index] ? "true" : "false"}
              role="tooltip"
            >
              <div className="tip-card">
                {hover && rows[hover.index] ? (
                  <TipBody
                    name={name}
                    code={code}
                    rows={rows}
                    index={hover.index}
                    digits={digits}
                    indexTip={indexTip}
                    rangePoints={plotted}
                    rangePeak={rangePeak}
                    mark={geom.marks.find((item) => item.index === hover.index)}
                    salute={hover.salute}
                    splitNote={
                      splitAt != null && hover.index === splitAt && forwardSplit
                        ? splitHoverText(forwardSplit)
                        : null
                    }
                    pe={
                      drawPe
                        ? peHoverStats(
                            peHistory,
                            rows[hover.index]?.tradeDate ?? "",
                          )
                        : null
                    }
                  />
                ) : null}
              </div>
            </div>
          </>
        )}
      </div>
      {showLegendSlot ? (
        <div className="series-legend-slot">
          {phase === "ready" && (peMissing || peHistory.length > 0) ? (
            <SeriesLegend
              priceOn={seriesOn.price}
              peOn={seriesOn.pe}
              peMissing={peMissing}
              onToggle={(key) =>
                setSeriesOn((current) => {
                  if (peMissing && key === "pe") return current;
                  const next = { ...current, [key]: !current[key] };
                  // 至少保留一条折线可见。没有市盈率时点位不能关掉。
                  if (!next.price && (peMissing || !next.pe)) return current;
                  return next;
                })
              }
            />
          ) : null}
        </div>
      ) : null}
      {bare ? null : (
        <div className="chart-foot">
          {last ? <span>更新至 {slashDate(last.tradeDate)}</span> : null}
        </div>
      )}
    </>
  );

  if (bare) return plot;

  return (
    <section
      className={wide ? "panel wide-chart section" : "panel chart-panel"}
    >
      <div className="panel-head">
        <div className="panel-title">
          <ChartTitle name={name} code={code} href={codeHref} />
          {titleHelp ? <span className="title-help">{titleHelp}</span> : null}
        </div>
        {spanProp == null ? (
          <SpanTabs
            span={span}
            onChange={(next) => {
              setSpan(next);
              setView(null);
            }}
          />
        ) : null}
      </div>
      {plot}
    </section>
  );
}

function ChartPlot({
  geom,
  code,
  showPrice,
  showPe,
  hoverIndex,
  hoverLabel,
  onActiveLevel,
  adjustLabel = null,
  splitMark = null,
}: {
  geom: Geom;
  code: string;
  showPrice: boolean;
  showPe: boolean;
  hoverIndex: number | null;
  hoverLabel: string | null;
  onActiveLevel?: () => void;
  adjustLabel?: string | null;
  splitMark?: { x: number; label: string } | null;
}) {
  if (geom.width < 40 || geom.height < 40) return null;
  const gradientId = `area-${code.replace(/[^a-zA-Z0-9]/g, "")}`;
  const hoverX = hoverIndex != null ? geom.xs[hoverIndex] : null;
  const hoverY = hoverIndex != null ? geom.ys[hoverIndex] : null;
  const showCross = hoverX != null && hoverY != null;
  return (
    <g>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: LINE }} stopOpacity="0.08" />
          <stop offset="1" style={{ stopColor: LINE }} stopOpacity="0" />
        </linearGradient>
      </defs>
      {geom.ticks.map((tick) => (
        <g key={tick.value}>
          <line
            className="gridline"
            x1={geom.left}
            y1={tick.y}
            x2={geom.left + geom.innerW}
            y2={tick.y}
          />
        </g>
      ))}
      {/* 状态变化：图例开关「点位」= 左轴文字常挂载，只切 opacity 淡出淡入。 */}
      <g className="layer-price" style={{ opacity: showPrice ? 1 : 0 }}>
        {geom.ticks.map((tick) => (
          <text key={tick.value} x={geom.left - 8} y={tick.y + 3} textAnchor="end">
            {tick.label}
          </text>
        ))}
      </g>
      {/* 状态变化：图例开关「市盈率」= 右轴文字常挂载，只切 opacity。 */}
      <g className="layer-pe" style={{ opacity: showPe ? 1 : 0 }}>
        {geom.peTicks.map((tick) => (
          <text
            key={`pe-${tick.value}`}
            className="pe-tick"
            x={geom.left + geom.innerW + 8}
            y={tick.y + 3}
          >
            {tick.label}
          </text>
        ))}
      </g>
      {geom.years.map((item) => (
        <text
          key={item.year + item.x}
          x={item.x}
          y={geom.height - 8}
          textAnchor="middle"
        >
          {item.year}
        </text>
      ))}
      <g className="layer-price" style={{ opacity: showPrice ? 1 : 0 }}>
        <path fill={`url(#${gradientId})`} d={geom.area} />
        <path className="price-line" d={geom.line} />
      </g>
      {geom.peLine ? (
        <g className="layer-pe" style={{ opacity: showPe ? 1 : 0 }}>
          <path className="pe-line" d={geom.peLine} stroke={PE_LINE} />
        </g>
      ) : null}
      {/* 状态变化：切换对照档位 = 虚线整组沿 Y 平移到新档（y1/y2 不可过渡，包一层 g 用 transform）。 */}
      {geom.levelY != null ? (
        <g
          className="key-level"
          onClick={onActiveLevel}
          style={{ transform: `translate(0px, ${geom.levelY.toFixed(2)}px)` }}
        >
          <line
            x1={geom.left}
            y1={0}
            x2={geom.left + geom.innerW}
            y2={0}
            strokeWidth={1.2}
            strokeDasharray="5 6"
          />
          <circle cx={geom.left + geom.innerW - 5} cy={0} r={3} />
          <line
            x1={geom.left}
            y1={0}
            x2={geom.left + geom.innerW}
            y2={0}
            stroke="transparent"
            strokeWidth={12}
          />
        </g>
      ) : null}
      <line
        className="marker-line hover-line"
        x1={hoverX ?? 0}
        y1={geom.top}
        x2={hoverX ?? 0}
        y2={geom.top + geom.innerH}
        visibility={showCross ? "visible" : "hidden"}
      />
      <line
        className="marker-line hover-line"
        x1={geom.left}
        y1={hoverY ?? 0}
        x2={geom.left + geom.innerW}
        y2={hoverY ?? 0}
        visibility={showPrice && showCross ? "visible" : "hidden"}
      />
      {showPrice && showCross && hoverLabel ? (
        <HoverAxisTag
          left={geom.left}
          y={hoverY ?? 0}
          label={hoverLabel}
        />
      ) : null}
      {geom.now ? (
        <g className="now-tag" style={{ opacity: showPrice ? 1 : 0 }}>
          <line
            className="now-line"
            x1={geom.left}
            y1={geom.now.y}
            x2={geom.left + geom.innerW}
            y2={geom.now.y}
            stroke="#f4b000"
            strokeWidth={1.2}
            strokeDasharray="4 3"
          />
          <circle
            cx={geom.now.x}
            cy={geom.now.y}
            r={3.5}
            fill="#f4b000"
            stroke="#ffffff"
            strokeWidth={1.4}
          />
          <rect
            x={geom.left + geom.innerW - 82}
            y={geom.now.tagY - 9}
            width={76}
            height={18}
            rx={4}
            fill="#f4b000"
          />
          <text
            x={geom.left + geom.innerW - 76}
            y={geom.now.tagY + 4}
            fontSize={11}
            fontWeight={600}
          >
            {geom.now.label}
          </text>
        </g>
      ) : null}
      {splitMark ? <SplitGuide geom={geom} x={splitMark.x} label={splitMark.label} /> : null}
      <SaluteTags geom={geom} />
      {geom.marks.map((mark) => (
        <g className="trade-mark" key={`${mark.side}-${mark.date}`}>
          <circle
            cx={mark.x}
            cy={mark.y}
            r="6.5"
            stroke="#ffffff"
            strokeWidth="1.5"
            style={{ fill: mark.side === "buy" ? BUY : SELL }}
          />
          <text
            x={mark.x}
            y={mark.y + 3}
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="700"
            fill="#ffffff"
            style={{ pointerEvents: "none" }}
          >
            {mark.side === "buy" ? "B" : "S"}
          </text>
        </g>
      ))}
      {adjustLabel ? <AdjustTag geom={geom} label={adjustLabel} /> : null}
    </g>
  );
}

/** 悬停纵轴读数：带不透明浅底遮住底层刻度文字，且大数值不冲出左边界。 */
function HoverAxisTag({ left, y, label }: { left: number; y: number; label: string }) {
  const width = Math.max(40, label.length * 6.4 + 10);
  const rx = Math.max(2, left - width - 4);
  return (
    <g className="hover-y-tag" pointerEvents="none">
      <rect x={rx} y={y - 9} width={width} height={18} rx={4} />
      <text className="hover-label" x={rx + width / 2} y={y + 3} textAnchor="middle">
        {label}
      </text>
    </g>
  );
}

/** 图内标明这张线用前复权，避免和当日成交价图混在一起。 */
function AdjustTag({ geom, label }: { geom: Geom; label: string }) {
  const width = Math.max(46, label.length * 12);
  return (
    <g className="adjust-tag" pointerEvents="none">
      <rect x={geom.left + 6} y={geom.top + 4} width={width} height={16} rx={4} fill="#eef0f6" />
      <text x={geom.left + 6 + width / 2} y={geom.top + 15} textAnchor="middle">
        {label}
      </text>
    </g>
  );
}

/** 除权日一条浅灰竖线。靠近左上角的「前复权」时，文字往下让开。 */
function SplitGuide({ geom, x, label }: { geom: Geom; x: number; label: string }) {
  const textW = 52;
  let tx = x + 6;
  let anchor: "start" | "end" = "start";
  if (tx + textW > geom.left + geom.innerW) {
    tx = x - 6;
    anchor = "end";
  }
  const ty = tx < geom.left + 64 && anchor === "start" ? geom.top + 32 : geom.top + 14;
  return (
    <g className="split-mark" pointerEvents="none">
      <line className="split-line" x1={x} y1={geom.top} x2={x} y2={geom.top + geom.innerH} />
      <text x={tx} y={ty} textAnchor={anchor}>{label}</text>
    </g>
  );
}

interface SaluteBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function boxesHit(box: SaluteBox, taken: SaluteBox[]): boolean {
  return taken.some(
    item =>
      box.x < item.x + item.w &&
      box.x + box.w > item.x &&
      box.y < item.y + item.h &&
      box.y + box.h > item.y,
  );
}

/** 徽章互相挡住时整枚上移。买卖都只放两个字母。 */
function layoutSalute(
  geom: Geom,
  x: number,
  y: number,
  taken: SaluteBox[],
): { cx: number; cy: number; pillX: number; pillY: number; box: SaluteBox } {
  const plotRight = geom.left + geom.innerW;
  const cap = SALUTE_CAP_W / 2;
  const cx = Math.max(geom.left + cap, Math.min(x, plotRight - cap));
  let cy = Math.max(geom.top + SALUTE_MARK_R, Math.min(geom.top + geom.innerH - SALUTE_MARK_R, y));
  const place = (centerY: number) => {
    const pillY = centerY - SALUTE_MARK_R;
    const box = { x: cx - cap, y: pillY, w: SALUTE_CAP_W, h: SALUTE_TAG_H };
    return { cx, cy: centerY, pillX: box.x, pillY, box, hit: boxesHit(box, taken) };
  };
  let layout = place(cy);
  if (layout.hit) {
    cy = Math.max(geom.top + SALUTE_MARK_R, cy - SALUTE_TAG_H - 4);
    layout = place(cy);
  }
  return layout;
}

function SaluteTags({ geom }: { geom: Geom }) {
  const tags = saluteTagLayouts(geom);
  if (tags.length === 0) return null;
  return (
    <>
      {tags.map(tag => {
        const sell = tag.side === "sell";
        return (
          <g
            key={tag.key}
            className="trade-mark salute-tag"
            style={{ pointerEvents: "none" }}
          >
            <title>{sell ? "致敬卖出" : "致敬买入"}</title>
            <rect
              x={tag.layout.pillX}
              y={tag.layout.pillY}
              width={SALUTE_CAP_W}
              height={SALUTE_TAG_H}
              rx={SALUTE_MARK_R}
              fill={sell ? SALUTE_SELL : SALUTE}
              stroke="#ffffff"
              strokeWidth={1.5}
            />
            <text x={tag.layout.cx} y={tag.layout.cy + 3} textAnchor="middle" fill="#ffffff">
              {sell ? SALUTE_SELL_LABEL : SALUTE_BUY_LABEL}
            </text>
          </g>
        );
      })}
    </>
  );
}

interface SaluteHover {
  index: number;
  side: "buy" | "sell";
  price: number;
  portion: number | null;
  /** 和成交价不同时，提示写成「拆后」。 */
  plotPrice: number | null;
}

interface SaluteTagLayout {
  key: string;
  side: "buy" | "sell";
  price: number;
  date: string;
  index: number;
  portion: number | null;
  box: SaluteBox;
  layout: { cx: number; cy: number; pillX: number; pillY: number };
}

/** 徽章布局。悬停命中和绘制共用，避免文字位置和热区错开。 */
function saluteTagLayouts(geom: Geom): SaluteTagLayout[] {
  if (geom.xs.length === 0) return [];
  const items = [
    ...(geom.salute
      ? [{ ...geom.salute, side: "buy" as const, portion: null as number | null }]
      : []),
    ...geom.saluteSells.map(item => ({ ...item, side: "sell" as const })),
  ];
  const taken: SaluteBox[] = [];
  return items.map(item => {
    const layout = layoutSalute(geom, item.x, item.y, taken);
    taken.push(layout.box);
    return {
      key: `${item.side}-${item.date}`,
      side: item.side,
      price: item.price,
      date: item.date,
      index: geom.xs.indexOf(item.x),
      portion: item.portion,
      box: layout.box,
      layout,
    };
  });
}

/** 指针在徽章上时用这一笔；否则十字线落到成交日也补上。 */
function saluteUnderPointer(
  geom: Geom,
  x: number,
  y: number,
  date: string,
  split: ForwardSplit | null,
): SaluteHover | null {
  const tags = saluteTagLayouts(geom);
  const pad = 4;
  const hit = tags.find(
    tag =>
      x >= tag.box.x - pad &&
      x <= tag.box.x + tag.box.w + pad &&
      y >= tag.box.y - pad &&
      y <= tag.box.y + tag.box.h + pad,
  );
  const tag = hit ?? tags.find(item => item.date === date);
  if (!tag || tag.index < 0) return null;
  const plot = tag.side === "buy" ? forwardClose(tag.date, tag.price, split) : tag.price;
  const plotPrice = Math.abs(plot - tag.price) > 1e-9 ? plot : null;
  return { index: tag.index, side: tag.side, price: tag.price, portion: tag.portion, plotPrice };
}

function TipBody({
  name,
  code,
  rows,
  index,
  digits,
  indexTip,
  rangePoints,
  rangePeak,
  mark,
  salute,
  splitNote = null,
  pe,
}: {
  name: string;
  code: string;
  rows: readonly IndexClosePoint[];
  index: number;
  digits: number;
  indexTip: boolean;
  rangePoints: readonly IndexClosePoint[];
  rangePeak: SeriesPeak | null;
  mark?: { side: "buy" | "sell"; price: number; note: BuyPointNote | null };
  salute: SaluteHover | null;
  splitNote?: string | null;
  pe: PeHoverStats | null;
}) {
  const point = rows[index];
  if (!point) return null;
  const peak = rangePeak?.peak ?? 0;
  const peakDate = rangePeak?.peakDate ?? point.tradeDate;
  // 缩放和平移只改变可见点，不改变所选时间范围的收益基准。
  const base = rangePoints[0]?.close ?? point.close;
  const cumulative = base === 0 ? 0 : (point.close / base - 1) * 100;
  const fromPeak = peak > 0 ? (point.close / peak - 1) * 100 : 0;
  const cumulativeStart = rangePoints[0]?.tradeDate ?? point.tradeDate;
  const cumulativeLabel = `自 ${slashDate(cumulativeStart)} 以来累计涨跌`;
  const summary = (
    <>
      <div>
        <em>收盘价{indexTip ? "：" : ""}</em>
        {fmtClose(point.close, digits)}
      </div>
      <div>
        <em>{cumulativeLabel}{indexTip ? "：" : ""}</em>
        <Pct value={cumulative} />
      </div>
      <div>
        <em>距离最高点（{slashDate(peakDate)}）{indexTip ? "：" : ""}</em>
        <Pct value={fromPeak} />
      </div>
    </>
  );
  return (
    <>
      {indexTip ? (
        <div className="tip-group">
          <i className="tip-dot title" />
          <div>
            <div className="tip-title">
              <b>{name}</b> <span className="tip-code">（{code}）</span>
            </div>
            <div className="tip-date">{slashDate(point.tradeDate)}</div>
          </div>
        </div>
      ) : (
        <>
          <div className="tip-title">
            <i className="tip-dot" />
            <b>
              {name}（{code}）
            </b>
          </div>
          <div className="tip-date">{slashDate(point.tradeDate)}</div>
        </>
      )}
      {indexTip ? (
        <div className="tip-group tip-summary">
          <i className="tip-dot price" />
          <div>{summary}</div>
        </div>
      ) : summary}
      {mark ? (
        <div
          className={mark.side === "buy" ? "tip-trade buy" : "tip-trade sell"}
        >
          <em>{mark.side === "buy" ? "买入 B" : "卖出 S"}</em>
          {fmtClose(mark.price, digits)}
        </div>
      ) : null}
      {mark?.note ? <BuyNote note={mark.note} /> : null}
      {salute ? <SaluteNote salute={salute} digits={digits} /> : null}
      {splitNote ? (
        <div className="tip-salute">
          <div>{splitNote}</div>
        </div>
      ) : null}
      {pe ? <PeNote stats={pe} /> : null}
    </>
  );
}

function SaluteNote({ salute, digits }: { salute: SaluteHover; digits: number }) {
  const sell = salute.side === "sell";
  return (
    <div className={sell ? "tip-salute sell" : "tip-salute buy"}>
      <div>
        <em>{sell ? "E大致敬卖出：" : "E大致敬买入："}</em>
        {fmtClose(salute.price, digits)}
        {salute.plotPrice != null ? `（拆后 ${fmtClose(salute.plotPrice, digits)}）` : ""}
      </div>
      {sell && salute.portion != null ? (
        <div>
          <em>本次卖出占比：</em>
          {salute.portion}%
        </div>
      ) : null}
    </div>
  );
}

function SeriesLegend({
  priceOn,
  peOn,
  peMissing = false,
  onToggle,
}: {
  priceOn: boolean;
  peOn: boolean;
  peMissing?: boolean;
  onToggle: (key: "price" | "pe") => void;
}) {
  return (
    <div className="series-legend" role="group" aria-label="折线">
      <button
        type="button"
        aria-pressed={priceOn}
        className={priceOn ? undefined : "off"}
        onClick={() => onToggle("price")}
      >
        <i className="swatch price" />
        点位
      </button>
      {peMissing ? (
        <span className="series-legend-note">
          <i className="swatch pe" />
          暂无市盈率
        </span>
      ) : (
        <button
          type="button"
          aria-pressed={peOn}
          className={peOn ? undefined : "off"}
          onClick={() => onToggle("pe")}
        >
          <i className="swatch pe" />
          市盈率
        </button>
      )}
    </div>
  );
}

function PeNote({ stats }: { stats: PeHoverStats }) {
  return (
    <div className="tip-pe">
      <div className="tip-pe-group">
        <i className="dot gold" />
        <div>
          <div>
            <b>市盈率：</b> {stats.peTtm.toFixed(2)}
          </div>
          <div className="sub">历史分位： {stats.historyRank.toFixed(2)}%</div>
          <div className="sub">5 年分位： {stats.fiveYearRank.toFixed(2)}%</div>
          <div className="sub">10 年分位： {stats.tenYearRank.toFixed(2)}%</div>
        </div>
      </div>
      <div className="tip-pe-group">
        <i className="dot pink" />
        <div>
          <div>
            <b>市盈率 5 年均值：</b> {stats.fiveYearMean.toFixed(2)}
          </div>
          <div className="sub">
            现值偏离： <Pct value={stats.fiveYearGap} />
          </div>
        </div>
      </div>
      <div className="tip-pe-group">
        <i className="dot brown" />
        <div>
          <div>
            <b>市盈率 10 年均值：</b> {stats.tenYearMean.toFixed(2)}
          </div>
          <div className="sub">
            现值偏离： <Pct value={stats.tenYearGap} />
          </div>
        </div>
      </div>
    </div>
  );
}

function BuyNote({ note }: { note: BuyPointNote }) {
  return (
    <div className="tip-buy-note">
      <span>
        <small>市盈率（PE-TTM）</small>
        <strong>{note.peTtm.toFixed(2)} 倍</strong>
      </span>
      <span>
        <small>距上一买点</small>
        <strong>{note.gapLabel}</strong>
      </span>
    </div>
  );
}

function Pct({ value }: { value: number }) {
  const kind = value < -0.005 ? "down" : value > 0.005 ? "up" : "flat";
  return (
    <span
      className={kind}
    >{`${value > 0 ? "+" : ""}${value.toFixed(2)}%`}</span>
  );
}
