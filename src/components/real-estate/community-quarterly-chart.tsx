'use client';

import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';

import { EDITORIAL_DECOMPOSITION_PALETTE } from '@/lib/charts/sharp-chart-theme';
import type {
  CommunityQuarterRow,
  QuarterCompareMode,
} from '@/lib/real-estate/community-quarterly';

import {
  formatSignedQuarterPct,
  formatSignedYuan,
  formatYuan,
  quarterlyToneClass,
} from './community-quarterly-drilldown';

const DEFAULT_CHART_W = 980;
const DESKTOP_CHART_H = 300;
const MOBILE_CHART_H = 225;
const PAD_R = 16;
const PAD_T = 18;
const PAD_B = 32;

interface HoverState {
  index: number;
  x: number;
  y: number;
  source: 'mouse' | 'keyboard';
}

export interface CommunityQuarterlyChartProps {
  communityName: string;
  mode: QuarterCompareMode;
  rows: CommunityQuarterRow[];
  selectedQuarter: string | null;
  onSelectQuarter: (quarter: string) => void;
  registerColumnRef: (quarter: string, el: SVGGElement | null) => void;
}

/** 计算整洁的 Y 轴刻度步长（%）。 */
function pickNiceStep(span: number): number {
  const candidates = [1, 2, 5, 10, 15, 20, 25];
  return candidates.find(step => span / step <= 5) ?? 25;
}

/** 计算正负堆叠柱体与折线的 Y 轴范围与刻度。 */
function computeYAxisScale(rows: CommunityQuarterRow[], mode: QuarterCompareMode) {
  const highs: number[] = [0];
  const lows: number[] = [0];
  for (const row of rows) {
    const summary = mode === 'qoq' ? row.qoq : row.yoy;
    if (!summary || summary.deltaPct === null) continue;
    const pe = summary.priceEffectPct ?? 0;
    const se = summary.structureEffectPct ?? 0;
    highs.push(Math.max(0, pe) + Math.max(0, se), summary.deltaPct);
    lows.push(Math.min(0, pe) + Math.min(0, se), summary.deltaPct);
  }
  const rawMax = Math.max(...highs);
  const rawMin = Math.min(...lows);
  const step = pickNiceStep(Math.max(2, rawMax - rawMin));
  const yMax = Math.ceil((rawMax + step * 0.25) / step) * step;
  const yMin = Math.floor((rawMin - step * 0.25) / step) * step;
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-6; v += step) {
    ticks.push(v);
  }
  return { yMin, yMax, ticks };
}

/** 构造连续有效季度的纯墨黑折线路径（缺期显式断线）。 */
function buildLinePath(
  rows: CommunityQuarterRow[],
  mode: QuarterCompareMode,
  xOf: (idx: number) => number,
  yOf: (val: number) => number
): string {
  let path = '';
  let inSegment = false;
  rows.forEach((row, idx) => {
    const summary = mode === 'qoq' ? row.qoq : row.yoy;
    if (!summary || summary.deltaPct === null) {
      inSegment = false;
      return;
    }
    path += `${inSegment ? 'L' : 'M'}${xOf(idx).toFixed(1)},${yOf(summary.deltaPct).toFixed(1)} `;
    inSegment = true;
  });
  return path.trim();
}

/** 渲染单个正负堆叠分项柱矩形。 */
function buildStackedRects(
  cx: number,
  barW: number,
  pePct: number,
  sePct: number,
  yOf: (val: number) => number
): Array<{ key: string; y: number; h: number; fill: string }> {
  let posCursor = 0;
  let negCursor = 0;
  const rects: Array<{ key: string; y: number; h: number; fill: string }> = [];
  const entries: Array<{ key: string; val: number; fill: string }> = [
    { key: 'pe', val: pePct, fill: EDITORIAL_DECOMPOSITION_PALETTE.price },
    { key: 'se', val: sePct, fill: EDITORIAL_DECOMPOSITION_PALETTE.structure },
  ];

  for (const item of entries) {
    if (Math.abs(item.val) < 0.02) continue;
    if (item.val > 0) {
      const yTop = yOf(posCursor + item.val);
      const yBot = yOf(posCursor);
      posCursor += item.val;
      rects.push({ key: item.key, y: yTop, h: Math.max(1.5, yBot - yTop), fill: item.fill });
    } else {
      const yTop = yOf(negCursor);
      const yBot = yOf(negCursor + item.val);
      negCursor += item.val;
      rects.push({ key: item.key, y: yTop, h: Math.max(1.5, yBot - yTop), fill: item.fill });
    }
  }
  return rects;
}

