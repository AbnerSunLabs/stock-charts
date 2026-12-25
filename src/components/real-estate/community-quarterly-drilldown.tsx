'use client';

import { useEffect, useRef } from 'react';

import { HelpTooltip } from '@/components/shared/help-tooltip';
import { EDITORIAL_DECOMPOSITION_PALETTE } from '@/lib/charts/sharp-chart-theme';
import type {
  CommunityFloorPlanDecomposition,
  CommunityQuarterDecomposition,
  FloorPlanMatchStatus,
  QuarterCompareMode,
} from '@/lib/real-estate/community-quarterly';
import { registerDrilldownEscHandler } from '@/lib/real-estate/drilldown-esc-stack';

const TOTAL_HELP =
  '当期面积加权均价减去基期面积加权均价，等于价格效应与结构效应之和。';
const PRICE_HELP =
  '假设各户型成交占比不变，仅由同一户型自身涨跌带来的均价变化。';
const STRUCTURE_HELP =
  '由不同价位户型的成交占比变化（如高价或低价户型卖得更多）拉动的均价变化。';
const SINGLE_SIDE_HELP =
  '单期无成交，无法比较同户型单价变化，其变动计入结构效应。';

/** 格式化无符号元/㎡整数。 */
export function formatYuan(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return Math.round(val).toLocaleString('zh-CN');
}

/** 格式化带正负号的元/㎡变动值。 */
export function formatSignedYuan(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const rounded = Math.round(val);
  if (rounded === 0) return '0';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toLocaleString('zh-CN')}`;
}

/** 格式化带正负号的涨跌百分比。 */
export function formatSignedQuarterPct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const rounded = Number(val.toFixed(1));
  if (rounded === 0) return '0.0%';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(1)}%`;
}

/** 格式化面积占比（1 位小数）与百分点差值，保证两端占比与括号差值严格自洽。 */
export function formatSharePair(baseShare: number, curShare: number): string {
  const basePct = Number((baseShare * 100).toFixed(1));
  const curPct = Number((curShare * 100).toFixed(1));
  const diffPt = Number((curPct - basePct).toFixed(1));
  const diffStr =
    diffPt === 0
      ? '0.0 百分点'
      : `${diffPt > 0 ? '+' : '−'}${Math.abs(diffPt).toFixed(1)} 百分点`;
  return `${basePct.toFixed(1)}% → ${curPct.toFixed(1)}% (${diffStr})`;
}

/** 根据变动数值返回涨跌颜色类名（红涨绿跌）。 */
export function quarterlyToneClass(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 're-q-flat';
  const rounded = Math.round(val);
  if (rounded > 0) return 're-rise';
  if (rounded < 0) return 're-fall';
  return 're-q-flat';
}

/** 返回户型状态标签文本（直白口径）。 */
function getStatusTagLabel(
  status: FloorPlanMatchStatus,
  mode: QuarterCompareMode
): string | null {
  if (status === 'matched') return null;
  if (status === 'both_missing') return '两期无成交';
  if (status === 'cur_missing') return '本期无成交';
  return mode === 'yoy' ? '去年同季无成交' : '上期无成交';
}

/** 判断页面展示的元/㎡整数或 1 位小数百分比是否存在独立取整差（原始精度严格闭合）。 */
export function hasDisplayRoundingDiff(detail: CommunityQuarterDecomposition): boolean {
  if (detail.matchedPlanCount <= 0) return false;
  const yuanDiff =
    Math.round(detail.priceEffectYuan) + Math.round(detail.structureEffectYuan) !==
    Math.round(detail.totalDeltaYuan);
  const toTenths = (v: number) => Math.round(Number(v.toFixed(1)) * 10);
  const pctDiff =
    detail.totalDeltaPct !== null &&
    detail.priceEffectPct !== null &&
    detail.structureEffectPct !== null &&
    toTenths(detail.priceEffectPct) + toTenths(detail.structureEffectPct) !==
      toTenths(detail.totalDeltaPct);
  return yuanDiff || pctDiff;
}

