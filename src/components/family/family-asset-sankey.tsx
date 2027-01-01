'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { Empty } from 'antd';
import type {
  FamilyLedgerItem,
  FamilyMember,
  FourPot,
} from '@/types/family-finance';
import { roundMoney } from '@/lib/family-finance/aggregates';
import { formatCompactCny, formatCny } from '@/lib/family-finance/format';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import type { MortgageTrackLedgerBinding } from '@/lib/family-finance/mortgage-ledger-sync';

interface FamilyAssetSankeyProps {
  items: FamilyLedgerItem[];
  members: FamilyMember[];
  height?: number;
  mortgageBindings?: ReadonlyMap<string, MortgageTrackLedgerBinding>;
}

type AssetPotKey = Exclude<FourPot, 'liability'>;

/** 现代镜像资产负债流图色板（低饱和刊物私行风：玫瑰岩灰 + 深海钢蓝 + 暖砂金 + 鼠尾草绿）。 */
const MIRROR_PALETTE = {
  liability: '#9f6b70',
  assetHub: '#2b59c3',
  netPositive: '#3d8b7d',
  pots: {
    stable: { label: '稳钱', color: '#2b59c3' },
    long_term: { label: '长钱', color: '#b57b2a' },
    liquid: { label: '活钱', color: '#3d8b7d' },
    insurance: { label: '保险', color: '#4a7c9b' },
  },
} as const;

const POT_ORDER: readonly AssetPotKey[] = [
  'stable',
  'long_term',
  'liquid',
  'insurance',
];

interface WireSegment {
  key: string;
  d: string;
  color: string;
  width: number;
  opacity: number;
}

function formatPotPct(pct: number): string {
  if (pct <= 0) return '0%';
  if (pct < 1) return `${pct.toFixed(1)}%`;
  return `${Math.round(pct)}%`;
}

