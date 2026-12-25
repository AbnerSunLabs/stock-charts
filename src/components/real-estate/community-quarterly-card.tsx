'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Select } from 'antd';

import { EDITORIAL_DECOMPOSITION_PALETTE } from '@/lib/charts/sharp-chart-theme';
import {
  buildCommunityQuarterlyOverview,
  decomposeCommunityQuarterPair,
  type QuarterCompareMode,
  type QuarterYearFilter,
} from '@/lib/real-estate/community-quarterly';
import type { CommunityDealRow } from '@/lib/real-estate/types';

import { CommunityQuarterlyChart } from './community-quarterly-chart';
import { CommunityQuarterlyDrilldown } from './community-quarterly-drilldown';
import { RealEstateChartCard } from './real-estate-chart-card';

export interface CommunityQuarterlyCardProps {
  communityDeals: CommunityDealRow[];
  estates: string[];
  selectedCommunity: string;
  onSelectCommunity: (community: string) => void;
}

/** 独立「小区季度均价与结构拆解」模块：柱线图直观拆分价格/结构效应，点击季度点位无缝展开三线表。 */
export function CommunityQuarterlyCard({
  communityDeals,
  estates,
  selectedCommunity,
  onSelectCommunity,
}: CommunityQuarterlyCardProps) {
  const [mode, setMode] = useState<QuarterCompareMode>('qoq');
  const [yearFilter, setYearFilter] = useState<QuarterYearFilter>('2026');
  const [selectedQuarter, setSelectedQuarter] = useState<string | null>(null);
  const columnRefs = useRef<Map<string, SVGGElement>>(new Map());
  const pendingFocusQuarterRef = useRef<string | null>(null);

  const registerColumnRef = useCallback((quarter: string, el: SVGGElement | null) => {
    if (el) columnRefs.current.set(quarter, el);
    else columnRefs.current.delete(quarter);
  }, []);

  const overview = useMemo(
    () => buildCommunityQuarterlyOverview(communityDeals, selectedCommunity, yearFilter),
    [communityDeals, selectedCommunity, yearFilter]
  );

  // 切换小区或年份时收起下钻；若当前年份在新小区无数据则自动切到最新有效年份
  useEffect(() => {
    setSelectedQuarter(null);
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
    if (!selectedQuarter) return null;
    return decomposeCommunityQuarterPair(
      communityDeals,
      selectedCommunity,
      selectedQuarter,
      mode
    );
  }, [communityDeals, selectedCommunity, selectedQuarter, mode]);

  // Esc 或收起后把焦点交还给对应的季度柱区，保持键盘操作闭环
  useEffect(() => {
    if (!selectedQuarter && pendingFocusQuarterRef.current) {
      const target = columnRefs.current.get(pendingFocusQuarterRef.current);
      pendingFocusQuarterRef.current = null;
      target?.focus({ preventScroll: true });
    }
  }, [selectedQuarter]);

  const handleModeChange = useCallback(
    (nextMode: QuarterCompareMode) => {
      setMode(nextMode);
      // 切换口径时若当前选中季度在新口径下无对比数据，立即清除选中态，避免切回旧口径时意外重开下钻
      if (
        selectedQuarter &&
        !decomposeCommunityQuarterPair(
          communityDeals,
          selectedCommunity,
          selectedQuarter,
          nextMode
        )
      ) {
        setSelectedQuarter(null);
      }
    },
    [communityDeals, selectedCommunity, selectedQuarter]
  );

  const handleSelectQuarter = useCallback((quarter: string) => {
    setSelectedQuarter(prev => (prev === quarter ? null : quarter));
  }, []);

  const handleCloseDrill = useCallback(() => {
    pendingFocusQuarterRef.current = selectedQuarter;
    setSelectedQuarter(null);
  }, [selectedQuarter]);

  const yearOptions = useMemo(
    () => [
      ...overview.availableYears.map(y => ({ value: y, label: y })),
      { value: 'all', label: '全部' },
    ],
    [overview.availableYears]
  );

  const modeWord = mode === 'qoq' ? '环比' : '同比';

  return (
    <RealEstateChartCard
      anchorId="quarterlyHeading"
      title="小区季度均价与结构拆解"
      subtitle={`${selectedCommunity} · 折线为整体均价${modeWord}，柱体拆分为价格效应与结构效应`}
      asOfDate={overview.latestDealDate ?? '暂无'}
      disableDownload={overview.totalDealCount === 0}
      controls={
        <>
          <Select<string>
            aria-label="结构拆解小区"
            value={selectedCommunity}
            style={{ width: 164 }}
            popupMatchSelectWidth={false}
            options={estates.map(name => ({ value: name, label: name }))}
            onChange={val => onSelectCommunity(val)}
          />
          <div className="re-segmented" role="group" aria-label="对比口径">
            <button
              type="button"
              className="re-seg-btn"
              aria-pressed={mode === 'qoq'}
              onClick={() => handleModeChange('qoq')}
            >
              环比
            </button>
            <button
              type="button"
              className="re-seg-btn"
              aria-pressed={mode === 'yoy'}
              onClick={() => handleModeChange('yoy')}
            >
              同比
            </button>
          </div>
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
      }
      legend={
        <div className="re-q-legend">
          <span className="re-q-legend-item">
            <span
              className="re-q-swatch"
              style={{ background: EDITORIAL_DECOMPOSITION_PALETTE.price }}
            />
            <span>价格效应（同户型涨跌）</span>
          </span>
          <span className="re-q-legend-item">
            <span
              className="re-q-swatch"
              style={{ background: EDITORIAL_DECOMPOSITION_PALETTE.structure }}
            />
            <span>结构效应（户型占比变动）</span>
          </span>
          <span className="re-q-legend-item">
            <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true">
              <line
                x1="0"
                y1="5"
                x2="18"
                y2="5"
                stroke={EDITORIAL_DECOMPOSITION_PALETTE.totalLine}
                strokeWidth="1.8"
              />
              <circle
                cx="9"
                cy="5"
                r="2.8"
                fill="var(--bg-card)"
                stroke={EDITORIAL_DECOMPOSITION_PALETTE.totalLine}
                strokeWidth="1.6"
              />
            </svg>
            <span>整体均价{modeWord}</span>
          </span>
        </div>
      }
      notes={
        <>
          <p>
            季度均价按「成交单价 × 面积」加权计算，严格按单个小区独立统计，不受下方「面积」与「月份」筛选影响。
          </p>
          <p>
            拆解公式：整体均价变动 = Σ 基期占比 × 同户型单价变动（价格效应） + Σ 户型单价 × 占比变化（结构效应）；仅单期有成交的户型价格效应显示「—」，变动归入结构效应；分项取整后与合计数可能相差 ±1 元。
          </p>
        </>
      }
    >
      <CommunityQuarterlyChart
        communityName={selectedCommunity}
        mode={mode}
        rows={overview.rows}
        selectedQuarter={selectedQuarter}
        onSelectQuarter={handleSelectQuarter}
        registerColumnRef={registerColumnRef}
      />

      {drillDetail ? (
        <CommunityQuarterlyDrilldown
          detail={drillDetail}
          onBack={handleCloseDrill}
        />
      ) : null}
    </RealEstateChartCard>
  );
}
