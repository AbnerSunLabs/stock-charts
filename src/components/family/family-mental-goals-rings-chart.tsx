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
  P1: 64,
  P2: 44,
};

const RING_VIEWBOX = 204;
const RING_CENTER = RING_VIEWBOX / 2;
const RING_STROKE_WIDTH = 12;

interface FamilyMentalGoalsRingsChartProps {
  overview: MentalGoalOverview;
  selectedPriority: MentalAccountPriority | null;
  onSelectPriority: (priority: MentalAccountPriority | null) => void;
}

function formatRatioPct(ratio: number, digits = 2): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

/** 紧凑人民币展示（保留 ¥ 符号，隐藏态直接返回 ****）。 */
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

/** 柔和浮层 Tooltip（隐藏态不泄露金额与缺口）。 */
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
      className="family-mental-rings-tooltip"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="family-mental-rings-tooltip__head">
        <span>
          {tier.priority} · {TIER_SUBTITLE[tier.priority]}
        </span>
        <span className="family-mental-rings-tooltip__meta">{tier.accountCount} 个目标</span>
      </div>
      <div className="family-mental-rings-tooltip__row">
        <span className="family-mental-rings-tooltip__label">
          <span
            className="family-mental-rings-tooltip__dot"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
          已达成
        </span>
        <span className="family-mental-rings-tooltip__val">
          {formatCny(tier.currentSum, { visible: amountsVisible })}
        </span>
      </div>
      <div className="family-mental-rings-tooltip__row">
        <span className="family-mental-rings-tooltip__label">目标合计</span>
        <span className="family-mental-rings-tooltip__val">
          {formatCny(tier.targetSum, { visible: amountsVisible })}
        </span>
      </div>
      <div className="family-mental-rings-tooltip__row">
        <span className="family-mental-rings-tooltip__label">距目标还差</span>
        <span className="family-mental-rings-tooltip__val">
          {formatCny(tier.remainingSum, { visible: amountsVisible })}
        </span>
      </div>
      <div className="family-mental-rings-tooltip__note">
        完成 {formatRatioPct(tier.depositRatio, 2)} · 计划 {formatRatioPct(tier.weightedTimeRatio, 1)} · {paceNote}
      </div>
    </div>
  );
}

/** 顶部柔和总览摘要行（金额汇总 + 与下方水滴同款的节奏胶囊）。 */
function MentalOverviewSummaryBar({
  overview,
  amountsVisible,
}: {
  overview: MentalGoalOverview;
  amountsVisible: boolean;
}) {
  const { ahead, on_track: onTrack, behind } = overview.paceCounts;
  return (
    <div className="family-mental-rings-summary">
      <div className="family-mental-rings-summary__amounts">
        <span className="family-mental-rings-summary__label">总体已攒</span>
        <strong className="family-mental-rings-summary__strong">
          {formatRingCompactCny(overview.totalCurrent, amountsVisible)}
        </strong>
        <span className="family-mental-rings-summary__sep">/</span>
        <span>目标 {formatRingCompactCny(overview.totalTarget, amountsVisible)}</span>
        <span className="family-mental-rings-summary__dot" aria-hidden="true">·</span>
        <span>加权计划 {formatRatioPct(overview.totalWeightedTimeRatio, 1)}</span>
      </div>
      <div className="family-mental-rings-pills" aria-label="目标节奏分布">
        <span className="family-mental-rings-pill is-ahead">领先 {ahead}</span>
        <span className="family-mental-rings-pill is-sync">同步 {onTrack}</span>
        <span className="family-mental-rings-pill is-behind">落后 {behind}</span>
      </div>
    </div>
  );
}

/** 单道圆润同心环弧线与计划时间标点。 */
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
  // 有存款但占比很小时保留可见起弧，避免低百分比圆环完全隐形
  const arcLength =
    tier.currentSum > 0 ? Math.max(circumference * tier.depositRatio, 4) : 0;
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
        stroke={color}
        strokeOpacity={0.14}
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
          strokeLinecap="round"
          strokeDasharray={`${arcLength} ${circumference}`}
          transform={`rotate(-90 ${RING_CENTER} ${RING_CENTER})`}
        />
      ) : null}
      {tier.accountCount > 0 && tier.weightedTimeRatio > 0 ? (
        <circle
          cx={timePoint.x}
          cy={timePoint.y}
          r={3.5}
          fill="var(--family-ink, #30334b)"
          stroke="var(--bg-card, #ffffff)"
          strokeWidth={1.6}
        />
      ) : null}
    </g>
  );
}

