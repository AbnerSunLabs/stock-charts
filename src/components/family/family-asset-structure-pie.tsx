'use client';

import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import {
  FOUR_POT_LABELS,
  STRUCTURE_FOUR_POTS,
  type FourPotShare,
} from '@/types/family-finance';
import { formatCny } from '@/lib/family-finance/format';
import { FAMILY_STRUCTURE_COLORS } from '@/lib/family-finance/chart-colors';
import { useFamilyAmountVisibility } from '@/components/family/family-amount-visibility';
import { FamilyAmountText } from '@/components/family/family-amount-text';
import { FamilyChartAmountFade } from '@/components/family/family-chart-amount-fade';

/** 活钱 / 稳钱 / 长钱 固定配色（与桑基图、资产历史折线同源，对齐楼市观察 SHARP_PALETTE）。 */
const STRUCTURE_COLORS = FAMILY_STRUCTURE_COLORS;

interface FamilyAssetStructurePieProps {
  shares: FourPotShare[];
  totalAssets: number;
  height?: number;
}

/** 环图数据行形状（内部使用）。 */
interface StructurePieDatum {
  type: string;
  value: number;
  color: string;
  totalAssetRatio: number | null;
}

function formatPercent(value: number | null): string {
  if (value === null) return '—';
  return new Intl.NumberFormat('zh-CN', {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(value);
}

/** 刊物白纸风 Tooltip（对齐楼市观察 .re-tooltip）。 */
function StructurePieTooltip({
  active,
  payload,
  amountsVisible,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: StructurePieDatum }>;
  amountsVisible: boolean;
}) {
  if (!active) return null;
  const row = payload?.[0]?.payload;
  if (!row) return null;

  return (
    <div
      className="family-editorial-tooltip"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="family-editorial-tooltip__head">
        <span>{row.type}</span>
        <span className="family-editorial-tooltip__date">
          {formatPercent(row.totalAssetRatio)}
        </span>
      </div>
      <div className="family-editorial-tooltip__row">
        <span className="family-editorial-tooltip__label">
          <span
            className="family-editorial-tooltip__chip"
            style={{ backgroundColor: row.color }}
            aria-hidden="true"
          />
          金额
        </span>
        <span className="family-editorial-tooltip__val">
          {formatCny(row.value, { visible: amountsVisible })}
        </span>
      </div>
    </div>
  );
}

/** 环图本体：读取 FamilyChartAmountFade 提供的延迟金额可见性，避免显隐切换重挂载。 */
function StructurePieChart({
  data,
  height,
}: {
  data: StructurePieDatum[];
  height: number;
}) {
  const amountsVisible = useFamilyAmountVisibility();

  return (
    <div
      className="family-editorial-chart-wrap w-full"
      style={{ height }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="type"
            cx="50%"
            cy="50%"
            innerRadius="58%"
            outerRadius="88%"
            paddingAngle={1.5}
            stroke="#ffffff"
            strokeWidth={1.5}
            isAnimationActive={false}
          >
            {data.map(entry => (
              <Cell key={entry.type} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            content={props => (
              <StructurePieTooltip
                active={props.active}
                payload={
                  props.payload as
                    | ReadonlyArray<{ payload?: StructurePieDatum }>
                    | undefined
                }
                amountsVisible={amountsVisible}
              />
            )}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * 资产结构环图：按活钱/稳钱/长钱展示占比（对齐「楼市观察」刊物白纸风规范）。
 */
export function FamilyAssetStructurePie({
  shares,
  totalAssets,
  height = 280,
}: FamilyAssetStructurePieProps) {
  if (shares.length === 0) return null;

  const data: StructurePieDatum[] = shares.map(s => ({
    type: FOUR_POT_LABELS[s.fourPot],
    value: s.amount,
    color: STRUCTURE_COLORS[STRUCTURE_FOUR_POTS.indexOf(s.fourPot)] ?? STRUCTURE_COLORS[0],
    totalAssetRatio: totalAssets > 0 ? s.amount / totalAssets : null,
  }));

  return (
    <div className="family-asset-structure-chart flex w-full flex-col items-center justify-center gap-5 sm:flex-row">
      <div className="min-w-0 flex-1">
        <FamilyChartAmountFade>
          <StructurePieChart data={data} height={height} />
        </FamilyChartAmountFade>
      </div>

      <div className="shrink-0 space-y-3" aria-label="资产结构标签">
        {shares.map(share => {
          const color = STRUCTURE_COLORS[STRUCTURE_FOUR_POTS.indexOf(share.fourPot)];
          const totalAssetRatio =
            totalAssets > 0 ? share.amount / totalAssets : null;
          return (
            <div key={share.fourPot} className="flex items-start gap-2">
              <span
                className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-[1.5px]"
                style={{ backgroundColor: color }}
                aria-hidden
              />
              <div>
                <div className="flex items-baseline gap-1.5 text-sm text-[#525866]">
                  <span>{FOUR_POT_LABELS[share.fourPot]}</span>
                  <span className="text-xs tabular-nums text-[#858c99]">
                    {formatPercent(totalAssetRatio)}
                  </span>
                </div>
                <div className="family-finance-monetary-value text-sm font-semibold text-[#1a1a1a]">
                  <FamilyAmountText amount={share.amount} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
