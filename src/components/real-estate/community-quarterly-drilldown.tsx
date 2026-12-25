'use client';

import { useEffect, useRef } from 'react';
import { Tooltip } from 'antd';

import { CloseIcon } from '@/components/icons/line-icon';
import { DsTooltip, HelpTooltip } from '@/components/shared/help-tooltip';
import { registerDrilldownEscHandler } from '@/lib/real-estate/drilldown-esc-stack';
import type {
  CommunityFloorPlanDecomposition,
  CommunityQuarterDecomposition,
  FloorPlanMatchStatus,
  QuarterCompareMode,
} from '@/lib/real-estate/community-quarterly';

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

/** 渲染三联闭环汇总卡片：整体均价变动 = 价格效应 + 结构效应。 */
function DecompositionEquationBar({ detail }: { detail: CommunityQuarterDecomposition }) {
  const hasMatched = detail.matchedPlanCount > 0;
  return (
    <div className="re-q-equation">
      <div className="re-q-kpi is-primary">
        <div className="re-q-kpi-head">
          <span>整体均价变动</span>
          <HelpTooltip title={TOTAL_HELP} />
        </div>
        <div className={`re-q-kpi-val ${quarterlyToneClass(detail.totalDeltaYuan)}`}>
          {formatSignedYuan(detail.totalDeltaYuan)}
          <span className="re-q-kpi-unit"> 元/㎡</span>
        </div>
        <div className="re-q-kpi-meta">
          {formatSignedQuarterPct(detail.totalDeltaPct)} · {formatYuan(detail.baseAvgPrice)} →{' '}
          {formatYuan(detail.curAvgPrice)}
        </div>
      </div>

      <div className="re-q-eq-op" aria-hidden="true">
        =
      </div>

      <div className="re-q-kpi">
        <div className="re-q-kpi-head">
          <span>价格效应</span>
          <HelpTooltip title={PRICE_HELP} />
        </div>
        <div
          className={`re-q-kpi-val ${
            hasMatched ? quarterlyToneClass(detail.priceEffectYuan) : 're-q-flat'
          }`}
        >
          {hasMatched ? (
            <>
              {formatSignedYuan(detail.priceEffectYuan)}
              <span className="re-q-kpi-unit"> 元/㎡</span>
            </>
          ) : (
            '—'
          )}
        </div>
        <div className="re-q-kpi-meta">
          {hasMatched ? `来自 ${detail.matchedPlanCount} 个两期共同成交户型` : '无共同成交户型'}
        </div>
      </div>

      <div className="re-q-eq-op" aria-hidden="true">
        +
      </div>

      <div className="re-q-kpi">
        <div className="re-q-kpi-head">
          <span>结构效应</span>
          <HelpTooltip title={STRUCTURE_HELP} />
        </div>
        <div className={`re-q-kpi-val ${quarterlyToneClass(detail.structureEffectYuan)}`}>
          {formatSignedYuan(detail.structureEffectYuan)}
          <span className="re-q-kpi-unit"> 元/㎡</span>
        </div>
        <div className="re-q-kpi-meta">户型成交占比变动与单期进出贡献</div>
      </div>
    </div>
  );
}

/** 桌面端分户型拆解单行。 */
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
          {tagLabel ? (
            <span className={`re-q-tag${isEmpty ? ' is-empty' : ''}`}>{tagLabel}</span>
          ) : null}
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

