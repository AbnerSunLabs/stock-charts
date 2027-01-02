'use client';

import { useEffect, useState, type KeyboardEvent } from 'react';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { formatCompactCny, formatCny } from '@/lib/family-finance/format';
import { FAMILY_MENTAL_RING_COLORS } from '@/lib/family-finance/chart-colors';
import type {
  MentalAccountPriority,
  MentalGoalOverview,
  MentalGoalRingTier,
} from '@/types/family-finance';

const TIER_SUBTITLE: Record<MentalAccountPriority, string> = {
  P0: '近期兜底',
  P1: '中期规划',
  P2: '长期基石',
};

const RING_RADII: Record<MentalAccountPriority, number> = {
  P0: 84,
  P1: 65,
  P2: 46,
};

const RING_VIEWBOX = 248;
const RING_CENTER = RING_VIEWBOX / 2;
const RING_STROKE_WIDTH = 11;

const CARDINAL_TICKS: readonly { angleDeg: number; label: string }[] = [
  { angleDeg: -90, label: '0%' },
  { angleDeg: 0, label: '25%' },
  { angleDeg: 90, label: '50%' },
  { angleDeg: 180, label: '75%' },
];

interface FamilyMentalGoalsRingsChartProps {
  overview: MentalGoalOverview;
  selectedPriority: MentalAccountPriority | null;
  onSelectPriority: (priority: MentalAccountPriority | null) => void;
}

function formatRatioPct(ratio: number, digits = 1): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

/** 紧凑人民币展示（保留 ¥ 符号，隐藏态直接返回 **** 不带符号）。 */
function formatRingCompactCny(amount: number, visible: boolean): string {
  const formatted = formatCompactCny(amount, { visible });
  return visible ? `¥${formatted}` : formatted;
}

function polarPoint(radius: number, angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: RING_CENTER + radius * Math.cos(rad),
    y: RING_CENTER + radius * Math.sin(rad),
  };
}

/** 刊物白纸风 Tooltip（对齐楼市观察 .re-tooltip，隐藏态不泄露金额与缺口）。 */
function MentalRingTooltip({
  tier,
  amountsVisible,
}: {
  tier: MentalGoalRingTier;
  amountsVisible: boolean;
}) {
  const color = FAMILY_MENTAL_RING_COLORS[tier.priority];
  const diffPct = (tier.depositRatio - tier.weightedTimeRatio) * 100;
  const paceNote =
    tier.accountCount === 0
      ? '当前档位暂无心理账户'
      : diffPct > 0.005
        ? `整体领先计划 +${diffPct.toFixed(1)}%`
        : diffPct < -0.005
          ? `整体落后计划 ${diffPct.toFixed(1)}%`
          : '整体与计划同步';

  return (
    <div
      className="family-editorial-tooltip family-mental-rings-tooltip"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="family-editorial-tooltip__head">
        <span>
          {tier.priority} · {TIER_SUBTITLE[tier.priority]}
        </span>
        <span className="family-editorial-tooltip__date">{tier.accountCount} 个目标</span>
      </div>
      <div className="family-editorial-tooltip__row">
        <span className="family-editorial-tooltip__label">
          <span
            className="family-editorial-tooltip__chip"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
          已达成
        </span>
        <span className="family-editorial-tooltip__val">
          {formatCny(tier.currentSum, { visible: amountsVisible })}
        </span>
      </div>
      <div className="family-editorial-tooltip__row">
        <span className="family-editorial-tooltip__label">目标合计</span>
        <span className="family-editorial-tooltip__val">
          {formatCny(tier.targetSum, { visible: amountsVisible })}
        </span>
      </div>
      <div className="family-editorial-tooltip__row">
        <span className="family-editorial-tooltip__label">距目标还差</span>
        <span className="family-editorial-tooltip__val">
          {formatCny(tier.remainingSum, { visible: amountsVisible })}
        </span>
      </div>
      <div className="family-editorial-tooltip__note">
        完成 {formatRatioPct(tier.depositRatio, 2)} · 计划 {formatRatioPct(tier.weightedTimeRatio, 1)} · {paceNote}
      </div>
    </div>
  );
}