/** 刊物风单行印刷公式摘要条：整体均价变动 = 价格效应 + 结构效应。 */
function EditorialEquationStrip({ detail }: { detail: CommunityQuarterDecomposition }) {
  const hasMatched = detail.matchedPlanCount > 0;
  const hasRoundingDiff = hasDisplayRoundingDiff(detail);
  const eqSymbol = hasRoundingDiff ? '≈' : '=';
  return (
    <div className="re-q-eq-wrap">
      <div className="re-q-eq-strip">
        <div className="re-q-eq-metric">
          <span className="re-q-eq-label">
            <span>整体均价变动</span>
            <HelpTooltip title={TOTAL_HELP} />
          </span>
          <span className={`re-q-eq-value ${quarterlyToneClass(detail.totalDeltaYuan)}`}>
            {formatSignedYuan(detail.totalDeltaYuan)}
            <span className="re-q-eq-unit">
              {' '}
              元/㎡ ({formatSignedQuarterPct(detail.totalDeltaPct)})
            </span>
          </span>
        </div>

        <span
          className="re-q-eq-op"
          aria-hidden="true"
          title={hasRoundingDiff ? '各项独立四舍五入，显示之和可能存在细微取整差' : undefined}
        >
          {eqSymbol}
        </span>

        <div className="re-q-eq-metric">
          <span className="re-q-eq-label">
            <span
              className="re-q-swatch"
              style={{ background: EDITORIAL_DECOMPOSITION_PALETTE.price }}
            />
            <span>
              价格效应（{hasMatched ? `${detail.matchedPlanCount} 个共同户型` : '无共同户型'}）
            </span>
            <HelpTooltip title={PRICE_HELP} />
          </span>
          <span
            className={`re-q-eq-value ${
              hasMatched ? quarterlyToneClass(detail.priceEffectYuan) : 're-q-flat'
            }`}
          >
            {hasMatched ? (
              <>
                {formatSignedYuan(detail.priceEffectYuan)}
                <span className="re-q-eq-unit">
                  {' '}
                  元/㎡ ({formatSignedQuarterPct(detail.priceEffectPct)})
                </span>
              </>
            ) : (
              '—'
            )}
          </span>
        </div>

        <span className="re-q-eq-op" aria-hidden="true">
          +
        </span>

        <div className="re-q-eq-metric">
          <span className="re-q-eq-label">
            <span
              className="re-q-swatch"
              style={{ background: EDITORIAL_DECOMPOSITION_PALETTE.structure }}
            />
            <span>结构效应（占比与进出）</span>
            <HelpTooltip title={STRUCTURE_HELP} />
          </span>
          <span className={`re-q-eq-value ${quarterlyToneClass(detail.structureEffectYuan)}`}>
            {formatSignedYuan(detail.structureEffectYuan)}
            <span className="re-q-eq-unit">
              {' '}
              元/㎡ ({formatSignedQuarterPct(detail.structureEffectPct)})
            </span>
          </span>
        </div>
      </div>

      {hasRoundingDiff ? (
        <p className="re-q-rounding-hint">
          注：各项独立四舍五入，显示之和与总变动存在细微取整差（原始精度严格闭合）。
        </p>
      ) : null}
    </div>
  );
}

/** 桌面端分户型三线表行。 */
function DesktopFloorPlanRow({
  item,
  mode,
}: {
  item: CommunityFloorPlanDecomposition;
  mode: QuarterCompareMode;
}) {
  const isEmpty = item.status === 'both_missing';
  const isSingle = item.status === 'cur_missing' || item.status === 'base_missing';
  const tagLabel = getStatusTagLabel(item.status, mode);

  return (
    <tr className={isEmpty ? 're-q-muted-row' : undefined}>
      <td>
        <div className="re-q-plan-cell">
          <strong>{item.planLabel}</strong>
          {tagLabel ? <span className="re-q-tag">{tagLabel}</span> : null}
        </div>
        {!isEmpty ? (
          <div className="re-q-sub-count">
            {item.baseCount} 套 → {item.curCount} 套
          </div>
        ) : null}
      </td>
      <td className="is-num">
        {isEmpty
          ? '—'
          : `${formatYuan(item.baseAvgPrice)} → ${formatYuan(item.curAvgPrice)}`}
      </td>
      <td className={`is-num ${quarterlyToneClass(item.priceDeltaYuan)}`}>
        <strong>{formatSignedYuan(item.priceDeltaYuan)}</strong>
      </td>
      <td className="is-num">
        {isEmpty ? '—' : formatSharePair(item.baseShare, item.curShare)}
      </td>
      <td className="is-num">
        {isSingle ? (
          <span className="re-q-single-cell">
            <span className="re-q-flat">—</span>
            <HelpTooltip title={SINGLE_SIDE_HELP} />
          </span>
        ) : isEmpty ? (
          <span className="re-q-flat">—</span>
        ) : (
          <strong className={quarterlyToneClass(item.priceEffectYuan)}>
            {formatSignedYuan(item.priceEffectYuan)}
          </strong>
        )}
      </td>
      <td className="is-num">
        {isEmpty ? (
          <span className="re-q-flat">—</span>
        ) : (
          <strong className={quarterlyToneClass(item.structureEffectYuan)}>
            {formatSignedYuan(item.structureEffectYuan)}
          </strong>
        )}
      </td>
    </tr>
  );
}

