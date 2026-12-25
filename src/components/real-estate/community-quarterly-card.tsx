'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Select } from 'antd';

import { ChevronRightIcon } from '@/components/icons/line-icon';
import {
  buildCommunityQuarterlyOverview,
  decomposeCommunityQuarterPair,
  type CommunityQuarterRow,
  type QuarterCompareMode,
  type QuarterYearFilter,
} from '@/lib/real-estate/community-quarterly';
import type { CommunityDealRow } from '@/lib/real-estate/types';

import {
  CommunityQuarterlyDrilldown,
  formatSignedQuarterPct,
  formatSignedYuan,
  formatYuan,
  quarterlyToneClass,
} from './community-quarterly-drilldown';
import { RealEstateChartCard } from './real-estate-chart-card';

interface DrillTarget {
  quarter: string;
  mode: QuarterCompareMode;
  triggerKey: string;
}

export interface CommunityQuarterlyCardProps {
  communityDeals: CommunityDealRow[];
  estates: string[];
  selectedCommunity: string;
  onSelectCommunity: (community: string) => void;
}

/** 桌面端单行环比/同比可点击单元格。 */
function OverviewDeltaCell({
  quarter,
  mode,
  summary,
  onOpenDrill,
  registerTrigger,
}: {
  quarter: string;
  mode: QuarterCompareMode;
  summary: CommunityQuarterRow['qoq'];
  onOpenDrill: (quarter: string, mode: QuarterCompareMode, triggerKey: string) => void;
  registerTrigger: (key: string, el: HTMLButtonElement | null) => void;
}) {
  if (!summary) {
    return <span className="re-q-dash">—</span>;
  }
  const triggerKey = `desktop-${quarter}-${mode}`;
  const modeLabel = mode === 'qoq' ? '环比' : '同比';
  return (
    <button
      ref={el => registerTrigger(triggerKey, el)}
      type="button"
      className={`re-q-delta-btn ${quarterlyToneClass(summary.deltaYuan)}`}
      aria-label={`查看 ${quarter} ${modeLabel}拆解`}
      onClick={() => onOpenDrill(quarter, mode, triggerKey)}
    >
      <span>{formatSignedYuan(summary.deltaYuan)}</span>
      <span className="re-q-delta-pct">
        ({formatSignedQuarterPct(summary.deltaPct)})
      </span>
      <ChevronRightIcon className="re-q-delta-arrow" style={{ fontSize: 13 }} />
    </button>
  );
}