/** 移动端分户型堆叠卡片。 */
function MobileFloorPlanCards({ detail }: { detail: CommunityQuarterDecomposition }) {
  const hasMatched = detail.matchedPlanCount > 0;
  return (
    <div className="re-q-mobile-list">
      {detail.items.map(item => {
        const isEmpty = item.status === 'both_missing';
        const isSingle = item.status === 'cur_missing' || item.status === 'base_missing';
        const tagLabel = getStatusTagLabel(item.status, detail.mode);
        if (isEmpty) {
          return (
            <div key={item.planLabel} className="re-q-m-card is-muted">
              <div className="re-q-m-top">
                <span className="re-q-plan-cell">
                  <strong>{item.planLabel}</strong>
                  {tagLabel ? <span className="re-q-tag is-empty">{tagLabel}</span> : null}
                </span>
                <span className="re-meta">0 套 → 0 套</span>
              </div>
            </div>
          );
        }
        return (
          <div key={item.planLabel} className="re-q-m-card">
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

      <div className="re-q-m-card is-total">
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
  onSwitchMode: (mode: QuarterCompareMode) => void;
}

/** 季度均价原地宽屏下钻视图：展示价格效应与结构效应闭环及各户型明细。 */
export function CommunityQuarterlyDrilldown({
  detail,
  onBack,
  onSwitchMode,
}: CommunityQuarterlyDrilldownProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    closeBtnRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(
    () =>
      registerDrilldownEscHandler(
        () => panelRef.current,
        () => onBackRef.current()
      ),
    []
  );

  const modeTitle = detail.mode === 'qoq' ? '环比拆解' : '同比拆解';
  const qoqDisabled = detail.mode !== 'qoq' && !detail.altModeAvailable;
  const yoyDisabled = detail.mode !== 'yoy' && !detail.altModeAvailable;
  const hasMatched = detail.matchedPlanCount > 0;

  return (
    <div
      ref={panelRef}
      className="re-drill-panel"
      role="region"
      aria-label={`${detail.communityName} ${detail.quarter} ${modeTitle}`}
    >
      <div className="re-drill-topbar">
        <div className="re-drill-topbar-left">
          <Tooltip title="返回季度总览">
            <button
              ref={closeBtnRef}
              type="button"
              className="re-drill-close-btn"
              aria-label="返回季度总览"
              data-export-ignore="true"
              onClick={onBack}
            >
              <CloseIcon style={{ fontSize: 16 }} />
            </button>
          </Tooltip>
          <div className="re-drill-title-text">
            <h3 className="re-drill-name">
              {detail.communityName} · {detail.quarter} {modeTitle}
            </h3>
            <span className="re-drill-badges">
              对比 {detail.baseQuarter}（{detail.baseDealCount} 套，均价{' '}
              {formatYuan(detail.baseAvgPrice)} 元/㎡）→ {detail.quarter}（
              {detail.curDealCount} 套，均价 {formatYuan(detail.curAvgPrice)} 元/㎡）
            </span>
          </div>
        </div>

        <div
          className="re-segmented"
          role="group"
          aria-label="对比口径切换"
          data-export-ignore="true"
        >
          {qoqDisabled ? (
            <DsTooltip title="上一季度无成交，无法切换环比">
              <span>
                <button
                  type="button"
                  className="re-seg-btn"
                  aria-pressed={false}
                  disabled
                >
                  环比
                </button>
              </span>
            </DsTooltip>
          ) : (
            <button
              type="button"
              className="re-seg-btn"
              aria-pressed={detail.mode === 'qoq'}
              onClick={() => onSwitchMode('qoq')}
            >
              环比
            </button>
          )}
          {yoyDisabled ? (
            <DsTooltip title="去年同季无成交，无法切换同比">
              <span>
                <button
                  type="button"
                  className="re-seg-btn"
                  aria-pressed={false}
                  disabled
                >
                  同比
                </button>
              </span>
            </DsTooltip>
          ) : (
            <button
              type="button"
              className="re-seg-btn"
              aria-pressed={detail.mode === 'yoy'}
              onClick={() => onSwitchMode('yoy')}
            >
              同比
            </button>
          )}
        </div>
      </div>

      <DecompositionEquationBar detail={detail} />

      {!hasMatched ? (
        <div className="re-q-notice" role="status">
          这两期没有共同成交的户型，均价变化全部来自户型结构变动，暂无法拆分同户型涨跌。
        </div>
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
              <td className="is-num">100% → 100%</td>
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

      <MobileFloorPlanCards detail={detail} />

      <p className="re-q-footnote">
        均价按成交单价 × 面积加权计算；分项取整后与合计数可能相差 ±1 元。
      </p>
    </div>
  );
}
