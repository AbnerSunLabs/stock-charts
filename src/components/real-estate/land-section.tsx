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
        <span className="re-legend-dot" style={{ ['--dot' as string]: '#92b3ff' }}>
          成交面积（亩，左轴）
        </span>
        <span className="re-legend-dot" style={{ ['--dot' as string]: '#171a24' }}>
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
            <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
              tickFormatter={(v: string) => v.slice(2)}
              minTickGap={18}
            />
            <YAxis
              width={48}
              tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
              tickFormatter={(v: number) => v.toLocaleString('zh-CN')}
            />
            <YAxis
              yAxisId="fp"
              orientation="right"
              width={54}
              domain={['auto', 'auto']}
              tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
              tickFormatter={(v: number) => v.toLocaleString('zh-CN')}
            />
            <Tooltip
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
                        color: '#3b73f0',
                      },
                      { label: '成交总价', value: `${row.dealPriceYi.toFixed(2)} 亿元` },
                      {
                        label: '加权楼面价',
                        value:
                          row.weightedFloorPrice != null
                            ? `${row.weightedFloorPrice.toLocaleString('zh-CN')} 元/㎡`
                            : '—',
                      },
                    ]}
                    note="西安市公共资源交易中心成交公示"
                  />
                );
              }}
            />
            <Bar
              dataKey="areaMu"
              fill="#92b3ff"
              radius={[2, 2, 0, 0]}
              maxBarSize={34}
              isAnimationActive={false}
            />
            <Line
              yAxisId="fp"
              type="linear"
              dataKey="weightedFloorPrice"
              stroke="var(--text-primary)"
              strokeWidth={1.8}
              dot={{ r: 2.5 }}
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