/** 顶部无框四列刊物 KPI 摘要（对齐楼市观察 / 经济观察 .family-editorial-kpi-grid）。 */
function MentalOverviewKpiStrip({
  overview,
  amountsVisible,
}: {
  overview: MentalGoalOverview;
  amountsVisible: boolean;
}) {
  const { ahead, on_track: onTrack, behind } = overview.paceCounts;
  return (
    <div className="family-editorial-kpi-grid family-mental-rings-kpi">
      <div className="family-editorial-kpi-card">
        <span className="family-editorial-kpi-meta">
          总体攒钱进度 · 计划 {formatRatioPct(overview.totalWeightedTimeRatio, 1)}
        </span>
        <span className="family-editorial-kpi-val">
          {formatRatioPct(overview.totalDepositRatio, 2)}
        </span>
      </div>
      <div className="family-editorial-kpi-card">
        <span className="family-editorial-kpi-meta">已攒合计</span>
        <span className="family-editorial-kpi-val">
          {formatRingCompactCny(overview.totalCurrent, amountsVisible)}
        </span>
      </div>
      <div className="family-editorial-kpi-card">
        <span className="family-editorial-kpi-meta">总目标合计</span>
        <span className="family-editorial-kpi-val">
          {formatRingCompactCny(overview.totalTarget, amountsVisible)}
        </span>
      </div>
      <div className="family-editorial-kpi-card">
        <span className="family-editorial-kpi-meta">节奏分布（共 {overview.totalAccounts} 项）</span>
        <span className="family-editorial-kpi-val family-mental-rings-pace-summary">
          <span className="is-ahead">{ahead} 领先</span>
          <span className="family-mental-rings-pace-sep" aria-hidden="true">·</span>
          <span className="is-sync">{onTrack} 同步</span>
          <span className="family-mental-rings-pace-sep" aria-hidden="true">·</span>
          <span className="is-behind">{behind} 落后</span>
        </span>
      </div>
    </div>
  );
}

/** 单道同心环弧线与计划时间锚点。 */
function RingArcItem({
  tier,
  focusPriority,
  selectedPriority,
  onHover,
  onToggle,
}: {
  tier: MentalGoalRingTier;
  focusPriority: MentalAccountPriority | null;
  selectedPriority: MentalAccountPriority | null;
  onHover: (priority: MentalAccountPriority | null) => void;
  onToggle: (tier: MentalGoalRingTier) => void;
}) {
  const r = RING_RADII[tier.priority];
  const circumference = 2 * Math.PI * r;
  const color = FAMILY_MENTAL_RING_COLORS[tier.priority];
  // 低百分比但已有存款时保留 3.5px 可见细段，防止 1%–2% 视觉消失
  const arcLength =
    tier.currentSum > 0 ? Math.max(circumference * tier.depositRatio, 3.5) : 0;
  const timePoint = polarPoint(r, -90 + tier.weightedTimeRatio * 360);
  const dimmed = focusPriority !== null && focusPriority !== tier.priority;
  const interactive = tier.accountCount > 0;

  const handleKeyDown = (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggle(tier);
    }
  };

  return (
    <g
      className={`family-mental-rings-arc-group${dimmed ? ' is-dimmed' : ''}${interactive ? ' is-clickable' : ''}`}
      tabIndex={interactive ? 0 : undefined}
      role={interactive ? 'button' : undefined}
      aria-pressed={interactive ? selectedPriority === tier.priority : undefined}
      aria-label={`${tier.priority} ${TIER_SUBTITLE[tier.priority]}，完成 ${formatRatioPct(tier.depositRatio, 2)}`}
      onMouseEnter={() => onHover(tier.priority)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(tier.priority)}
      onBlur={() => onHover(null)}
      onClick={() => onToggle(tier)}
      onKeyDown={interactive ? handleKeyDown : undefined}
    >
      <circle
        cx={RING_CENTER}
        cy={RING_CENTER}
        r={r}
        fill="none"
        stroke="var(--editorial-hairline, #eceef2)"
        strokeWidth={RING_STROKE_WIDTH}
      />
      {arcLength > 0 ? (
        <circle
          cx={RING_CENTER}
          cy={RING_CENTER}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={RING_STROKE_WIDTH}
          strokeLinecap="butt"
          strokeDasharray={`${arcLength} ${circumference}`}
          transform={`rotate(-90 ${RING_CENTER} ${RING_CENTER})`}
        />
      ) : null}
      {/* 计划时间应达锚点（与楼市观察 sharpActiveDot 同源） */}
      {tier.accountCount > 0 && tier.weightedTimeRatio > 0 ? (
        <circle
          cx={timePoint.x}
          cy={timePoint.y}
          r={3.2}
          fill="var(--editorial-ink, #1a1a1a)"
          stroke="var(--bg-card, #ffffff)"
          strokeWidth={1.6}
        />
      ) : null}
    </g>
  );
}

