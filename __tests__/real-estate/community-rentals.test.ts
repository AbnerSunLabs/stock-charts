import type { SupabaseClient } from '@supabase/supabase-js';

import {
  buildCommunityRentalSummary,
  formatReferenceSaleKind,
  resolveReferenceSalePrice,
} from '@/lib/real-estate/community-rentals';
import type { CommunityDealRow, CommunityRentalRow } from '@/lib/real-estate/types';
import { fetchCommunityRentals } from '@/lib/supabase/real-estate-repository';

const DEC_RENTALS: CommunityRentalRow[] = [
  {
    id: 1,
    deal_date: '2026-12-31',
    ym: '2026-12',
    community_name: '中海天谷时代',
    listing_id: '101141114132',
    area_sqm: 133,
    list_rent_yuan: 4200,
    deal_rent_yuan: 3600,
    layout: '3室2厅1厨2卫',
    floor_info: '中/26',
    orientation: '南/北',
    source: '链家/贝壳租赁',
  },
  {
    id: 2,
    deal_date: '2026-12-31',
    ym: '2026-12',
    community_name: '中海天谷时代',
    listing_id: '101141125484',
    area_sqm: 133.84,
    list_rent_yuan: 3800,
    deal_rent_yuan: 3800,
    layout: '3室2厅1厨2卫',
    floor_info: '中/22',
    orientation: '南/北',
    source: '链家/贝壳租赁',
  },
  {
    id: 3,
    deal_date: '2026-12-31',
    ym: '2026-12',
    community_name: '中海天谷时代',
    listing_id: '101138705312',
    area_sqm: 118,
    list_rent_yuan: 3200,
    deal_rent_yuan: 2800,
    layout: '2室2厅1厨2卫',
    floor_info: '低/26',
    orientation: '南',
    source: '链家/贝壳租赁',
  },
  {
    id: 4,
    deal_date: '2026-12-31',
    ym: '2026-12',
    community_name: '中海天谷时代',
    listing_id: '101140453258',
    area_sqm: 128,
    list_rent_yuan: 2950,
    deal_rent_yuan: 2700,
    layout: '3室2厅1厨1卫',
    floor_info: '高/17',
    orientation: '南',
    source: '链家/贝壳租赁',
  },
];

const DEC_DEALS: CommunityDealRow[] = [
  {
    id: 101,
    deal_date: '2026-12-31',
    ym: '2026-12',
    community_name: '中海天谷时代',
    area_sqm: 118,
    total_price_wan: 223.8,
    unit_price_yuan: 18956,
    unit_price_approx: false,
    layout: '',
    source: '软西成交档案',
  },
  {
    id: 102,
    deal_date: '2026-12-31',
    ym: '2026-12',
    community_name: '中海天谷时代',
    area_sqm: 118,
    total_price_wan: 211.5,
    unit_price_yuan: 18013,
    unit_price_approx: false,
    layout: '',
    source: '软西成交档案',
  },
  {
    id: 103,
    deal_date: '2026-10-25',
    ym: '2026-10',
    community_name: '中海天谷时代',
    area_sqm: 133,
    total_price_wan: 233,
    unit_price_yuan: 17500,
    unit_price_approx: true,
    layout: '3室2厅',
    source: '西安房小团',
  },
];

describe('community-rentals analytics', () => {
  it('computes area-weighted monthly rent, gross yield and price-to-rent years for 2026-12', () => {
    const summary = buildCommunityRentalSummary(DEC_RENTALS, DEC_DEALS, '中海天谷时代', '');

    expect(summary.rentalCount).toBe(4);
    expect(summary.avgMonthlyRentYuan).toBe(3225);
    expect(summary.weightedUnitRentYuan).toBe(25.15);
    expect(summary.refSalePrice).toEqual({
      avgUnitPriceYuan: 18485,
      dealCount: 2,
      periodLabel: '2026-12',
      kind: 'same_month',
    });
    expect(summary.grossYieldPct).toBe(1.63);
    expect(summary.priceToRentYears).toBe(61.2);
    expect(summary.avgDiscountPct).toBe(8.8);
    expect(summary.rows[0].unitRentYuanPerSqm).toBe(27.07);
    expect(summary.rows[1].discountPct).toBe(0);
  });

  it('falls back from same month to same quarter and then latest month', () => {
    const octOnlyDeals = DEC_DEALS.filter(d => d.ym === '2026-10');
    const sameQuarter = resolveReferenceSalePrice(octOnlyDeals, '中海天谷时代', '2026-11');
    expect(sameQuarter).toEqual({
      avgUnitPriceYuan: 17500,
      dealCount: 1,
      periodLabel: '2026-Q4',
      kind: 'same_quarter',
    });
    expect(formatReferenceSaleKind(sameQuarter!.kind)).toBe('同季成交');

    const latestMonth = resolveReferenceSalePrice(octOnlyDeals, '中海天谷时代', '2027-01');
    expect(latestMonth).toEqual({
      avgUnitPriceYuan: 17500,
      dealCount: 1,
      periodLabel: '2026-10',
      kind: 'latest_month',
    });
    expect(formatReferenceSaleKind(latestMonth!.kind)).toBe('最近成交月');
  });

  it('handles communities without matching sales deals or missing list rent', () => {
    const noListRent: CommunityRentalRow[] = [
      {
        ...DEC_RENTALS[0],
        community_name: '苏宁云著',
        list_rent_yuan: null,
      },
    ];
    const summary = buildCommunityRentalSummary(noListRent, DEC_DEALS, '苏宁云著', '');
    expect(summary.rentalCount).toBe(1);
    expect(summary.refSalePrice).toBeNull();
    expect(summary.grossYieldPct).toBeNull();
    expect(summary.priceToRentYears).toBeNull();
    expect(summary.avgDiscountPct).toBeNull();
    expect(summary.rows[0].discountYuan).toBeNull();
  });

  it('builds chronological monthly trend and aligns headline yield to latest filtered month', () => {
    const multiMonthRentals: CommunityRentalRow[] = [
      ...DEC_RENTALS,
      {
        ...DEC_RENTALS[0],
        id: 5,
        deal_date: '2026-10-15',
        ym: '2026-10',
        deal_rent_yuan: 3400,
      },
    ];
    const summary = buildCommunityRentalSummary(multiMonthRentals, DEC_DEALS, '中海天谷时代', '');
    expect(summary.monthlyTrend.map(p => p.ym)).toEqual(['2026-10', '2026-12']);
    expect(summary.headlineYm).toBe('2026-12');
    expect(summary.grossYieldPct).toBe(1.63);
  });

  it('normalizes community name and numeric types in fetchCommunityRentals', async () => {
    const query = {
      select: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockResolvedValue({
        data: [
          {
            ...DEC_RENTALS[1],
            community_name: '中海·天谷时代',
            area_sqm: '133.84',
            list_rent_yuan: '3800',
            deal_rent_yuan: '3800',
          },
        ],
        error: null,
      }),
    };
    const client = { from: jest.fn().mockReturnValue(query) } as unknown as SupabaseClient;
    const rows = await fetchCommunityRentals(client);
    expect(rows).toHaveLength(1);
    expect(rows[0].community_name).toBe('中海天谷时代');
    expect(rows[0].area_sqm).toBe(133.84);
    expect(rows[0].deal_rent_yuan).toBe(3800);
  });
});
