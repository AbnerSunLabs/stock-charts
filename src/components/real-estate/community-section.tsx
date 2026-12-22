'use client';

import { useMemo, useState } from 'react';
import { Button, Spin } from 'antd';
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  COMMUNITY_COLORS,
  buildCommunityScatter,
  type CommunityScatterPoint,
} from '@/lib/real-estate/analytics';
import type {
  CommunityDealRow,
  CommunitySizeOption,
} from '@/lib/real-estate/types';

import { RealEstateChartCard } from './real-estate-chart-card';
import { RealEstateTooltipCard } from './tooltip-card';

export interface CommunitySectionProps {
  communityDeals: CommunityDealRow[];
  isAuthenticated: boolean;
  authChecking: boolean;
  loading: boolean;
  errorMsg: string | null;
  onRequestLogin: () => void;
  onRetry: () => void;
}

const PLACEHOLDER_BAR_HEIGHTS = [58, 72, 64, 86, 78, 66, 80, 62, 74, 68, 70, 60];

function formatUnit(row: CommunityDealRow): string {
  return `${row.unit_price_approx ? '≈' : ''}${row.unit_price_yuan.toLocaleString('zh-CN')}`;
}

/** 小区层：重点小区成交价散点图与成交明细表（仅登录后可见，未登录展示毛玻璃蒙层）。 */
export function CommunitySection({
  communityDeals,
  isAuthenticated,
  authChecking,
  loading,
  errorMsg,
  onRequestLogin,
  onRetry,
}: CommunitySectionProps) {
  const [sizeRange, setSizeRange] = useState<CommunitySizeOption>('all');
  const [estate, setEstate] = useState<string>('');
  const [month, setMonth] = useState<string>('');

  const estates = useMemo(
    () => Array.from(new Set(communityDeals.map((d) => d.community_name))),
    [communityDeals]
  );
  const months = useMemo(
    () => Array.from(new Set(communityDeals.map((d) => d.ym))).sort().reverse(),
    [communityDeals]
  );

  const { rows, points, ticks } = useMemo(
    () => buildCommunityScatter(communityDeals, sizeRange, estate, month),
    [communityDeals, sizeRange, estate, month]
  );

  const tickIndices = useMemo(() => ticks.map((_, i) => i), [ticks]);
  const latestCommunityDate = isAuthenticated
    ? (communityDeals[0]?.deal_date ?? '暂无')
    : '登录后查看';

  return (
    <RealEstateChartCard
      anchorId="archiveHeading"
      title="小区成交价"
      subtitle="重点关注小区二手房成交单价散点分布与逐笔成交明细"
      asOfDate={latestCommunityDate}
      disableDownload={!isAuthenticated || communityDeals.length === 0}
      controls={
        isAuthenticated ? (
          <>
            <select
              className="re-select"
              aria-label="成交面积"
              value={sizeRange}
              onChange={(e) => setSizeRange(e.target.value as CommunitySizeOption)}
            >
              <option value="all">全部面积</option>
              <option value="near">125–144㎡</option>
              <option value="exact">133–134㎡</option>
            </select>
            <select
              className="re-select"
              aria-label="成交小区"
              value={estate}
              onChange={(e) => setEstate(e.target.value)}
            >
              <option value="">全部小区</option>
              {estates.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              className="re-select"
              aria-label="成交月份"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            >
              <option value="">全部月份</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </>
        ) : undefined
      }
      notes={
        <>
          <p>
            所有记录均严格按个人提供的「西安房小团」微信小程序截图录入，仅对已登录账号开放查看。
          </p>
          <p>
            单价按截图从万元/㎡换算为元/㎡，“≈”表示约数，“—”表示原图未提供；比较单价时建议结合楼层、装修与户型综合判断。
          </p>
        </>
      }
    >

      {!isAuthenticated ? (
        <div className="re-gated-wrap" data-testid="community-login-overlay">
          <div className="re-gated-backdrop" aria-hidden="true">
            <div className="re-gated-bars">
              {PLACEHOLDER_BAR_HEIGHTS.map((h, i) => (
                <div key={i} className="re-gated-bar" style={{ height: `${h}%` }} />
              ))}
            </div>
            <div className="re-gated-lines">
              <div className="re-gated-line" style={{ width: '92%' }} />
              <div className="re-gated-line" style={{ width: '84%' }} />
              <div className="re-gated-line" style={{ width: '88%' }} />
            </div>
          </div>
          <div className="re-gated-overlay">
            {authChecking ? (
              <Spin tip="正在核验登录状态…">
                <div className="h-14 w-48" aria-hidden />
              </Spin>
            ) : (
              <>
                <h3 className="re-gated-title">登录后查看小区成交价</h3>
                <p className="re-gated-desc">
                  小区成交散点图与成交明细仅对已登录账号开放，上方全国、西安网签与土拍数据无需登录即可浏览。
                </p>
                <Button type="primary" onClick={onRequestLogin}>
                  使用 GitHub 登录
                </Button>
              </>
            )}
          </div>
        </div>
      ) : loading && communityDeals.length === 0 ? (
        <div className="flex min-h-[240px] items-center justify-center py-10">
          <Spin tip="正在加载小区成交记录…">
            <div className="h-16 w-48" aria-hidden />
          </Spin>
        </div>
      ) : errorMsg && communityDeals.length === 0 ? (
        <div className="re-note" style={{ textAlign: 'center', padding: '24px 16px' }}>
          <p style={{ margin: '0 0 10px' }}>{errorMsg}</p>
          <Button size="small" onClick={onRetry}>
            重试
          </Button>
        </div>
      ) : (
        <>
          <div className="re-legend-row">
            <span className="re-meta" style={{ marginRight: 'auto' }}>
              成交单价（元/㎡）　共 {rows.length} 条记录
            </span>
            {estates.map((name) => (
              <span
                key={name}
                className="re-legend-dot"
                style={{ ['--dot' as string]: COMMUNITY_COLORS[name] ?? '#64748b' }}
              >
                {name}
              </span>
            ))}
          </div>

          <div className="re-chart-wrap">
            {points.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ left: 0, right: 14, top: 14, bottom: 4 }}>
                  <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
                  <XAxis
                    type="number"
                    dataKey="x"
                    domain={[-0.48, Math.max(0, ticks.length - 1) + 0.48]}
                    ticks={tickIndices}
                    tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                    tickFormatter={(idx: number) => ticks[idx]?.slice(2) ?? ''}
                    minTickGap={14}
                  />
                  <YAxis
                    type="number"
                    dataKey="unit_price_yuan"
                    width={56}
                    domain={['auto', 'auto']}
                    tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                    tickFormatter={(v: number) => v.toLocaleString('zh-CN')}
                  />
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as CommunityScatterPoint | undefined;
                      if (!active || !row) return null;
                      return (
                        <RealEstateTooltipCard
                          title={row.community_name}
                          date={row.deal_date}
                          rows={[
                            {
                              label: '成交单价',
                              value: `${formatUnit(row)} 元/㎡`,
                              color: COMMUNITY_COLORS[row.community_name] ?? '#3b73f0',
                            },
                            { label: '成交总额', value: `${row.total_price_wan} 万元` },
                            { label: '建筑面积', value: `${row.area_sqm} ㎡` },
                          ]}
                          note={[row.source, row.layout].filter(Boolean).join(' · ')}
                        />
                      );
                    }}
                  />
                  <Scatter
                    data={points}
                    isAnimationActive={false}
                    shape={(props: unknown) => {
                      const p = props as {
                        cx?: number;
                        cy?: number;
                        payload?: CommunityScatterPoint;
                      };
                      if (p.cx == null || p.cy == null || !p.payload) return <g />;
                      const color = COMMUNITY_COLORS[p.payload.community_name] ?? '#64748b';
                      return (
                        <circle
                          cx={p.cx}
                          cy={p.cy}
                          r={p.payload.community_name === '中海天谷时代' ? 5.5 : 4.2}
                          fill="var(--bg-card)"
                          stroke={color}
                          strokeWidth={2}
                        />
                      );
                    }}
                  />
                </ScatterChart>
              </ResponsiveContainer>
            ) : (
              <div className="re-meta" style={{ padding: '48px 0', textAlign: 'center' }}>
                没有符合筛选条件的成交记录
              </div>
            )}
          </div>

          <div className="re-table-block">
            <div className="re-table-head">
              <h3 id="dealHeading" className="re-compact-title re-jump">
                成交明细
              </h3>
              <span className="re-meta">共 {rows.length} 条</span>
            </div>
            <div className="re-table-scroll">
              <table className="re-table">
                <thead>
                  <tr>
                    <th>成交日期</th>
                    <th>小区</th>
                    <th>面积</th>
                    <th>成交总额</th>
                    <th>单价</th>
                    <th>户型</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length > 0 ? (
                    rows.map((row) => (
                      <tr key={row.id}>
                        <td>{row.deal_date}</td>
                        <td
                          style={
                            row.community_name === '中海天谷时代'
                              ? { color: 'var(--text-accent)', fontWeight: 600 }
                              : undefined
                          }
                        >
                          {row.community_name}
                        </td>
                        <td>{row.area_sqm}㎡</td>
                        <td>
                          <strong>{row.total_price_wan} 万元</strong>
                        </td>
                        <td>
                          <strong>{formatUnit(row)} 元/㎡</strong>
                        </td>
                        <td>{row.layout || '—'}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6}>没有符合筛选条件的成交记录。</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </RealEstateChartCard>
  );
}