/** 家庭防线同心环 SVG 本体（圆润收口 + 通透同色轨道 + 中心总体进度）。 */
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

/** 右侧柔和圆角分档条（与下方水滴子卡统一 #f8fafc 表面与靛紫选中态）。 */
function MentalTierCardList({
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
    <div className="family-mental-rings-list-wrap">
      <div className="family-mental-rings-list" role="group" aria-label="按优先级筛选心理账户">
        {tiers.map(tier => {
          const color = FAMILY_MENTAL_RING_COLORS[tier.priority];
          const isSelected = selectedPriority === tier.priority;
          const isHovered = hoveredPriority === tier.priority;
          const disabled = tier.accountCount === 0;
          const gapLabel = disabled
            ? '暂无目标'
            : tier.remainingSum === 0
              ? '已满额'
              : `差 ${formatRingCompactCny(tier.remainingSum, amountsVisible)}`;

          return (
            <button
              key={tier.priority}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              className={`family-mental-rings-card${isSelected ? ' is-selected' : ''}${isHovered ? ' is-hovered' : ''}`}
              onMouseEnter={() => onHover(tier.priority)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(tier.priority)}
              onBlur={() => onHover(null)}
              onClick={() => onToggle(tier)}
            >
              <span className="family-mental-rings-card__left">
                <span
                  className="family-mental-rings-card__bar"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
                <span className="family-mental-rings-card__info">
                  <span className="family-mental-rings-card__title-row">
                    <span className="family-mental-rings-card__code">{tier.priority}</span>
                    <span className="family-mental-rings-card__sub">
                      {TIER_SUBTITLE[tier.priority]}
                    </span>
                    <span className="family-mental-rings-card__count">
                      {tier.accountCount} 个
                    </span>
                  </span>
                  <span className="family-mental-rings-card__meta">
                    已攒 {formatRingCompactCny(tier.currentSum, amountsVisible)} /{' '}
                    {formatRingCompactCny(tier.targetSum, amountsVisible)} · 计划{' '}
                    {formatRatioPct(tier.weightedTimeRatio, 1)}
                  </span>
                </span>
              </span>
              <span className="family-mental-rings-card__right">
                <span className="family-mental-rings-card__pct">
                  {formatRatioPct(tier.depositRatio, 2)}
                </span>
                <span
                  className={`family-mental-rings-card__gap${tier.accountCount > 0 && tier.remainingSum === 0 ? ' is-done' : ''}`}
                >
                  {gapLabel}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="family-mental-rings-footnote">
        <span className="family-mental-rings-footnote__dot" aria-hidden="true" />
        <span>
          由外向内依次为 P0 / P1 / P2（各自 0–100%），环上圆点为该档计划时间进度；点击圆环或条目可筛选下方水滴明细
        </span>
      </div>
    </div>
  );
}

/**
 * 心理账户总进度：家庭防线同心环（风格对齐家庭财务页 focus-colors 视觉体系）。
 */
export function FamilyMentalGoalsRingsChart({
  overview,
  selectedPriority,
  onSelectPriority,
}: FamilyMentalGoalsRingsChartProps) {
  const amountsVisible = useFamilyAmountVisibility();
  const [hoveredPriority, setHoveredPriority] = useState<MentalAccountPriority | null>(null);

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
      <MentalOverviewSummaryBar overview={overview} amountsVisible={amountsVisible} />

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

        <MentalTierCardList
          tiers={overview.tiers}
          selectedPriority={selectedPriority}
          hoveredPriority={hoveredPriority}
          amountsVisible={amountsVisible}
          onHover={setHoveredPriority}
          onToggle={toggleTier}
        />
      </div>
    </div>
  );
}