/** 悬浮提示卡片：展示当季均价、整体变动、价格效应与结构效应。 */
function QuarterlyHoverTooltip({
  row,
  mode,
  x,
  y,
}: {
  row: CommunityQuarterRow;
  mode: QuarterCompareMode;
  x: number;
  y: number;
}) {
  const summary = mode === 'qoq' ? row.qoq : row.yoy;
  if (!summary) return null;
  const modeWord = mode === 'qoq' ? '环比' : '同比';
  const hasMatched = summary.matchedPlanCount > 0;
  const left = typeof window !== 'undefined' && x + 250 > window.innerWidth ? x - 244 : x + 14;
  const maxTop = typeof window !== 'undefined' ? Math.max(12, window.innerHeight - 176) : y;
  const top = Math.max(12, Math.min(maxTop, y - 78));

  return (
    <div
      className="re-q-hover-tip"
      role="status"
      style={{ left: Math.max(12, left), top }}
    >
      <div className="re-q-hover-head">
        <strong>{row.quarter}</strong>
        <span>对比 {summary.baseQuarter}</span>
      </div>
      <div className="re-q-hover-row">
        <span className="re-q-hover-lbl">当季均价</span>
        <strong>
          {formatYuan(row.avgPriceYuan)} 元/㎡ ({row.dealCount}套)
        </strong>
      </div>
      <div className="re-q-hover-row">
        <span className="re-q-hover-lbl">
          <span
            className="re-q-hover-dot"
            style={{ background: EDITORIAL_DECOMPOSITION_PALETTE.totalLine }}
          />
          整体{modeWord}
        </span>
        <strong className={quarterlyToneClass(summary.deltaYuan)}>
          {formatSignedQuarterPct(summary.deltaPct)} ({formatSignedYuan(summary.deltaYuan)}元)
        </strong>
      </div>
      <div className="re-q-hover-row">
        <span className="re-q-hover-lbl">
          <span
            className="re-q-hover-dot"
            style={{ background: EDITORIAL_DECOMPOSITION_PALETTE.price }}
          />
          价格效应
        </span>
        <strong
          className={
            hasMatched ? quarterlyToneClass(summary.priceEffectYuan) : 're-q-flat'
          }
        >
          {hasMatched
            ? `${formatSignedQuarterPct(summary.priceEffectPct)} (${formatSignedYuan(
                summary.priceEffectYuan
              )}元)`
            : '—'}
        </strong>
      </div>
      <div className="re-q-hover-row">
        <span className="re-q-hover-lbl">
          <span
            className="re-q-hover-dot"
            style={{ background: EDITORIAL_DECOMPOSITION_PALETTE.structure }}
          />
          结构效应
        </span>
        <strong className={quarterlyToneClass(summary.structureEffectYuan)}>
          {formatSignedQuarterPct(summary.structureEffectPct)} (
          {formatSignedYuan(summary.structureEffectYuan)}元)
        </strong>
      </div>
    </div>
  );
}

/**
 * 刊物风季度均价拆解柱线图：
 * 正负堆叠柱体拆出「价格效应」与「结构效应」，纯墨黑折线叠加展示「整体环比/同比」，
 * 点击任意季度点位或柱区即可无缝展开该季度的分户型三线表拆解。
 */
