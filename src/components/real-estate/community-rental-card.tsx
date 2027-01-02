'use client';

import { useMemo, useState } from 'react';
import { Button, Select } from 'antd';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  SHARP_BAR_CURSOR,
  SHARP_GRID_PROPS,
  SHARP_PALETTE,
  SHARP_X_AXIS_PROPS,
  SHARP_Y_AXIS_PROPS,
} from '@/lib/charts/sharp-chart-theme';
import {
  buildCommunityRentalSummary,
  formatReferenceSaleKind,
  type CommunityRentalEnrichedRow,
  type CommunityRentalMonthPoint,
} from '@/lib/real-estate/community-rentals';
import type { CommunityDealRow, CommunityRentalRow } from '@/lib/real-estate/types';

import { RealEstateChartCard } from './real-estate-chart-card';
import { RealEstateTooltipCard } from './tooltip-card';

export interface CommunityRentalCardProps {
  communityRentals: CommunityRentalRow[];
  communityDeals: CommunityDealRow[];
  errorMsg: string | null;
  onRetry: () => void;
}

interface DealRentBarDatum {
  label: string;
  listRent: number | null;
  dealRent: number;
  row: CommunityRentalEnrichedRow;
}

function formatArea(area: number): string {
  return Number.isInteger(area) ? String(area) : area.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function formatDiscountLabel(pct: number | null): string {
  if (pct === null) return '—';
  if (Math.abs(pct) < 0.05) return '平挂牌';
  return pct > 0 ? `议价 −${pct.toFixed(1)}%` : `溢价 +${Math.abs(pct).toFixed(1)}%`;
}

/** 小区租赁与租售比模块：展示实际成交租金、面积加权单平月租及对应期二手成交均价租售比。 */
export function CommunityRentalCard({
  communityRentals,
  communityDeals,
  errorMsg,
  onRetry,
}: CommunityRentalCardProps) {
  const rentalCommunities = useMemo(() => {
    return Array.from(new Set(communityRentals.map(r => r.community_name))).sort((a, b) =>
      a.localeCompare(b, 'zh-CN')
    );
  }, [communityRentals]);

  const [selectedCommunity, setSelectedCommunity] = useState<string>('');
  const [monthFilter, setMonthFilter] = useState<string>('');

  const activeCommunity = useMemo(() => {
    if (rentalCommunities.length === 0) return '';
    if (selectedCommunity && rentalCommunities.includes(selectedCommunity)) {
      return selectedCommunity;
    }
    if (rentalCommunities.includes('中海天谷时代')) return '中海天谷时代';
    return rentalCommunities[0];
  }, [rentalCommunities, selectedCommunity]);

  const summary = useMemo(
    () =>
      activeCommunity
        ? buildCommunityRentalSummary(communityRentals, communityDeals, activeCommunity, monthFilter)
        : null,
    [communityRentals, communityDeals, activeCommunity, monthFilter]
  );

  const showMonthlyTrend = Boolean(
    summary && !monthFilter && summary.monthlyTrend.length >= 2
  );

  const dealBarData = useMemo<DealRentBarDatum[]>(() => {
    if (!summary) return [];
    return summary.rows.map(row => {
      const floorTier = row.floor_info.split('/')[0]?.trim() ?? '';
      return {
        label: [
          `${formatArea(row.area_sqm)}㎡`,
          floorTier,
        ]
          .filter(Boolean)
          .join(' '),
        listRent: row.list_rent_yuan,
        dealRent: row.deal_rent_yuan,
        row,
      };
    });
  }, [summary]);

  const handleCommunityChange = (val: string) => {
    setSelectedCommunity(val);
    setMonthFilter('');
  };

  return (
    <RealEstateChartCard
      anchorId="rentalHeading"
      title="小区租赁与租售比"
      subtitle={
        activeCommunity
          ? `${activeCommunity} · 实际成交月租、单平月租与对应期二手成交价年化租售比`
          : '重点关注小区住宅租赁成交与租售比'
      }
      asOfDate={summary?.latestDealDate ?? '暂无'}
      disableDownload={!summary || summary.rentalCount === 0}
      controls={
        rentalCommunities.length > 0 ? (
          <>
            <Select<string>
              aria-label="租赁小区"
              value={activeCommunity}
              style={{ width: 164 }}
              popupMatchSelectWidth={false}
              options={rentalCommunities.map(name => ({ value: name, label: name }))}
              onChange={handleCommunityChange}
            />
            <Select<string>
              aria-label="租赁月份"
              value={monthFilter}
              style={{ width: 118 }}
              options={[
                { value: '', label: '全部月份' },
                ...(summary?.availableMonths ?? []).map(m => ({ value: m, label: m })),
              ]}
              onChange={val => setMonthFilter(val)}
            />
          </>
        ) : undefined
      }
      legend={
        summary && summary.rentalCount > 0 ? (
          <div className="re-q-legend">
            {showMonthlyTrend ? (
              <>
                <span className="re-q-legend-item">
                  <span
                    className="re-q-swatch"
                    style={{ background: 'var(--chart-bar-muted, #cbd5e1)' }}
                  />
                  <span>面积加权月租（元/㎡·月）</span>
                </span>
                <span className="re-q-legend-item">
                  <span
                    className="re-q-swatch"
                    style={{ background: 'var(--editorial-ink)' }}
                  />
                  <span>年化租售比（%）</span>
                </span>
              </>
            ) : (
              <>
                <span className="re-q-legend-item">
                  <span
                    className="re-q-swatch"
                    style={{ background: 'var(--chart-bar-muted, #cbd5e1)' }}
                  />
                  <span>挂牌月租（元/月）</span>
                </span>
                <span className="re-q-legend-item">
                  <span
                    className="re-q-swatch"
                    style={{ background: 'var(--editorial-ink)' }}
                  />
                  <span>成交月租（元/月）</span>
                </span>
              </>
            )}
          </div>
        ) : undefined
      }
      notes={
        <>
          <p>
            租赁明细按个人提供的「链家/贝壳租赁」成交截图录入，仅对已登录账号开放查看；月度汇总截图无具体成交日时按月末日期落库。
          </p>
          <p>
            年化租售比（毛租金回报率）= 面积加权单平月租 × 12 ÷ 参考二手成交均价；售租比 = 参考成交均价 ÷（单平月租 × 12）。参考售价优先取该小区同月面积加权成交均价，无同月成交时依次回退同季或最近有成交月份，未扣除空置期、物业与税费成本。
          </p>
        </>
      }
    >
      {errorMsg && communityRentals.length === 0 ? (
        <div className="re-note" style={{ textAlign: 'center', padding: '24px 16px' }}>
          <p style={{ margin: '0 0 10px' }}>{errorMsg}</p>
          <Button size="small" onClick={onRetry}>
            重试
          </Button>
        </div>
      ) : !summary || summary.rentalCount === 0 ? (
        <div className="re-meta" style={{ padding: '36px 0', textAlign: 'center' }}>
          暂无符合当前筛选条件的租赁成交记录
        </div>
      ) : (
        <>
          <div className="re-rental-strip" aria-label="租赁与租售比核心指标">
            <div className="re-rental-kpi">
              <span className="re-rental-kpi-label">面积加权月租</span>
              <span className="re-rental-kpi-val">
                {summary.weightedUnitRentYuan?.toFixed(2)} 元/㎡·月
              </span>
              <span className="re-rental-kpi-sub">
                套均 {summary.avgMonthlyRentYuan?.toLocaleString('zh-CN')} 元/月 · {summary.rentalCount} 套
              </span>
            </div>

            <div className="re-rental-kpi">
              <span className="re-rental-kpi-label">参考成交均价</span>
              <span className="re-rental-kpi-val">
                {summary.refSalePrice
                  ? `${summary.refSalePrice.avgUnitPriceYuan.toLocaleString('zh-CN')} 元/㎡`
                  : '—'}
              </span>
              <span className="re-rental-kpi-sub">
                {summary.refSalePrice
                  ? `${summary.refSalePrice.periodLabel} ${formatReferenceSaleKind(summary.refSalePrice.kind)} · ${summary.refSalePrice.dealCount} 套`
                  : '暂无对应二手成交均价'}
              </span>
            </div>

            <div className="re-rental-kpi">
              <span className="re-rental-kpi-label">年化租售比</span>
              <span className="re-rental-kpi-val re-rental-kpi-val--accent">
                {summary.grossYieldPct != null ? `${summary.grossYieldPct.toFixed(2)}%` : '—'}
              </span>
              <span className="re-rental-kpi-sub">
                {summary.headlineYm
                  ? `${summary.headlineYm} 毛租金年化回报率`
                  : '年租金 ÷ 参考售价'}
              </span>
            </div>

            <div className="re-rental-kpi">
              <span className="re-rental-kpi-label">售租比（回本年限）</span>
              <span className="re-rental-kpi-val">
                {summary.priceToRentYears != null ? `${summary.priceToRentYears.toFixed(1)} 年` : '—'}
              </span>
              <span className="re-rental-kpi-sub">
                {summary.avgDiscountPct != null
                  ? `平均${formatDiscountLabel(summary.avgDiscountPct)}`
                  : '参考售价 ÷ 年租金'}
              </span>
            </div>
          </div>

          <div className="re-chart-wrap re-rental-chart-wrap">
            {showMonthlyTrend ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={summary.monthlyTrend}
                  margin={{ left: 0, right: 12, top: 14, bottom: 4 }}
                >
                  <CartesianGrid {...SHARP_GRID_PROPS} />
                  <XAxis dataKey="ym" {...SHARP_X_AXIS_PROPS} />
                  <YAxis
                    yAxisId="rent"
                    width={48}
                    {...SHARP_Y_AXIS_PROPS}
                    tickFormatter={(v: number) => `${v}`}
                  />
                  <YAxis
                    yAxisId="yield"
                    orientation="right"
                    width={48}
                    {...SHARP_Y_AXIS_PROPS}
                    tickFormatter={(v: number) => `${v.toFixed(1)}%`}
                  />
                  <Tooltip
                    cursor={SHARP_BAR_CURSOR}
                    content={({ active, payload }) => {
                      const pt = payload?.[0]?.payload as CommunityRentalMonthPoint | undefined;
                      if (!active || !pt) return null;
                      return (
                        <RealEstateTooltipCard
                          title={activeCommunity}
                          date={pt.ym}
                          rows={[
                            {
                              label: '面积加权月租',
                              value: `${pt.weightedUnitRentYuan.toFixed(2)} 元/㎡·月`,
                              color: SHARP_PALETTE.slate,
                            },
                            {
                              label: '套均月租',
                              value: `${pt.avgMonthlyRentYuan.toLocaleString('zh-CN')} 元/月`,
                            },
                            {
                              label: '年化租售比',
                              value:
                                pt.grossYieldPct != null ? `${pt.grossYieldPct.toFixed(2)}%` : '—',
                              color: 'var(--editorial-ink)',
                            },
                            {
                              label: '售租比',
                              value:
                                pt.priceToRentYears != null
                                  ? `${pt.priceToRentYears.toFixed(1)} 年`
                                  : '—',
                            },
                          ]}
                          note={
                            pt.refSalePrice
                              ? `参考均价 ${pt.refSalePrice.avgUnitPriceYuan.toLocaleString('zh-CN')} 元/㎡（${pt.refSalePrice.periodLabel}）· ${pt.rentalCount} 套`
                              : `${pt.rentalCount} 套`
                          }
                        />
                      );
                    }}
                  />
                  <Bar
                    yAxisId="rent"
                    dataKey="weightedUnitRentYuan"
                    fill="var(--chart-bar-muted, #cbd5e1)"
                    radius={[1, 1, 0, 0]}
                    maxBarSize={32}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="yield"
                    type="linear"
                    dataKey="grossYieldPct"
                    stroke="var(--editorial-ink)"
                    strokeWidth={2}
                    dot={{ r: 3, fill: 'var(--bg-card)', stroke: 'var(--editorial-ink)', strokeWidth: 1.6 }}
                    activeDot={{ r: 4.5, fill: 'var(--bg-card)', stroke: 'var(--editorial-ink)', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={dealBarData}
                  margin={{ left: 0, right: 14, top: 14, bottom: 4 }}
                  barGap={4}
                >
                  <CartesianGrid {...SHARP_GRID_PROPS} />
                  <XAxis dataKey="label" interval={0} {...SHARP_X_AXIS_PROPS} />
                  <YAxis
                    width={54}
                    {...SHARP_Y_AXIS_PROPS}
                    tickFormatter={(v: number) => v.toLocaleString('zh-CN')}
                  />
                  <Tooltip
                    cursor={SHARP_BAR_CURSOR}
                    content={({ active, payload }) => {
                      const item = payload?.[0]?.payload as DealRentBarDatum | undefined;
                      if (!active || !item) return null;
                      const { row } = item;
                      return (
                        <RealEstateTooltipCard
                          title={`${row.community_name} · ${formatArea(row.area_sqm)}㎡`}
                          date={row.ym}
                          rows={[
                            {
                              label: '挂牌月租',
                              value:
                                row.list_rent_yuan != null
                                  ? `${row.list_rent_yuan.toLocaleString('zh-CN')} 元/月`
                                  : '—',
                              color: SHARP_PALETTE.slate,
                            },
                            {
                              label: '成交月租',
                              value: `${row.deal_rent_yuan.toLocaleString('zh-CN')} 元/月`,
                              color: 'var(--editorial-ink)',
                            },
                            {
                              label: '单平月租',
                              value: `${row.unitRentYuanPerSqm.toFixed(2)} 元/㎡·月`,
                            },
                            {
                              label: '折算租售比',
                              value:
                                row.grossYieldPct != null
                                  ? `${row.grossYieldPct.toFixed(2)}%（${row.priceToRentYears?.toFixed(1)} 年）`
                                  : '—',
                              color: SHARP_PALETTE.cobalt,
                            },
                          ]}
                          note={[
                            row.layout,
                            row.floor_info,
                            row.orientation,
                            formatDiscountLabel(row.discountPct),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        />
                      );
                    }}
                  />
                  <Bar
                    dataKey="listRent"
                    name="挂牌月租"
                    fill="var(--chart-bar-muted, #cbd5e1)"
                    radius={[1, 1, 0, 0]}
                    maxBarSize={32}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="dealRent"
                    name="成交月租"
                    fill="var(--editorial-ink)"
                    radius={[1, 1, 0, 0]}
                    maxBarSize={32}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="re-table-block">
            <div className="re-table-head">
              <h3 className="re-compact-title">租赁成交明细</h3>
              <span className="re-meta">共 {summary.rows.length} 条</span>
            </div>
            <div className="re-table-scroll">
              <table className="re-table">
                <thead>
                  <tr>
                    <th>成交月份</th>
                    <th>面积</th>
                    <th>户型</th>
                    <th>楼层 / 朝向</th>
                    <th>挂牌月租</th>
                    <th>成交月租</th>
                    <th>单平月租</th>
                    <th>折算租售比</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.rows.map(row => (
                    <tr key={row.id}>
                      <td>{row.ym}</td>
                      <td>{formatArea(row.area_sqm)} ㎡</td>
                      <td>{row.layout || '—'}</td>
                      <td>{[row.floor_info, row.orientation].filter(Boolean).join(' · ') || '—'}</td>
                      <td>
                        {row.list_rent_yuan != null
                          ? `${row.list_rent_yuan.toLocaleString('zh-CN')} 元`
                          : '—'}
                      </td>
                      <td>
                        <strong>{row.deal_rent_yuan.toLocaleString('zh-CN')} 元</strong>
                      </td>
                      <td>
                        <strong>{row.unitRentYuanPerSqm.toFixed(2)} 元/㎡</strong>
                      </td>
                      <td>
                        {row.grossYieldPct != null
                          ? `${row.grossYieldPct.toFixed(2)}%`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </RealEstateChartCard>
  );
}
