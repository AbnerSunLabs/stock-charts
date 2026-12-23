'use client';

import { useMemo, useState } from 'react';
import { Select } from 'antd';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  SHARP_BAR_RADIUS,
  SHARP_CROSSHAIR_CURSOR,
  SHARP_GRID_PROPS,
  SHARP_PALETTE,
  SHARP_X_AXIS_PROPS,
  SHARP_Y_AXIS_PROPS,
  sharpActiveDot,
  sharpHollowDot,
} from '@/lib/charts/sharp-chart-theme';
import {
  LAND_DISTRICT_ORDER,
  buildLandBuckets,
  toSafeExternalUrl,
} from '@/lib/real-estate/analytics';
import type { LandPeriodOption, XianLandDealRow } from '@/lib/real-estate/types';

import { RealEstateChartCard } from './real-estate-chart-card';
import { RealEstateTooltipCard } from './tooltip-card';

export interface LandSectionProps {
  landDeals: XianLandDealRow[];
}

/** 板块/土拍层：西安住宅及商住用地出让走势与成交明细。 */
export function LandSection({ landDeals }: LandSectionProps) {
  const [district, setDistrict] = useState<string>('');
  const [period, setPeriod] = useState<LandPeriodOption>('quarter');

  const districts = useMemo(() => {
    const present = new Set(landDeals.map((d) => d.district).filter(Boolean));
    const ordered = LAND_DISTRICT_ORDER.filter((d) => present.has(d));
    const extra = Array.from(present)
      .filter((d) => !LAND_DISTRICT_ORDER.includes(d))
      .sort((a, b) => a.localeCompare(b, 'zh-CN'));
    return [...ordered, ...extra];
  }, [landDeals]);

  const { buckets, filtered, totalMu, totalYi, overallFloorPrice } = useMemo(
    () => buildLandBuckets(landDeals, district, period),
    [landDeals, district, period]
  );
  const latestDealDate = landDeals[0]?.deal_date ?? '暂无';

  return (
    <RealEstateChartCard
      anchorId="landHeading"
      title="西安住宅用地出让"
      subtitle="全市及各区已成交住宅与商住用地面积、加权平均楼面价及逐宗成交明细"
      asOfDate={latestDealDate}
      controls={
        <>
          <Select<string>
            aria-label="土地出让区域"
            value={district}
            style={{ width: 132 }}
            options={[
              { value: '', label: '全市' },
              ...districts.map((d) => ({ value: d, label: d })),
            ]}
            onChange={(val) => setDistrict(val)}
          />
          <div className="re-segmented" role="group" aria-label="土拍时间分组">
            <button
              type="button"
              className="re-seg-btn"
              aria-pressed={period === 'quarter'}
              onClick={() => setPeriod('quarter')}
            >
              按季度
            </button>
            <button
              type="button"
              className="re-seg-btn"
              aria-pressed={period === 'month'}
              onClick={() => setPeriod('month')}
            >
              按月
            </button>
          </div>
        </>
      }
      notes={
        <>
          <p>
            数据来自西安市公共资源交易中心已成交的住宅及商住用地公示，不含流拍及纯商办、工业用地。
          </p>
          <p>
            楼面价 = 成交总价 ÷ 规划最大地上建筑面积；个别建面指标异常的地块计入面积和宗数，不参与楼面价加权平均。点击宗地编号可查看官方公示原文。
          </p>
        </>
      }
    >

      <div className="re-legend-row">
        <span className="re-legend-dot" style={{ ['--dot' as string]: SHARP_PALETTE.steelBlue }}>
          成交面积（亩，左轴）
        </span>
        <span className="re-legend-dot" style={{ ['--dot' as string]: SHARP_PALETTE.ink }}>
          加权平均楼面价（元/㎡，右轴）
        </span>
        <span className="re-meta" style={{ marginLeft: 'auto' }}>
          {district || '全市'}共 {filtered.length} 宗 · {totalMu.toLocaleString('zh-CN')} 亩 ·{' '}
          {totalYi.toLocaleString('zh-CN')} 亿元
          {overallFloorPrice != null
            ? ` · 均价 ${overallFloorPrice.toLocaleString('zh-CN')} 元/㎡`
            : ''}
        </span>
      </div>

      <div className="re-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={buckets} margin={{ left: 0, right: 8, top: 14, bottom: 4 }}>
            <CartesianGrid {...SHARP_GRID_PROPS} />
            <XAxis
              dataKey="label"
              {...SHARP_X_AXIS_PROPS}
              tickFormatter={(v: string) => v.slice(2)}
              minTickGap={18}
            />
            <YAxis
              width={46}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => v.toLocaleString('zh-CN')}
            />
            <YAxis
              yAxisId="fp"
              orientation="right"
              width={52}
              domain={['auto', 'auto']}
              {...SHARP_Y_AXIS_PROPS}
              tickFormatter={(v: number) => v.toLocaleString('zh-CN')}
            />
            <Tooltip
              cursor={SHARP_CROSSHAIR_CURSOR}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as (typeof buckets)[number] | undefined;
                if (!active || !row) return null;
                return (
                  <RealEstateTooltipCard
                    title={`${district || '全市'}住宅用地成交`}
                    date={row.label}
                    rows={[
                      { label: '成交宗数', value: `${row.count} 宗` },
                      {
                        label: '成交面积',
                        value: `${row.areaMu.toLocaleString('zh-CN')} 亩`,
                        color: SHARP_PALETTE.steelBlue,
                      },
                      { label: '成交总价', value: `${row.dealPriceYi.toFixed(2)} 亿元` },
                      {
                        label: '加权楼面价',
                        value:
                          row.weightedFloorPrice != null
                            ? `${row.weightedFloorPrice.toLocaleString('zh-CN')} 元/㎡`
                            : '—',
                        color: SHARP_PALETTE.ink,
                      },
                    ]}
                    note="西安市公共资源交易中心成交公示"
                  />
                );
              }}
            />
            <Bar
              dataKey="areaMu"
              fill={SHARP_PALETTE.steelBlue}
              fillOpacity={0.65}
              radius={SHARP_BAR_RADIUS}
              maxBarSize={30}
              isAnimationActive={false}
            />
            <Line
              yAxisId="fp"
              type="linear"
              dataKey="weightedFloorPrice"
              stroke={SHARP_PALETTE.ink}
              strokeWidth={1.75}
              dot={sharpHollowDot(SHARP_PALETTE.ink, 2.4)}
              activeDot={sharpActiveDot(SHARP_PALETTE.ink, 3.8)}
              connectNulls={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="re-table-block">
        <div className="re-table-head">
          <h3 className="re-compact-title">土拍成交明细</h3>
          <span className="re-meta">共 {filtered.length} 宗</span>
        </div>
        <div className="re-table-scroll">
          <table className="re-table">
            <thead>
              <tr>
                <th>成交日期</th>
                <th>区域</th>
                <th>宗地编号</th>
                <th>出让面积</th>
                <th>成交总价</th>
                <th>楼面价</th>
                <th>竞得人</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length > 0 ? (
                filtered.map((x) => (
                  <tr key={`${x.deal_date}-${x.parcel_code}`}>
                    <td>{x.deal_date}</td>
                    <td
                      style={
                        x.district === '高新区' ? { color: 'var(--text-accent)', fontWeight: 600 } : undefined
                      }
                    >
                      {x.district}
                    </td>
                    <td>
                      {toSafeExternalUrl(x.source_url) ? (
                        <a
                          href={toSafeExternalUrl(x.source_url) ?? undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="re-source-link"
                        >
                          {x.parcel_code}
                        </a>
                      ) : (
                        x.parcel_code
                      )}
                    </td>
                    <td>{x.area_mu.toFixed(2)} 亩</td>
                    <td>
                      <strong>{x.deal_price_wan.toLocaleString('zh-CN')} 万元</strong>
                    </td>
                    <td>
                      {x.floor_price_yuan != null ? (
                        <strong>{x.floor_price_yuan.toLocaleString('zh-CN')} 元/㎡</strong>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td
                      style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis' }}
                      title={`${x.location}${x.buyer ? ` · ${x.buyer}` : ''}`}
                    >
                      {x.buyer || '—'}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7}>暂无符合筛选条件的土地成交记录。</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </RealEstateChartCard>
  );
}
