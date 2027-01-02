import type { SupabaseClient } from '@supabase/supabase-js';

import {
  build16CityRanking,
  buildAll70CityTrendSeries,
  buildCommunityMonthlyTrend,
  buildLandBuckets,
  buildXianVs70Series,
  buildZjjVolumeBuckets,
  countMissingCalendarMonths,
  sliceByTimeSpan,
  toSafeExternalUrl,
} from '@/lib/real-estate/analytics';
import type {
  CommunityDealRow,
  LprMonthlyRow,
  Nbs70CityRow,
  XianLandDealRow,
  XianZjjMonthlyRow,
} from '@/lib/real-estate/types';
import { fetchCommunityDeals } from '@/lib/supabase/real-estate-repository';

describe('real-estate analytics pure functions', () => {
  it('buildXianVs70Series computes simple average and diff correctly', () => {
    const rows: Nbs70CityRow[] = [
      { ym: '2026-11', city: '西安', all_mom: 99.6, all_yoy: 96.3, mid_mom: 99.5, mid_yoy: 96.1, base_year: 2025, published_date: '2026-12-15', source_url: 'https://example.com' },
      { ym: '2026-11', city: '北京', all_mom: 99.8, all_yoy: 98.3, mid_mom: 99.7, mid_yoy: 98.0, base_year: 2025, published_date: '2026-12-15', source_url: 'https://example.com' },
    ];
    const series = buildXianVs70Series(rows, 'all');
    expect(series).toHaveLength(1);
    expect(series[0].xianYoy).toBe(-3.7);
    expect(series[0].avg70Yoy).toBe(-2.7);
    expect(series[0].diff).toBe(-1);
  });

  it('build16CityRanking handles ties and counts up/flat/down', () => {
    const rows: Nbs70CityRow[] = [
      { ym: '2026-11', city: '上海', all_mom: 100.1, all_yoy: 100.5, mid_mom: 100.1, mid_yoy: 100.5, base_year: 2025, published_date: null, source_url: '' },
      { ym: '2026-11', city: '北京', all_mom: 100.0, all_yoy: 100.0, mid_mom: 100.0, mid_yoy: 100.0, base_year: 2025, published_date: null, source_url: '' },
      { ym: '2026-11', city: '西安', all_mom: 99.6, all_yoy: 96.3, mid_mom: 99.5, mid_yoy: 96.1, base_year: 2025, published_date: null, source_url: '' },
      { ym: '2026-11', city: '成都', all_mom: 99.6, all_yoy: 96.3, mid_mom: 99.5, mid_yoy: 96.0, base_year: 2025, published_date: null, source_url: '' },
    ];
    const summary = build16CityRanking(rows, '2026-11', 'all');
    expect(summary.upCount).toBe(1);
    expect(summary.flatCount).toBe(1);
    expect(summary.downCount).toBe(2);
    expect(summary.xianRank).toBe(3);
    expect(summary.items.find((i) => i.city === '成都')?.rank).toBe(3);
  });

  it('buildZjjVolumeBuckets uses only residential area for avgSqm and merges Jan-Feb in cny mode', () => {
    const zjj: XianZjjMonthlyRow[] = [
      { ym: '2026-01', total_area_wan_sqm: 98.6, res_units: 8643, res_area_wan_sqm: 90.09, published_date: '2026-02-04', source_url: '' },
      { ym: '2026-02', total_area_wan_sqm: 54.59, res_units: 4859, res_area_wan_sqm: 50.63, published_date: '2026-03-06', source_url: '' },
    ];
    const lpr: LprMonthlyRow[] = [
      { ym: '2026-01', published_date: '2026-01-20', lpr_1y: 3.0, lpr_5y: 3.5, source_url: '' },
      { ym: '2026-02', published_date: '2026-02-20', lpr_1y: 3.0, lpr_5y: 3.5, source_url: '' },
    ];
    const monthly = buildZjjVolumeBuckets(zjj, lpr, 'monthly', 'all');
    expect(monthly).toHaveLength(2);
    expect(monthly[0].avgSqm).toBeCloseTo(104.23, 2);

    const merged = buildZjjVolumeBuckets(zjj, lpr, 'cny', 'all');
    expect(merged).toHaveLength(1);
    expect(merged[0].label).toBe('2026-01~02');
    expect(merged[0].sumUnits).toBe(13502);

    // 窗口起于 2 月时（如最新月为次年 1 月、选 1 年跨度）仍保留 1-2 月合并桶
    const yms13 = [
      '2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06',
      '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12',
      '2026-01',
    ];
    const zjj13: XianZjjMonthlyRow[] = yms13.map((ym) => ({
      ym,
      total_area_wan_sqm: 80,
      res_units: 6000,
      res_area_wan_sqm: 60,
      published_date: null,
      source_url: '',
    }));
    const cny1y = buildZjjVolumeBuckets(zjj13, [], 'cny', '1y');
    expect(cny1y[0].label).toBe('2025-01~02');
    expect(cny1y[0].sumUnits).toBe(12000);
    expect(countMissingCalendarMonths(['2025-01', '2025-02', '2025-03'])).toBe(0);
    expect(countMissingCalendarMonths(['2021-12', '2025-01'])).toBe(36);
  });

  it('buildLandBuckets excludes null floor_price_yuan from weighted average', () => {
    const deals: XianLandDealRow[] = [
      { deal_date: '2026-05-29', ym: '2026-05', parcel_code: 'GX3-18-4', district: '高新区', location: '', land_use: '住宅', area_mu: 80.94, max_gfa_sqm: 134900, deal_price_wan: 172150, floor_price_yuan: 12761, buyer: '中海', source_url: '' },
      { deal_date: '2026-05-10', ym: '2026-05', parcel_code: 'LH10-2-36', district: '莲湖区', location: '', land_use: '住宅', area_mu: 42.38, max_gfa_sqm: null, deal_price_wan: 29630, floor_price_yuan: null, buyer: '某司', source_url: '' },
    ];
    const res = buildLandBuckets(deals, '', 'quarter');
    expect(res.buckets).toHaveLength(1);
    expect(res.buckets[0].count).toBe(2);
    expect(res.overallFloorPrice).toBe(12761);
  });

  it('filters stored community deals using the full display name', async () => {
    const deals: CommunityDealRow[] = [
      { id: 1, deal_date: '2026-10-25', ym: '2026-10', community_name: '天谷时代', area_sqm: 133, total_price_wan: 233, unit_price_yuan: 17500, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 2, deal_date: '2026-10-20', ym: '2026-10', community_name: '中海天谷时代', area_sqm: 118, total_price_wan: 201, unit_price_yuan: 17100, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
    ];
    const query = {
      select: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockResolvedValue({ data: deals, error: null }),
    };
    const client = { from: jest.fn().mockReturnValue(query) } as unknown as SupabaseClient;
    const displayDeals = await fetchCommunityDeals(client);
    expect(displayDeals.map(row => row.community_name)).toEqual(['中海天谷时代', '中海天谷时代']);
    expect(deals[0].community_name).toBe('天谷时代');
    const exact = buildCommunityMonthlyTrend(displayDeals, 'exact', '中海天谷时代', '');
    expect(exact.rows).toHaveLength(1);
    expect(exact.rows[0].area_sqm).toBe(133);
    expect(exact.series).toEqual([{ ym: '2026-10', 中海天谷时代: 17500 }]);
    expect(exact.statsByYm['2026-10']['中海天谷时代']).toEqual({
      avgUnitPriceYuan: 17500,
      dealCount: 1,
    });
    const allTrend = buildCommunityMonthlyTrend(displayDeals, 'all', '中海天谷时代', '');
    expect(allTrend.statsByYm['2026-10']['中海天谷时代']).toEqual({
      avgUnitPriceYuan: Math.round((17500 * 133 + 17100 * 118) / (133 + 118)),
      dealCount: 2,
    });
    expect(sliceByTimeSpan([{ ym: '2024-01' }, { ym: '2025-01' }, { ym: '2026-01' }], 'all')).toHaveLength(3);
  });

  it('buildAll70CityTrendSeries chains MoM into index=100 with drawdown and supports yoy mode', () => {
    const rows: Nbs70CityRow[] = [
      { ym: '2026-09', city: '北京', all_mom: 100.5, all_yoy: 99.0, mid_mom: 100.4, mid_yoy: 98.8, base_year: 2025, published_date: null, source_url: '' },
      { ym: '2026-10', city: '北京', all_mom: 102.0, all_yoy: 101.0, mid_mom: 101.0, mid_yoy: 100.0, base_year: 2025, published_date: null, source_url: '' },
      { ym: '2026-11', city: '北京', all_mom: 98.0, all_yoy: 98.3, mid_mom: 99.0, mid_yoy: 98.0, base_year: 2025, published_date: null, source_url: '' },
      { ym: '2026-09', city: '海口', all_mom: 99.5, all_yoy: 96.0, mid_mom: 99.5, mid_yoy: 96.0, base_year: 2025, published_date: null, source_url: '' },
      { ym: '2026-10', city: '海口', all_mom: 99.0, all_yoy: 95.5, mid_mom: 99.0, mid_yoy: 95.5, base_year: 2025, published_date: null, source_url: '' },
      { ym: '2026-11', city: '海口', all_mom: 99.0, all_yoy: 95.0, mid_mom: 99.0, mid_yoy: 95.0, base_year: 2025, published_date: null, source_url: '' },
    ];

    const indexRes = buildAll70CityTrendSeries(rows, 'all', 'index', 'all');
    expect(indexRes.cities).toEqual(['北京', '海口']);
    expect(indexRes.series).toHaveLength(3);
    expect(indexRes.series[0]['北京']).toBe(100);
    expect(indexRes.series[1]['北京']).toBe(102);
    expect(indexRes.series[2]['北京']).toBeCloseTo(99.96, 2);
    expect(indexRes.drawdowns['北京'].peakYm).toBe('2026-10');
    expect(indexRes.drawdowns['北京'].drawdownPct).toBeCloseTo(-2, 1);

    const yoyRes = buildAll70CityTrendSeries(rows, 'mid', 'yoy', 'all');
    expect(yoyRes.series[2]['北京']).toBe(-2);
    expect(yoyRes.series[2]['海口']).toBe(-5);
    expect(yoyRes.drawdowns).toEqual({});
  });

  it('buildAll70CityTrendSeries stops chaining across missing months or null MoM and trims leading nulls', () => {
    const rows: Nbs70CityRow[] = [
      // 跨年缺月（缺少 2026-01）+ 2025-11 前导空 mid_mom
      { ym: '2025-11', city: '北京', all_mom: 100.0, all_yoy: 99.0, mid_mom: null, mid_yoy: null, base_year: 2020, published_date: null, source_url: '' },
      { ym: '2025-12', city: '北京', all_mom: 101.0, all_yoy: 99.5, mid_mom: 100.5, mid_yoy: 99.2, base_year: 2020, published_date: null, source_url: '' },
      // 2026-01 缺失
      { ym: '2026-02', city: '北京', all_mom: 99.0, all_yoy: 98.0, mid_mom: 99.0, mid_yoy: 98.0, base_year: 2025, published_date: null, source_url: '' },
      // 连续跨年城市样本（测试跨年连乘无中断）
      { ym: '2025-12', city: '西安', all_mom: 100.0, all_yoy: 97.0, mid_mom: 100.0, mid_yoy: 97.0, base_year: 2020, published_date: null, source_url: '' },
      { ym: '2026-01', city: '西安', all_mom: 102.0, all_yoy: 98.0, mid_mom: 102.0, mid_yoy: 98.0, base_year: 2025, published_date: null, source_url: '' },
      { ym: '2026-02', city: '西安', all_mom: 98.0, all_yoy: 96.5, mid_mom: 98.0, mid_yoy: 96.5, base_year: 2025, published_date: null, source_url: '' },
    ];

    const allRes = buildAll70CityTrendSeries(rows, 'all', 'index', 'all');
    // 连续自然月轴包含 2025-11, 2025-12, 2026-01, 2026-02
    expect(allRes.series.map((r) => r.ym)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    // 北京在 2026-01 缺失后停止连乘，2026-02 保持 null 且不生成失真回撤
    expect(allRes.series[0]['北京']).toBe(100);
    expect(allRes.series[1]['北京']).toBe(101);
    expect(allRes.series[2]['北京']).toBeNull();
    expect(allRes.series[3]['北京']).toBeNull();
    expect(allRes.drawdowns['北京']).toBeUndefined();
    // 西安跨年连续无缺月，准确连乘 100 -> 102 -> 99.96
    expect(allRes.series[0]['西安']).toBeNull();
    expect(allRes.series[1]['西安']).toBe(100);
    expect(allRes.series[2]['西安']).toBe(102);
    expect(allRes.series[3]['西安']).toBeCloseTo(99.96, 2);
    expect(allRes.drawdowns['西安'].peakYm).toBe('2026-01');
    expect(allRes.drawdowns['西安'].drawdownPct).toBeCloseTo(-2, 1);

    // 90-144㎡ 模式自动裁掉前导全空行（2025-11）
    const midRes = buildAll70CityTrendSeries(rows, 'mid', 'index', 'all');
    expect(midRes.series[0].ym).toBe('2025-12');
    expect(midRes.series[2]['北京']).toBeNull();
  });

  it('sliceByTimeSpan and buildAll70CityTrendSeries keep strict 12-calendar-month window when a month is missing', () => {
    const months = [
      '2025-10', '2025-11', '2025-12',
      // 故意缺失 2026-01
      '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
      '2026-07', '2026-08', '2026-09', '2026-10', '2026-11',
    ];
    const rows: Nbs70CityRow[] = months.map((ym) => ({
      ym,
      city: '北京',
      all_mom: 100.0,
      all_yoy: 99.0,
      mid_mom: 100.0,
      mid_yoy: 99.0,
      base_year: 2025,
      published_date: null,
      source_url: '',
    }));

    const res = buildAll70CityTrendSeries(rows, 'all', 'yoy', '1y');
    expect(res.series).toHaveLength(12);
    expect(res.series[0].ym).toBe('2025-12');
    expect(res.series[res.series.length - 1].ym).toBe('2026-11');
    expect(res.series.find((r) => r.ym === '2026-01')?.['北京']).toBeNull();
  });

  it('toSafeExternalUrl allows only http/https protocols', () => {
    expect(toSafeExternalUrl('https://www.stats.gov.cn/a.html')).toBe('https://www.stats.gov.cn/a.html');
    expect(toSafeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(toSafeExternalUrl('data:text/html,<h1>x</h1>')).toBeNull();
  });
});