/** 移动端季度总览卡片列表。 */
function MobileQuarterlyOverview({
  rows,
  onOpenDrill,
  registerTrigger,
}: {
  rows: CommunityQuarterRow[];
  onOpenDrill: (quarter: string, mode: QuarterCompareMode, triggerKey: string) => void;
  registerTrigger: (key: string, el: HTMLButtonElement | null) => void;
}) {
  return (
    <div className="re-q-mobile-list">
      {rows.map(row => {
        if (row.avgPriceYuan === null) {
          return (
            <div key={row.quarter} className="re-q-m-card is-muted">
              <div className="re-q-m-top">
                <strong>{row.quarter} · 0 套</strong>
                <span className="re-meta">暂无成交</span>
              </div>
            </div>
          );
        }
        const qoqKey = `mobile-${row.quarter}-qoq`;
        const yoyKey = `mobile-${row.quarter}-yoy`;
        return (
          <div key={row.quarter} className="re-q-m-card">
            <div className="re-q-m-top">
              <div>
                <strong>{row.quarter}</strong>
                <span className="re-meta" style={{ marginLeft: 6 }}>
                  {row.dealCount} 套
                </span>
              </div>
              <span className="re-q-price-strong">
                {formatYuan(row.avgPriceYuan)}
                <span className="re-meta" style={{ marginLeft: 3, fontWeight: 500 }}>
                  元/㎡
                </span>
              </span>
            </div>
            <div className="re-q-m-actions">
              <button
                ref={el => registerTrigger(qoqKey, el)}
                type="button"
                className="re-q-m-action-btn"
                disabled={!row.qoq}
                onClick={() => onOpenDrill(row.quarter, 'qoq', qoqKey)}
              >
                <span className="re-q-m-action-lbl">
                  <span>季度环比</span>
                  {row.qoq ? <ChevronRightIcon style={{ fontSize: 13 }} /> : null}
                </span>
                <span
                  className={`re-q-m-action-val ${
                    row.qoq ? quarterlyToneClass(row.qoq.deltaYuan) : 're-q-flat'
                  }`}
                >
                  {row.qoq
                    ? `${formatSignedYuan(row.qoq.deltaYuan)} (${formatSignedQuarterPct(
                        row.qoq.deltaPct
                      )})`
                    : '暂无对比'}
                </span>
              </button>
              <button
                ref={el => registerTrigger(yoyKey, el)}
                type="button"
                className="re-q-m-action-btn"
                disabled={!row.yoy}
                onClick={() => onOpenDrill(row.quarter, 'yoy', yoyKey)}
              >
                <span className="re-q-m-action-lbl">
                  <span>季度同比</span>
                  {row.yoy ? <ChevronRightIcon style={{ fontSize: 13 }} /> : null}
                </span>
                <span
                  className={`re-q-m-action-val ${
                    row.yoy ? quarterlyToneClass(row.yoy.deltaYuan) : 're-q-flat'
                  }`}
                >
                  {row.yoy
                    ? `${formatSignedYuan(row.yoy.deltaYuan)} (${formatSignedQuarterPct(
                        row.yoy.deltaPct
                      )})`
                    : '暂无对比'}
                </span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** 独立「季度均价与结构拆解」卡片：支持小区/年份切换与原地户型价格效应/结构效应下钻。 */
export function CommunityQuarterlyCard({
  communityDeals,
  estates,
  selectedCommunity,
  onSelectCommunity,
}: CommunityQuarterlyCardProps) {
  const [yearFilter, setYearFilter] = useState<QuarterYearFilter>('2026');
  const [drill, setDrill] = useState<DrillTarget | null>(null);
  const triggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pendingFocusKeyRef = useRef<string | null>(null);

  const registerTrigger = useCallback((key: string, el: HTMLButtonElement | null) => {
    if (el) triggerRefs.current.set(key, el);
    else triggerRefs.current.delete(key);
  }, []);

  const overview = useMemo(
    () => buildCommunityQuarterlyOverview(communityDeals, selectedCommunity, yearFilter),
    [communityDeals, selectedCommunity, yearFilter]
  );

  // 切换小区或年份时收起旧下钻；若当前年份在新小区无数据则自动回退到最新有效年份
  useEffect(() => {
    setDrill(null);
  }, [selectedCommunity, yearFilter]);

  useEffect(() => {
    if (
      yearFilter !== 'all' &&
      overview.availableYears.length > 0 &&
      !overview.availableYears.includes(yearFilter)
    ) {
      setYearFilter(overview.availableYears[0]);
    }
  }, [overview.availableYears, yearFilter]);

  const drillDetail = useMemo(() => {
    if (!drill) return null;
    return decomposeCommunityQuarterPair(
      communityDeals,
      selectedCommunity,
      drill.quarter,
      drill.mode
    );
  }, [communityDeals, selectedCommunity, drill]);

  // 退回季度总览后恢复焦点到触发下钻的按钮
  useEffect(() => {
    if (!drill && pendingFocusKeyRef.current) {
      const target = triggerRefs.current.get(pendingFocusKeyRef.current);
      pendingFocusKeyRef.current = null;
      target?.focus({ preventScroll: true });
    }
  }, [drill]);

  const handleOpenDrill = useCallback(
    (quarter: string, mode: QuarterCompareMode, triggerKey: string) => {
      setDrill({ quarter, mode, triggerKey });
    },
    []
  );

  const handleBack = useCallback(() => {
    pendingFocusKeyRef.current = drill?.triggerKey ?? null;
    setDrill(null);
  }, [drill]);

  const handleSwitchMode = useCallback((mode: QuarterCompareMode) => {
    setDrill(prev => (prev ? { ...prev, mode } : null));
  }, []);

  const yearOptions = useMemo(
    () => [
      ...overview.availableYears.map(y => ({ value: y, label: `${y} 年` })),
      { value: 'all', label: '全部季度' },
    ],
    [overview.availableYears]
  );

  const communityCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of communityDeals) {
      counts.set(row.community_name, (counts.get(row.community_name) ?? 0) + 1);
    }
    return counts;
  }, [communityDeals]);

  return (
    <RealEstateChartCard
      anchorId="quarterlyHeading"
      title="季度均价与结构拆解"
      subtitle="拆开看均价涨跌：是同户型真涨了，还是不同价位户型卖的比例变了"
      asOfDate={overview.latestDealDate ?? '暂无'}
      disableDownload={overview.totalDealCount === 0}
      controls={
        !drillDetail ? (
          <>
            <Select<string>
              aria-label="结构拆解小区"
              value={selectedCommunity}
              style={{ width: 204 }}
              popupMatchSelectWidth={false}
              options={estates.map(name => ({
                value: name,
                label: `${name}（${communityCounts.get(name) ?? 0} 条）`,
              }))}
              onChange={val => onSelectCommunity(val)}
            />
            <div className="re-segmented" role="group" aria-label="季度年份筛选">
              {yearOptions.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  className="re-seg-btn"
                  aria-pressed={yearFilter === opt.value}
                  onClick={() => setYearFilter(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </>
        ) : undefined
      }
      notes={
        <>
          <p>
            季度均价按「成交单价 × 面积」加权计算，严格按单个小区独立统计，不受下方「面积」与「月份」筛选影响。
          </p>
          <p>
            两期均价变动精确拆解为「价格效应」（同户型自身单价变动）与「结构效应」（各户型成交面积占比变化及单期进出）；仅单期有成交的户型价格效应显示「—」，变动归入结构效应。
          </p>
        </>
      }
    >
      {drillDetail ? (
        <CommunityQuarterlyDrilldown
          detail={drillDetail}
          onBack={handleBack}
          onSwitchMode={handleSwitchMode}
        />
      ) : (
        <div className="re-q-body">
          <div className="re-q-table-wrap re-q-desktop-only">
            <table className="re-table re-q-table">
              <thead>
                <tr>
                  <th>季度</th>
                  <th className="is-num">成交套数</th>
                  <th className="is-num">成交均价 (元/㎡)</th>
                  <th className="is-num">季度环比（较上季）</th>
                  <th className="is-num">季度同比（较去年同季）</th>
                </tr>
              </thead>
              <tbody>
                {overview.rows.map(row => (
                  <tr
                    key={row.quarter}
                    className={row.avgPriceYuan === null ? 're-q-muted-row' : undefined}
                  >
                    <td>
                      <strong>{row.quarter}</strong>
                    </td>
                    <td className="is-num">{row.dealCount} 套</td>
                    <td className="is-num">
                      <span className="re-q-price-strong">
                        {formatYuan(row.avgPriceYuan)}
                      </span>
                    </td>
                    <td className="is-num">
                      <OverviewDeltaCell
                        quarter={row.quarter}
                        mode="qoq"
                        summary={row.qoq}
                        onOpenDrill={handleOpenDrill}
                        registerTrigger={registerTrigger}
                      />
                    </td>
                    <td className="is-num">
                      <OverviewDeltaCell
                        quarter={row.quarter}
                        mode="yoy"
                        summary={row.yoy}
                        onOpenDrill={handleOpenDrill}
                        registerTrigger={registerTrigger}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <MobileQuarterlyOverview
            rows={overview.rows}
            onOpenDrill={handleOpenDrill}
            registerTrigger={registerTrigger}
          />

          <div className="re-q-hint-row">
            <span>点击任意环比或同比数值，可原地展开该季度各户型的价格效应与结构效应拆解。</span>
            {overview.floorPlanLabels.length > 0 ? (
              <span>主力户型：{overview.floorPlanLabels.join(' / ')}</span>
            ) : null}
          </div>
        </div>
      )}
    </RealEstateChartCard>
  );
}