function buildCurvePath(x0: number, y0: number, x1: number, y1: number): string {
  const cx = (x0 + x1) / 2;
  return `M${x0.toFixed(1)},${y0.toFixed(1)} C${cx.toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
}

/**
 * 家庭资产结构 · 现代镜像资产负债流图：
 * 左侧负债轻卡 → 中央总负债/总资产双比例汇总中枢 → 右侧四笔钱与账目明细，
 * 柔雾曲线精准衔接卡片中点，支持极小额多笔桶一键折叠/展开与悬停全链路高亮。
 */
export function FamilyAssetSankey({
  items,
  members,
  mortgageBindings,
}: FamilyAssetSankeyProps) {
  const amountsVisible = useFamilyAmountVisibility();
  const gridRef = useRef<HTMLDivElement>(null);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [expandedPots, setExpandedPots] = useState<Record<string, boolean>>({});
  const [wires, setWires] = useState<WireSegment[]>([]);

  const model = useMemo(() => {
    const memberNameById = new Map(members.map(m => [m.id, m.name]));
    const assets = items.filter(
      i => i.side === 'asset' && i.fourPot != null && i.amount > 0
    );
    if (assets.length === 0) return null;

    const liabilities = items
      .filter(i => i.side === 'liability' && i.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    const totalAssets = roundMoney(assets.reduce((s, i) => s + i.amount, 0));
    const totalLiabilities = roundMoney(
      liabilities.reduce((s, i) => s + i.amount, 0)
    );
    const netWorth = roundMoney(totalAssets - totalLiabilities);
    const maxHub = Math.max(totalLiabilities, totalAssets, 1);

    const pots = POT_ORDER.map(pot => {
      const potItems = assets
        .filter(a => a.fourPot === pot)
        .sort((a, b) => b.amount - a.amount)
        .map(item => {
          const memberName =
            item.memberId != null
              ? (memberNameById.get(item.memberId) ?? '未知成员')
              : '家庭';
          return {
            id: item.id,
            label: `${item.name} · ${memberName}`,
            amount: roundMoney(item.amount),
          };
        });
      const sum = roundMoney(potItems.reduce((s, i) => s + i.amount, 0));
      const pct = totalAssets > 0 ? (sum / totalAssets) * 100 : 0;
      return {
        pot,
        label: MIRROR_PALETTE.pots[pot].label,
        color: MIRROR_PALETTE.pots[pot].color,
        sum,
        pct,
        items: potItems,
        collapsible: pct < 2 && potItems.length > 3,
      };
    }).filter(p => p.sum > 0);

    return {
      liabilities,
      totalLiabilities,
      totalAssets,
      netWorth,
      maxHub,
      hasLiabilities: totalLiabilities > 0,
      assetCount: assets.length,
      pots,
    };
  }, [items, members]);

  const recomputeWires = useCallback(() => {
    const grid = gridRef.current;
    if (!grid || !model) {
      setWires([]);
      return;
    }
    const gr = grid.getBoundingClientRect();
    if (gr.width <= 0 || gr.height <= 0) return;

    const getAnchor = (anchorId: string) => {
      const el = grid.querySelector<HTMLElement>(`[data-wire-id="${anchorId}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        left: r.left - gr.left,
        right: r.right - gr.left,
        cy: r.top - gr.top + r.height / 2,
      };
    };

    const nextWires: WireSegment[] = [];
    const hubCard = getAnchor('hub-card');
    const hubLiab = getAnchor('hub-liab');
    const hubAsset = getAnchor('hub-asset');

    // 左侧负债明细 → 中枢总负债
    if (model.hasLiabilities && hubLiab && hubCard) {
      const liabDim = activeGroup !== null && activeGroup !== 'liability';
      const liabHl = activeGroup === 'liability';
      for (const l of model.liabilities) {
        const p = getAnchor(`liab-${l.id}`);
        if (!p) continue;
        const w = Math.max(
          3.5,
          model.totalLiabilities > 0 ? (l.amount / model.totalLiabilities) * 24 : 4
        );
        nextWires.push({
          key: `w-liab-${l.id}`,
          d: buildCurvePath(p.right, p.cy, hubCard.left, hubLiab.cy),
          color: MIRROR_PALETTE.liability,
          width: w,
          opacity: liabDim ? 0.06 : liabHl ? 0.42 : 0.18,
        });
      }
    }

    // 中枢总资产 → 四笔钱 → 账目明细
    if (hubAsset && hubCard) {
      for (const pot of model.pots) {
        const potPos = getAnchor(`pot-${pot.pot}`);
        if (!potPos) continue;
        const isHl = activeGroup === pot.pot || activeGroup === 'all-assets';
        const isDim = activeGroup !== null && !isHl;
        const potW = Math.max(
          2,
          model.totalAssets > 0 ? (pot.sum / model.totalAssets) * 30 : 2
        );
        nextWires.push({
          key: `w-pot-${pot.pot}`,
          d: buildCurvePath(hubCard.right, hubAsset.cy, potPos.left, potPos.cy),
          color: pot.color,
          width: potW,
          opacity: isDim ? 0.06 : isHl ? 0.44 : 0.18,
        });

        const isCollapsed = pot.collapsible && !expandedPots[pot.pot];
        if (isCollapsed) {
          const bundlePos = getAnchor(`bundle-${pot.pot}`);
          if (bundlePos) {
            nextWires.push({
              key: `w-bundle-${pot.pot}`,
              d: buildCurvePath(
                potPos.right,
                potPos.cy,
                bundlePos.left,
                bundlePos.cy
              ),
              color: pot.color,
              width: 2.5,
              opacity: isDim ? 0.06 : isHl ? 0.46 : 0.24,
            });
          }
        } else {
          for (const item of pot.items) {
            const itemPos = getAnchor(`leaf-${item.id}`);
            if (!itemPos) continue;
            const iw = Math.max(
              1.8,
              model.totalAssets > 0 ? (item.amount / model.totalAssets) * 30 : 2
            );
            nextWires.push({
              key: `w-leaf-${item.id}`,
              d: buildCurvePath(
                potPos.right,
                potPos.cy,
                itemPos.left,
                itemPos.cy
              ),
              color: pot.color,
              width: iw,
              opacity: isDim ? 0.06 : isHl ? 0.44 : 0.2,
            });
          }
        }
      }
    }

    setWires(nextWires);
  }, [activeGroup, expandedPots, model]);

  useLayoutEffect(() => {
    recomputeWires();
  }, [recomputeWires, amountsVisible]);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      recomputeWires();
    });
    observer.observe(grid);
    return () => observer.disconnect();
  }, [recomputeWires]);

  if (!model) {
    return <Empty description="暂无已标注四笔钱的资产，无法绘制资产结构图" />;
  }

  const fmtFull = (val: number) => formatCny(val, { visible: amountsVisible });
  const fmtCompact = (val: number) =>
    formatCompactCny(val, { visible: amountsVisible });
  const fmtSignedCompact = (val: number) => {
    if (!amountsVisible) return '****';
    const prefix = val < 0 ? '−' : '';
    return `${prefix}${formatCompactCny(Math.abs(val), { visible: true })}`;
  };

  const isGroupDimmed = (group: string) => {
    if (!activeGroup) return false;
    if (activeGroup === 'all-assets') return group === 'liability';
    return activeGroup !== group;
  };

  const togglePotExpand = (pot: AssetPotKey) => {
    setExpandedPots(prev => ({ ...prev, [pot]: !prev[pot] }));
  };

  return (
    <div
      className="family-mirror-scroll"
      onMouseLeave={() => setActiveGroup(null)}
    >
      <div
        ref={gridRef}
        className={`family-mirror-grid${model.hasLiabilities ? '' : ' family-mirror-grid--assets-only'}`}
        role="img"
        aria-label="家庭资产与负债结构镜像流图"
      >
        <svg className="family-mirror-wires" aria-hidden="true">
          {wires.map(wire => (
            <path
              key={wire.key}
              d={wire.d}
              fill="none"
              stroke={wire.color}
              strokeWidth={wire.width}
              strokeOpacity={wire.opacity}
              strokeLinecap="round"
              style={{ transition: 'stroke-opacity 140ms ease' }}
            />
          ))}
        </svg>

        {/* 左列：负债明细（有负债时展示） */}
        {model.hasLiabilities ? (
          <>
            <div className="family-mirror-col">
              <div className="family-mirror-col-label">负债明细</div>
              {model.liabilities.map(item => {
                const share =
                  model.totalLiabilities > 0
                    ? Math.round((item.amount / model.totalLiabilities) * 100)
                    : 0;
                const binding = mortgageBindings?.get(item.id);
                return (
                  <div
                    key={item.id}
                    data-wire-id={`liab-${item.id}`}
                    className={`family-mirror-card${isGroupDimmed('liability') ? ' is-dimmed' : ''}`}
                    style={
                      { '--mirror-color': MIRROR_PALETTE.liability } as CSSProperties
                    }
                    onMouseEnter={() => setActiveGroup('liability')}
                  >
                    <div className="family-mirror-pot-head">
                      <span
                        className="family-mirror-name min-w-0"
                        title={item.name}
                      >
                        {item.name}
                      </span>
                      {binding ? (
                        <span
                          className="shrink-0 text-[10px] font-medium text-[#4f46e5]"
                          title={`同步自房贷计算 · ${binding.trackLabel}`}
                        >
                          房贷同步
                        </span>
                      ) : null}
                    </div>
                    <div className="family-mirror-val">
                      {fmtFull(item.amount)} · {share}%
                    </div>
                  </div>
                );
              })}
            </div>
            <div aria-hidden="true" />
          </>
        ) : null}

        {/* 中央：总负债与总资产双比例汇总中枢 */}
        <div className="family-mirror-col">
          <div className="family-mirror-hub" data-wire-id="hub-card">
            {model.hasLiabilities ? (
              <div
                data-wire-id="hub-liab"
                className={`family-mirror-hub-row${isGroupDimmed('liability') ? ' is-dimmed' : ''}`}
                onMouseEnter={() => setActiveGroup('liability')}
              >
                <div className="family-mirror-hub-head">
                  <span>当前总负债</span>
                  <span>{model.liabilities.length} 笔</span>
                </div>
                <div
                  className="family-mirror-hub-amount"
                  style={{ color: MIRROR_PALETTE.liability }}
                >
                  {fmtCompact(model.totalLiabilities)}
                </div>
                <div className="family-mirror-hub-bar">
                  <div
                    className="family-mirror-hub-bar-fill"
                    style={{
                      width: `${((model.totalLiabilities / model.maxHub) * 100).toFixed(1)}%`,
                      backgroundColor: MIRROR_PALETTE.liability,
                    }}
                  />
                </div>
              </div>
            ) : null}

            <div
              data-wire-id="hub-asset"
              className={`family-mirror-hub-row${activeGroup === 'liability' ? ' is-dimmed' : ''}`}
              onMouseEnter={() => setActiveGroup('all-assets')}
            >
              <div className="family-mirror-hub-head">
                <span>当前总资产</span>
                <span>{model.assetCount} 笔</span>
              </div>
              <div
                className="family-mirror-hub-amount"
                style={{ color: MIRROR_PALETTE.assetHub }}
              >
                {fmtCompact(model.totalAssets)}
              </div>
              <div className="family-mirror-hub-bar">
                <div
                  className="family-mirror-hub-bar-fill"
                  style={{
                    width: `${((model.totalAssets / model.maxHub) * 100).toFixed(1)}%`,
                    backgroundColor: MIRROR_PALETTE.assetHub,
                  }}
                />
              </div>
            </div>

            {model.hasLiabilities ? (
              <div className="family-mirror-hub-net">
                <span className="text-[#64748b]">当前净资产</span>
                <strong
                  style={{
                    color:
                      model.netWorth >= 0
                        ? MIRROR_PALETTE.netPositive
                        : MIRROR_PALETTE.liability,
                  }}
                >
                  {fmtSignedCompact(model.netWorth)}
                </strong>
              </div>
            ) : null}
          </div>
        </div>
        <div aria-hidden="true" />

        {/* 右中列：四笔钱 */}
        <div className="family-mirror-col">
          <div className="family-mirror-col-label">四笔钱</div>
          {model.pots.map(pot => (
            <div
              key={pot.pot}
              data-wire-id={`pot-${pot.pot}`}
              className={`family-mirror-card${isGroupDimmed(pot.pot) ? ' is-dimmed' : ''}`}
              style={{ '--mirror-color': pot.color } as CSSProperties}
              onMouseEnter={() => setActiveGroup(pot.pot)}
            >
              <div className="family-mirror-pot-head">
                <span className="family-mirror-name">{pot.label}</span>
                <span className="family-mirror-pot-pct">
                  {formatPotPct(pot.pct)}
                </span>
              </div>
              <div className="family-mirror-val">{fmtCompact(pot.sum)}</div>
            </div>
          ))}
        </div>
        <div aria-hidden="true" />

        {/* 最右列：资产明细（微额多笔桶支持一键展开/收起） */}
        <div className="family-mirror-col">
          <div className="family-mirror-col-label">资产明细</div>
          {model.pots.map(pot => {
            const isCollapsed = pot.collapsible && !expandedPots[pot.pot];
            if (isCollapsed) {
              return (
                <button
                  key={`bundle-${pot.pot}`}
                  type="button"
                  data-wire-id={`bundle-${pot.pot}`}
                  className={`family-mirror-tiny-toggle${isGroupDimmed(pot.pot) ? ' is-dimmed' : ''}`}
                  onMouseEnter={() => setActiveGroup(pot.pot)}
                  onClick={() => togglePotExpand(pot.pot)}
                >
                  <span>
                    {pot.label} · {pot.items.length} 笔小额明细
                  </span>
                  <span>展开 ▾</span>
                </button>
              );
            }
            return (
              <div key={`group-${pot.pot}`} className="flex flex-col gap-2">
                {pot.items.map(item => (
                  <div
                    key={item.id}
                    data-wire-id={`leaf-${item.id}`}
                    className={`family-mirror-card family-mirror-card--compact${isGroupDimmed(pot.pot) ? ' is-dimmed' : ''}`}
                    style={{ '--mirror-color': pot.color } as CSSProperties}
                    onMouseEnter={() => setActiveGroup(pot.pot)}
                  >
                    <span className="family-mirror-name" title={item.label}>
                      {item.label}
                    </span>
                    <span className="family-mirror-val">
                      {fmtFull(item.amount)}
                    </span>
                  </div>
                ))}
                {pot.collapsible ? (
                  <button
                    type="button"
                    className={`family-mirror-tiny-toggle${isGroupDimmed(pot.pot) ? ' is-dimmed' : ''}`}
                    onMouseEnter={() => setActiveGroup(pot.pot)}
                    onClick={() => togglePotExpand(pot.pot)}
                  >
                    <span>
                      收起 {pot.items.length} 笔{pot.label}
                    </span>
                    <span>收起 ▴</span>
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