/** 同心防线环 SVG 本体（锐利刊物风：直角端头、发丝刻度、时间应达锚点）。 */
function ConcentricRingsSvg({
  overview,
  activeTier,
  selectedPriority,
  onHover,
  onToggle,
}: {
  overview: MentalGoalOverview;
  activeTier: MentalGoalRingTier | null;
  selectedPriority: MentalAccountPriority | null;
  onHover: (priority: MentalAccountPriority | null) => void;
  onToggle: (tier: MentalGoalRingTier) => void;
}) {
  const selectedTier =
    selectedPriority !== null
      ? overview.tiers.find(t => t.priority === selectedPriority) ?? null
      : null;
  const focusTier = activeTier ?? selectedTier;
  const focusPriority = focusTier?.priority ?? null;
  const centerPct = focusTier
    ? formatRatioPct(focusTier.depositRatio, 2)
    : formatRatioPct(overview.totalDepositRatio, 2);
  const centerLabel = focusTier
    ? `${focusTier.priority} ${TIER_SUBTITLE[focusTier.priority]}`
    : '家庭总进度';

  return (
    <svg
      className="family-mental-rings-svg"
      viewBox={`0 0 ${RING_VIEWBOX} ${RING_VIEWBOX}`}
      role="img"
      aria-label={`家庭心理账户同心防线进度图，总体进度 ${formatRatioPct(overview.totalDepositRatio, 2)}`}
    >
      {/* 刊物刻度须：0% / 25% / 50% / 75% 精密参考点 */}
      {CARDINAL_TICKS.map(tick => {
        const inner = polarPoint(93, tick.angleDeg);
        const outer = polarPoint(97, tick.angleDeg);
        const textPt = polarPoint(111, tick.angleDeg);
        return (
          <g key={tick.label} aria-hidden="true">
            <line
              x1={inner.x}
              y1={inner.y}
              x2={outer.x}
              y2={outer.y}
              stroke="var(--editorial-border, #d9dde6)"
              strokeWidth={1}
            />
            <text
              x={textPt.x}
              y={textPt.y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={9.5}
              fill="var(--editorial-ink-3, #858c99)"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {tick.label}
            </text>
          </g>
        );
      })}

      {overview.tiers.map(tier => (
        <RingArcItem
          key={tier.priority}
          tier={tier}
          focusPriority={focusPriority}
          selectedPriority={selectedPriority}
          onHover={onHover}
          onToggle={onToggle}
        />
      ))}

      {/* 12 点起止发丝分割线，强化刊物锐利切口 */}
      <line
        x1={RING_CENTER}
        y1={RING_CENTER - 90}
        x2={RING_CENTER}
        y2={RING_CENTER - 40}
        stroke="var(--bg-card, #ffffff)"
        strokeWidth={1.4}
        pointerEvents="none"
      />

      <text
        x={RING_CENTER}
        y={RING_CENTER - 7}
        textAnchor="middle"
        dominantBaseline="central"
        className="family-mental-rings-center-val"
      >
        {centerPct}
      </text>
      <text
        x={RING_CENTER}
        y={RING_CENTER + 12}
        textAnchor="middle"
        dominantBaseline="central"
        className="family-mental-rings-center-label"
      >
        {centerLabel}
      </text>
    </svg>
  );
}

/** 刊物三线表明细（无外框，1px 深墨顶底线 + 极淡发丝行线，点击联动筛选左侧水滴）。 */
function MentalTiersEditorialTable({
  tiers,
  selectedPriority,
  hoveredPriority,
  amountsVisible,
  onHover,
  onToggle,
}: {
  tiers: MentalGoalRingTier[];
  selectedPriority: MentalAccountPriority | null;
  hoveredPriority: MentalAccountPriority | null;
  amountsVisible: boolean;
  onHover: (priority: MentalAccountPriority | null) => void;
  onToggle: (tier: MentalGoalRingTier) => void;
}) {
  return (
    <div className="family-mental-rings-table-wrap">
      <div className="family-mental-rings-table-head" aria-hidden="true">
        <span>防线层级</span>
        <span className="is-num">完成 / 计划</span>
        <span className="is-num">已攒 / 目标</span>
        <span className="is-num">距目标</span>
      </div>
      <div className="family-mental-rings-table-body" role="group" aria-label="按优先级筛选心理账户">
        {tiers.map(tier => {
          const color = FAMILY_MENTAL_RING_COLORS[tier.priority];
          const isSelected = selectedPriority === tier.priority;
          const isHovered = hoveredPriority === tier.priority;
          const disabled = tier.accountCount === 0;
          const gapLabel = disabled
            ? '—'
            : tier.remainingSum === 0
              ? '已满额'
              : formatRingCompactCny(tier.remainingSum, amountsVisible);

          return (
            <button
              key={tier.priority}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              className={`family-mental-rings-row${isSelected ? ' is-selected' : ''}${isHovered ? ' is-hovered' : ''}`}
              onMouseEnter={() => onHover(tier.priority)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(tier.priority)}
              onBlur={() => onHover(null)}
              onClick={() => onToggle(tier)}
            >
              <span className="family-mental-rings-row__tier">
                <span
                  className="family-editorial-legend-swatch"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
                <span className="family-mental-rings-row__code">{tier.priority}</span>
                <span className="family-mental-rings-row__sub">
                  {TIER_SUBTITLE[tier.priority]}
                </span>
                <span className="family-mental-rings-row__count">{tier.accountCount} 个</span>
              </span>
              <span className="family-mental-rings-row__num">
                <strong>{formatRatioPct(tier.depositRatio, 2)}</strong>
                <span className="family-mental-rings-row__muted">
                  {' '}/ {formatRatioPct(tier.weightedTimeRatio, 1)}
                </span>
              </span>
              <span className="family-mental-rings-row__num">
                <strong>
                  {formatRingCompactCny(tier.currentSum, amountsVisible)}
                </strong>
                <span className="family-mental-rings-row__muted">
                  {' '}/ {formatRingCompactCny(tier.targetSum, amountsVisible)}
                </span>
              </span>
              <span
                className={`family-mental-rings-row__num${tier.accountCount > 0 && tier.remainingSum === 0 ? ' is-done' : ''}`}
              >
                {gapLabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 心理账户总进度：家庭防线同心环 + 刊物三线表明细（严格遵循「楼市观察」白纸风规范）。
 */
export function FamilyMentalGoalsRingsChart({
  overview,
  selectedPriority,
  onSelectPriority,
}: FamilyMentalGoalsRingsChartProps) {
  const amountsVisible = useFamilyAmountVisibility();
  const [hoveredPriority, setHoveredPriority] = useState<MentalAccountPriority | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);

  // 支持 Esc 收起筛选（对齐投研图表设计规范无障碍要求）
  useEffect(() => {
    if (!selectedPriority) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onSelectPriority(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPriority, onSelectPriority]);

  const activeTier =
    hoveredPriority !== null
      ? overview.tiers.find(t => t.priority === hoveredPriority) ?? null
      : null;

  const toggleTier = (tier: MentalGoalRingTier) => {
    if (tier.accountCount === 0) return;
    onSelectPriority(selectedPriority === tier.priority ? null : tier.priority);
  };

  return (
    <div className="family-mental-rings-root">
      <MentalOverviewKpiStrip overview={overview} amountsVisible={amountsVisible} />

      <div className="family-mental-rings-stage">
        <div className="family-mental-rings-visual">
          <ConcentricRingsSvg
            overview={overview}
            activeTier={activeTier}
            selectedPriority={selectedPriority}
            onHover={setHoveredPriority}
            onToggle={toggleTier}
          />
          {activeTier ? (
            <MentalRingTooltip tier={activeTier} amountsVisible={amountsVisible} />
          ) : null}
        </div>

        <MentalTiersEditorialTable
          tiers={overview.tiers}
          selectedPriority={selectedPriority}
          hoveredPriority={hoveredPriority}
          amountsVisible={amountsVisible}
          onHover={setHoveredPriority}
          onToggle={toggleTier}
        />
      </div>

      <div className="family-editorial-notes-footer">
        <button
          type="button"
          className="family-editorial-notes-toggle"
          aria-expanded={notesOpen}
          onClick={() => setNotesOpen(v => !v)}
        >
          <span
            className={`family-editorial-notes-caret${notesOpen ? ' is-open' : ''}`}
            aria-hidden="true"
          >
            ▸
          </span>
          <span>看板说明</span>
        </button>
        {notesOpen ? (
          <div className="family-editorial-notes-body">
            <p>
              由外向内依次为 P0（近期兜底）、P1（中期规划）、P2（长期基石），每圈独立按 0%–100% 度量，避免远期大额目标压缩近期目标展示。
            </p>
            <p>
              环上墨黑锚点表示该档按目标金额加权的计划时间进度，实弧越过锚点即整体领先于计划；点击圆环或表格行可筛选下方水滴明细，按 Esc 恢复全部。
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