/** 移动端无外框细线分隔户型列表（保留与桌面同口径的单价变化字段）。 */
function MobileFloorPlanList({ detail }: { detail: CommunityQuarterDecomposition }) {
  const hasMatched = detail.matchedPlanCount > 0;
  return (
    <div className="re-q-mobile-list">
      {detail.items.map(item => {
        const isEmpty = item.status === 'both_missing';
        const isSingle = item.status === 'cur_missing' || item.status === 'base_missing';
        const tagLabel = getStatusTagLabel(item.status, detail.mode);
        if (isEmpty) {
          return (
            <div key={item.planLabel} className="re-q-m-row is-muted">
              <div className="re-q-m-top">
                <span className="re-q-plan-cell">
                  <strong>{item.planLabel}</strong>
                  {tagLabel ? <span className="re-q-tag">{tagLabel}</span> : null}
                </span>
                <span className="re-meta">0 套 → 0 套</span>
              </div>
            </div>
          );
        }
        return (
          <div key={item.planLabel} className="re-q-m-row">
            <div className="re-q-m-top">
              <span className="re-q-plan-cell">
                <strong>{item.planLabel}</strong>
                {tagLabel ? <span className="re-q-tag">{tagLabel}</span> : null}
              </span>
              <span className="re-meta">
                {item.baseCount} 套 → {item.curCount} 套
              </span>
            </div>
            <div className="re-q-m-kv">
              <div className="re-q-m-kv-item">
                <span className="re-q-m-kv-lbl">
                  均价 ({detail.baseQuarter} → {detail.quarter})
                </span>
                <span className="re-q-m-kv-val">
                  {formatYuan(item.baseAvgPrice)} → {formatYuan(item.curAvgPrice)}
                </span>
              </div>
              <div className="re-q-m-kv-item">
                <span className="re-q-m-kv-lbl">单价变化 (元/㎡)</span>
                <span
                  className={`re-q-m-kv-val ${quarterlyToneClass(item.priceDeltaYuan)}`}
                >
                  {formatSignedYuan(item.priceDeltaYuan)}
                </span>
              </div>
              <div className="re-q-m-kv-item re-q-m-kv-item--full">
                <span className="re-q-m-kv-lbl">面积占比变化</span>
                <span className="re-q-m-kv-val">
                  {formatSharePair(item.baseShare, item.curShare)}
                </span>
              </div>
              <div className="re-q-m-kv-item">
                <span className="re-q-m-kv-lbl">价格效应 (元/㎡)</span>
                <span
                  className={`re-q-m-kv-val ${
                    isSingle ? 're-q-flat' : quarterlyToneClass(item.priceEffectYuan)
                  }`}
                >
                  {isSingle ? '—（单期无成交）' : formatSignedYuan(item.priceEffectYuan)}
                </span>
              </div>
              <div className="re-q-m-kv-item">
                <span className="re-q-m-kv-lbl">结构效应 (元/㎡)</span>
                <span
                  className={`re-q-m-kv-val ${quarterlyToneClass(item.structureEffectYuan)}`}
                >
                  {formatSignedYuan(item.structureEffectYuan)}
                </span>
              </div>
            </div>
          </div>
        );
      })}

      <div className="re-q-m-row is-total">
        <div className="re-q-m-top">
          <strong>合计闭环</strong>
          <strong className={quarterlyToneClass(detail.totalDeltaYuan)}>
            总变动 {formatSignedYuan(detail.totalDeltaYuan)} 元/㎡
          </strong>
        </div>
        <div className="re-q-m-kv">
          <div className="re-q-m-kv-item">
            <span className="re-q-m-kv-lbl">价格效应合计</span>
            <span
              className={`re-q-m-kv-val ${
                hasMatched ? quarterlyToneClass(detail.priceEffectYuan) : 're-q-flat'
              }`}
            >
              {hasMatched ? `${formatSignedYuan(detail.priceEffectYuan)} 元/㎡` : '—'}
            </span>
          </div>
          <div className="re-q-m-kv-item">
            <span className="re-q-m-kv-lbl">结构效应合计</span>
            <span
              className={`re-q-m-kv-val ${quarterlyToneClass(detail.structureEffectYuan)}`}
            >
              {formatSignedYuan(detail.structureEffectYuan)} 元/㎡
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export interface CommunityQuarterlyDrilldownProps {
  detail: CommunityQuarterDecomposition;
  onBack: () => void;
}

/** 刊物风无缝分户型下钻区：紧贴柱线图下方展开，采用单行公式条与三线表。 */
export function CommunityQuarterlyDrilldown({
  detail,
  onBack,
}: CommunityQuarterlyDrilldownProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(
    () =>
      registerDrilldownEscHandler(
        () => panelRef.current,
        () => onBackRef.current()
      ),
    [detail.quarter, detail.mode]
  );

  const modeWord = detail.mode === 'qoq' ? '环比' : '同比';
  const hasMatched = detail.matchedPlanCount > 0;

  return (
    <div
      ref={panelRef}
      className="re-drill-panel re-q-drawer"
      role="region"
      aria-label={`${detail.communityName} ${detail.quarter} ${modeWord}拆解`}
    >
      <div className="re-q-drawer-head">
        <div className="re-q-drawer-top">
          <h3 className="re-q-drawer-title">
            {detail.quarter} 分户型{modeWord}拆解
          </h3>
          <button
            type="button"
            className="re-q-close-link"
            data-export-ignore="true"
            onClick={onBack}
          >
            收起明细
          </button>
        </div>
        <span className="re-q-drawer-meta">
          对比 {detail.baseQuarter}（{detail.baseDealCount} 套，均价{' '}
          {formatYuan(detail.baseAvgPrice)} 元/㎡）→ {detail.quarter}（
          {detail.curDealCount} 套，均价 {formatYuan(detail.curAvgPrice)} 元/㎡）
        </span>
      </div>

      <EditorialEquationStrip detail={detail} />

      {!hasMatched ? (
        <p className="re-q-notice" role="status">
          这两期没有共同成交的户型，均价变化全部来自户型结构变动，暂无法拆分同户型涨跌。
        </p>
      ) : null}

      <div className="re-q-table-wrap re-q-desktop-only">
        <table className="re-table re-q-table">
          <thead>
            <tr>
              <th>户型</th>
              <th className="is-num">基期 → 当期均价</th>
              <th className="is-num">单价变化</th>
              <th className="is-num">面积占比变化</th>
              <th className="is-num">价格效应 (元/㎡)</th>
              <th className="is-num">结构效应 (元/㎡)</th>
            </tr>
          </thead>
          <tbody>
            {detail.items.map(item => (
              <DesktopFloorPlanRow key={item.planLabel} item={item} mode={detail.mode} />
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>合计</td>
              <td className="is-num">
                {formatYuan(detail.baseAvgPrice)} → {formatYuan(detail.curAvgPrice)}
              </td>
              <td className={`is-num ${quarterlyToneClass(detail.totalDeltaYuan)}`}>
                {formatSignedYuan(detail.totalDeltaYuan)}
              </td>
              <td className="is-num">100.0% → 100.0%</td>
              <td
                className={`is-num ${
                  hasMatched ? quarterlyToneClass(detail.priceEffectYuan) : 're-q-flat'
                }`}
              >
                {hasMatched ? formatSignedYuan(detail.priceEffectYuan) : '—'}
              </td>
              <td className={`is-num ${quarterlyToneClass(detail.structureEffectYuan)}`}>
                {formatSignedYuan(detail.structureEffectYuan)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <MobileFloorPlanList detail={detail} />
    </div>
  );
}