export function CommunityQuarterlyChart({
  communityName,
  mode,
  rows,
  selectedQuarter,
  onSelectQuarter,
  registerColumnRef,
}: CommunityQuarterlyChartProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  // 捕获阶段跟踪最近一次输入方式：任何键盘事件切为 true，任何指针按下切为 false，彻底避免重复点击残留状态
  const lastInputWasKeyboardRef = useRef(true);
  const [chartW, setChartW] = useState(DEFAULT_CHART_W);
  const [hover, setHover] = useState<HoverState | null>(null);
  const [kbFocusQuarter, setKbFocusQuarter] = useState<string | null>(null);
  const modeWord = mode === 'qoq' ? '环比' : '同比';
  const validRows = rows.filter(r => (mode === 'qoq' ? r.qoq : r.yoy) !== null);
  const hasValidRows = validRows.length > 0;

  useEffect(() => {
    const onGlobalKeyDown = () => {
      lastInputWasKeyboardRef.current = true;
    };
    const onGlobalPointerDown = () => {
      lastInputWasKeyboardRef.current = false;
    };
    window.addEventListener('keydown', onGlobalKeyDown, true);
    window.addEventListener('pointerdown', onGlobalPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onGlobalKeyDown, true);
      window.removeEventListener('pointerdown', onGlobalPointerDown, true);
    };
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!hasValidRows || !el || typeof ResizeObserver === 'undefined') return;
    const syncWidth = () => {
      const w = el.clientWidth;
      if (w > 0) setChartW(Math.round(Math.max(320, Math.min(DEFAULT_CHART_W, w))));
    };
    syncWidth();
    const ro = new ResizeObserver(syncWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasValidRows]);

  if (!hasValidRows) {
    return (
      <div className="re-q-chart-empty">
        {communityName} 当前范围暂无可计算的季度{modeWord}数据，可切换口径或年份查看。
      </div>
    );
  }

  const isCompact = chartW < 520;
  const chartH = isCompact ? MOBILE_CHART_H : DESKTOP_CHART_H;
  const padL = isCompact ? 42 : 52;
  const plotW = chartW - padL - PAD_R;
  const plotH = chartH - PAD_T - PAD_B;
  const slotW = plotW / Math.max(1, rows.length);
  const barW = Math.min(isCompact ? 24 : 34, Math.max(10, slotW * 0.28));
  const { yMin, yMax, ticks } = computeYAxisScale(rows, mode);
  const xOf = (idx: number) => padL + slotW * (idx + 0.5);
  const yOf = (val: number) => PAD_T + ((yMax - val) / (yMax - yMin)) * plotH;
  const zeroY = yOf(0);
  const linePath = buildLinePath(rows, mode, xOf, yOf);
  const formatQuarterTick = (quarter: string) =>
    (isCompact && rows.length > 4) || rows.length > 8
      ? quarter.slice(2).replace('-', '')
      : quarter;

  const handlePointerDown = (e: PointerEvent<SVGGElement>) => {
    lastInputWasKeyboardRef.current = false;
    if (e.pointerType !== 'mouse') {
      setHover(null);
    }
  };

  // 仅响应支持真实悬停的鼠标指针移动，屏蔽触屏轻点后浏览器派发的兼容 mousemove 事件
  const handlePointerMove = (idx: number, e: PointerEvent<SVGGElement>) => {
    if (e.pointerType !== 'mouse') return;
    setHover({ index: idx, x: e.clientX, y: e.clientY, source: 'mouse' });
  };

  const handlePointerLeave = (e: PointerEvent<SVGGElement | HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    setHover(prev => (prev?.source === 'mouse' ? null : prev));
  };

  const handleFocus = (idx: number, quarter: string, e: FocusEvent<SVGGElement>) => {
    if (!lastInputWasKeyboardRef.current) {
      setKbFocusQuarter(null);
      return;
    }
    setKbFocusQuarter(quarter);
    const rect = e.currentTarget.getBoundingClientRect();
    setHover({
      index: idx,
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      source: 'keyboard',
    });
  };

  const handleBlur = () => {
    setKbFocusQuarter(null);
    setHover(prev => (prev?.source === 'keyboard' ? null : prev));
  };

  const handleKeyDown = (quarter: string, e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectQuarter(quarter);
    }
  };

  const hoveredRow = hover !== null ? rows[hover.index] : undefined;

  return (
    <div
      ref={stageRef}
      className="re-q-chart-stage"
      onPointerLeave={handlePointerLeave}
    >
      <svg
        className="re-q-svg"
        viewBox={`0 0 ${chartW} ${chartH}`}
        role="group"
        aria-label={`${communityName}季度${modeWord}结构拆解图`}
      >
        {ticks.map(v => {
          const y = yOf(v);
          const isZero = Math.abs(v) < 1e-6;
          const lbl = isZero ? '0%' : `${v > 0 ? '+' : '−'}${Math.abs(v)}%`;
          return (
            <g key={v}>
              <line
                x1={padL}
                y1={y}
                x2={chartW - PAD_R}
                y2={y}
                stroke={
                  isZero
                    ? 'var(--editorial-zero, #333842)'
                    : 'var(--editorial-hairline, #eceef2)'
                }
                strokeWidth={1}
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="re-q-axis-text"
              >
                {lbl}
              </text>
            </g>
          );
        })}

        {rows.map((row, idx) => {
          const summary = mode === 'qoq' ? row.qoq : row.yoy;
          const cx = xOf(idx);
          const xLeft = padL + slotW * idx;
          const isSelected = selectedQuarter === row.quarter;
          if (!summary || summary.deltaPct === null) {
            return (
              <text
                key={row.quarter}
                x={cx}
                y={chartH - 10}
                textAnchor="middle"
                className="re-q-axis-text"
              >
                {formatQuarterTick(row.quarter)}
              </text>
            );
          }
          const rects = buildStackedRects(
            cx,
            barW,
            summary.priceEffectPct ?? 0,
            summary.structureEffectPct ?? 0,
            yOf
          );
          return (
            <g
              key={row.quarter}
              className={`re-q-col${isSelected ? ' is-selected' : ''}`}
            >
              <rect
                className="re-q-col-bg"
                x={xLeft + 4}
                y={PAD_T}
                width={Math.max(10, slotW - 8)}
                height={plotH}
                rx={2}
              />
              {rects.map(r => (
                <rect
                  key={r.key}
                  x={cx - barW / 2}
                  y={r.y}
                  width={barW}
                  height={r.h}
                  rx={1}
                  fill={r.fill}
                />
              ))}
              <text
                x={cx}
                y={chartH - 10}
                textAnchor="middle"
                className={`re-q-axis-text${isSelected ? ' is-selected' : ''}`}
              >
                {formatQuarterTick(row.quarter)}
              </text>
            </g>
          );
        })}

        <line
          x1={padL}
          y1={zeroY}
          x2={chartW - PAD_R}
          y2={zeroY}
          stroke="var(--editorial-zero, #333842)"
          strokeWidth={1}
        />

        {linePath ? (
          <path
            d={linePath}
            fill="none"
            stroke={EDITORIAL_DECOMPOSITION_PALETTE.totalLine}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}

        {rows.map((row, idx) => {
          const summary = mode === 'qoq' ? row.qoq : row.yoy;
          if (!summary || summary.deltaPct === null) return null;
          const cx = xOf(idx);
          const cy = yOf(summary.deltaPct);
          const xLeft = padL + slotW * idx;
          const isSelected = selectedQuarter === row.quarter;
          const isKbFocus = kbFocusQuarter === row.quarter;
          const hasMatched = summary.matchedPlanCount > 0;
          const accessibleSummary =
            `查看 ${row.quarter} ${modeWord}拆解：` +
            `均价 ${formatYuan(row.avgPriceYuan)} 元/㎡（${row.dealCount} 套），` +
            `整体${modeWord} ${formatSignedQuarterPct(summary.deltaPct)}（${formatSignedYuan(summary.deltaYuan)} 元），` +
            `价格效应 ${
              hasMatched
                ? `${formatSignedQuarterPct(summary.priceEffectPct)}（${formatSignedYuan(summary.priceEffectYuan)} 元）`
                : '无共同户型'
            }，` +
            `结构效应 ${formatSignedQuarterPct(summary.structureEffectPct)}（${formatSignedYuan(summary.structureEffectYuan)} 元）`;
          return (
            <g
              key={`hit-${row.quarter}`}
              ref={el => registerColumnRef(row.quarter, el)}
              className={`re-q-hit-col${isSelected ? ' is-selected' : ''}${
                isKbFocus ? ' is-kb-focus' : ''
              }`}
              tabIndex={0}
              role="button"
              aria-pressed={isSelected}
              aria-label={accessibleSummary}
              onPointerDown={handlePointerDown}
              onPointerMove={e => handlePointerMove(idx, e)}
              onPointerLeave={handlePointerLeave}
              onFocus={e => handleFocus(idx, row.quarter, e)}
              onBlur={handleBlur}
              onClick={() => onSelectQuarter(row.quarter)}
              onKeyDown={e => handleKeyDown(row.quarter, e)}
            >
              <rect
                x={xLeft + 4}
                y={PAD_T}
                width={Math.max(10, slotW - 8)}
                height={plotH}
                fill="transparent"
              />
              <circle
                className="re-q-dot"
                cx={cx}
                cy={cy}
                r={isSelected ? 5.2 : 3.8}
                fill="var(--bg-card)"
                stroke={EDITORIAL_DECOMPOSITION_PALETTE.totalLine}
                strokeWidth={isSelected ? 2.4 : 1.9}
              />
            </g>
          );
        })}
      </svg>

      {hover && hoveredRow ? (
        <QuarterlyHoverTooltip
          row={hoveredRow}
          mode={mode}
          x={hover.x}
          y={hover.y}
        />
      ) : null}
    </div>
  );
}
