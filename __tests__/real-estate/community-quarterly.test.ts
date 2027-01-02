import {
  OTHER_FLOOR_PLAN_LABEL,
  buildCommunityQuarterlyOverview,
  classifyCommunityFloorPlan,
  decomposeCommunityQuarterPair,
  getBaseQuarterKey,
  toQuarterKey,
} from '@/lib/real-estate/community-quarterly';
import { registerDrilldownEscHandler } from '@/lib/real-estate/drilldown-esc-stack';
import {
  formatSharePair,
  hasDisplayRoundingDiff,
} from '@/components/real-estate/community-quarterly-drilldown';
import type { CommunityDealRow } from '@/lib/real-estate/types';

function makeDeal(
  id: number,
  communityName: string,
  dealDate: string,
  areaSqm: number,
  unitPriceYuan: number,
  totalPriceWan = Math.round((areaSqm * unitPriceYuan) / 10000)
): CommunityDealRow {
  return {
    id,
    deal_date: dealDate,
    ym: dealDate.slice(0, 7),
    community_name: communityName,
    area_sqm: areaSqm,
    total_price_wan: totalPriceWan,
    unit_price_yuan: unitPriceYuan,
    unit_price_approx: true,
    layout: '3室2厅',
    source: '西安房小团',
  };
}

/** 中海天谷时代 2025–2026 完整 28 条真实成交样本（与房小团截图核对一致）。 */
const TIANGU_28_DEALS: CommunityDealRow[] = [
  makeDeal(1, '中海天谷时代', '2026-10-25', 133, 17500, 233),
  makeDeal(2, '中海天谷时代', '2026-10-20', 118, 17100, 201),
  makeDeal(3, '中海天谷时代', '2026-10-10', 128, 18800, 242),
  makeDeal(4, '中海天谷时代', '2026-10-08', 133, 17400, 232),
  makeDeal(5, '中海天谷时代', '2026-10-01', 118, 17200, 203),
  makeDeal(6, '中海天谷时代', '2026-09-27', 116, 16600, 194),
  makeDeal(7, '中海天谷时代', '2026-09-25', 116, 17200, 201),
  makeDeal(8, '中海天谷时代', '2026-09-16', 116, 17700, 207),
  makeDeal(9, '中海天谷时代', '2026-09-13', 128, 17700, 228),
  makeDeal(10, '中海天谷时代', '2026-08-23', 135, 17000, 229),
  makeDeal(11, '中海天谷时代', '2026-08-10', 117, 18400, 216),
  makeDeal(12, '中海天谷时代', '2026-07-25', 134, 19400, 260),
  makeDeal(13, '中海天谷时代', '2026-07-20', 117, 17000, 199),
  makeDeal(14, '中海天谷时代', '2026-06-30', 133, 17200, 230),
  makeDeal(15, '中海天谷时代', '2026-06-01', 128, 19100, 245),
  makeDeal(16, '中海天谷时代', '2026-03-03', 128, 18900, 243),
  makeDeal(17, '中海天谷时代', '2026-03-01', 116, 18000, 210),
  makeDeal(18, '中海天谷时代', '2025-12-30', 116, 19200, 225),
  makeDeal(19, '中海天谷时代', '2025-12-28', 128, 18800, 242),
  makeDeal(20, '中海天谷时代', '2025-12-27', 116, 17900, 209),
  makeDeal(21, '中海天谷时代', '2025-11-16', 134, 17900, 241),
  makeDeal(22, '中海天谷时代', '2025-10-12', 117, 19100, 224),
  makeDeal(23, '中海天谷时代', '2025-09-10', 116, 17500, 204),
  makeDeal(24, '中海天谷时代', '2025-09-03', 117, 18800, 220),
  makeDeal(25, '中海天谷时代', '2025-08-26', 117, 20200, 237),
  makeDeal(26, '中海天谷时代', '2025-07-30', 133, 20400, 272),
  makeDeal(27, '中海天谷时代', '2025-06-25', 116, 20700, 242),
  makeDeal(28, '中海天谷时代', '2025-02-08', 116, 24900, 291),
];

describe('community-quarterly', () => {
  test('季度键转换与基期计算准确', () => {
    expect(toQuarterKey('2026-01-04')).toBe('2026-Q1');
    expect(toQuarterKey('2026-06-30')).toBe('2026-Q2');
    expect(toQuarterKey('2026-09-27')).toBe('2026-Q3');
    expect(toQuarterKey('2026-10-25')).toBe('2026-Q4');
    expect(toQuarterKey('invalid')).toBeNull();

    expect(getBaseQuarterKey('2026-Q1', 'qoq')).toBe('2025-Q4');
    expect(getBaseQuarterKey('2026-Q4', 'qoq')).toBe('2026-Q3');
    expect(getBaseQuarterKey('2026-Q2', 'yoy')).toBe('2025-Q2');
    expect(getBaseQuarterKey('2026-Q5', 'qoq')).toBeNull();
  });

  test('标准户型按 ±3㎡ 容差归类，超出容差归入「其他」', () => {
    expect(classifyCommunityFloorPlan('中海天谷时代', 116)).toBe('118㎡');
    expect(classifyCommunityFloorPlan('中海天谷时代', 117)).toBe('118㎡');
    expect(classifyCommunityFloorPlan('中海天谷时代', 118)).toBe('118㎡');
    expect(classifyCommunityFloorPlan('中海天谷时代', 128)).toBe('128㎡');
    expect(classifyCommunityFloorPlan('中海天谷时代', 133)).toBe('132㎡');
    expect(classifyCommunityFloorPlan('中海天谷时代', 135)).toBe('132㎡');
    expect(classifyCommunityFloorPlan('中海天谷时代', 143)).toBe('143㎡');
    expect(classifyCommunityFloorPlan('中海天谷时代', 160)).toBe(OTHER_FLOOR_PLAN_LABEL);
    expect(classifyCommunityFloorPlan('未知小区', 120)).toBe(OTHER_FLOOR_PLAN_LABEL);
  });

  test('云水天境与苏宁云著主力户型归类与季度结构拆解准确闭合', () => {
    // 云水天境：138/139 → 139㎡，142/143/146 → 143㎡，166 → 166㎡，191/192 → 192㎡，罕见大户型归入「其他」
    expect(classifyCommunityFloorPlan('云水天境', 138)).toBe('139㎡');
    expect(classifyCommunityFloorPlan('云水天境', 139)).toBe('139㎡');
    expect(classifyCommunityFloorPlan('云水天境', 142)).toBe('143㎡');
    expect(classifyCommunityFloorPlan('云水天境', 143)).toBe('143㎡');
    expect(classifyCommunityFloorPlan('云水天境', 146)).toBe('143㎡');
    expect(classifyCommunityFloorPlan('云水天境', 166)).toBe('166㎡');
    expect(classifyCommunityFloorPlan('云水天境', 191)).toBe('192㎡');
    expect(classifyCommunityFloorPlan('云水天境', 192)).toBe('192㎡');
    expect(classifyCommunityFloorPlan('云水天境', 175)).toBe(OTHER_FLOOR_PLAN_LABEL);
    expect(classifyCommunityFloorPlan('云水天境', 246)).toBe(OTHER_FLOOR_PLAN_LABEL);

    // 苏宁云著：6 档主力户型相邻间距 ≥ 7㎡，覆盖全部实测面积段
    expect(classifyCommunityFloorPlan('苏宁云著', 100)).toBe('101㎡');
    expect(classifyCommunityFloorPlan('苏宁云著', 102)).toBe('101㎡');
    expect(classifyCommunityFloorPlan('苏宁云著', 107)).toBe('108㎡');
    expect(classifyCommunityFloorPlan('苏宁云著', 110)).toBe('108㎡');
    expect(classifyCommunityFloorPlan('苏宁云著', 119)).toBe('120㎡');
    expect(classifyCommunityFloorPlan('苏宁云著', 121)).toBe('120㎡');
    expect(classifyCommunityFloorPlan('苏宁云著', 128)).toBe('129㎡');
    expect(classifyCommunityFloorPlan('苏宁云著', 131)).toBe('129㎡');
    expect(classifyCommunityFloorPlan('苏宁云著', 144)).toBe('145㎡');
    expect(classifyCommunityFloorPlan('苏宁云著', 145)).toBe('145㎡');
    expect(classifyCommunityFloorPlan('苏宁云著', 164)).toBe('164㎡');

    // 验证云水天境跨季高单价大户型占比提升时能正确拆出结构效应而非全归「其他」
    const yunshuiDeals: CommunityDealRow[] = [
      makeDeal(1, '云水天境', '2026-09-14', 143, 14800),
      makeDeal(2, '云水天境', '2026-09-22', 143, 15200),
      makeDeal(3, '云水天境', '2026-08-23', 166, 16100),
      makeDeal(4, '云水天境', '2026-10-30', 166, 17100),
      makeDeal(5, '云水天境', '2026-11-04', 166, 16700),
      makeDeal(6, '云水天境', '2026-11-20', 143, 15200),
    ];
    const decomp = decomposeCommunityQuarterPair(yunshuiDeals, '云水天境', '2026-Q4', 'qoq');
    expect(decomp).not.toBeNull();
    if (!decomp) return;
    expect(decomp.matchedPlanCount).toBe(2);
    expect(decomp.structureEffectYuan).toBeGreaterThan(0);
    expect(decomp.priceEffectYuan).toBeGreaterThan(0);
    expect(decomp.priceEffectYuan + decomp.structureEffectYuan).toBeCloseTo(
      decomp.totalDeltaYuan,
      6
    );
  });

  test('中海天谷时代 2026 四季度总览严格按单小区汇总并计算同环比', () => {
    const mixedDeals = [
      ...TIANGU_28_DEALS,
      makeDeal(999, '中海学仕里', '2026-10-15', 143, 25000, 358),
    ];
    const overview = buildCommunityQuarterlyOverview(mixedDeals, '中海天谷时代', '2026');

    expect(overview.totalDealCount).toBe(28);
    expect(overview.latestDealDate).toBe('2026-10-25');
    expect(overview.availableYears).toEqual(['2026', '2025']);
    expect(overview.floorPlanLabels).toEqual(['118㎡', '128㎡', '132㎡', '143㎡']);
    expect(overview.rows.map(r => r.quarter)).toEqual([
      '2026-Q1',
      '2026-Q2',
      '2026-Q3',
      '2026-Q4',
    ]);
    expect(overview.rows.map(r => r.dealCount)).toEqual([2, 2, 8, 5]);
    expect(overview.rows.map(r => Math.round(r.avgPriceYuan ?? 0))).toEqual([
      18472, 18132, 17647, 17612,
    ]);
    // 2026 四个季度均有环比与同比
    for (const row of overview.rows) {
      expect(row.qoq).not.toBeNull();
      expect(row.yoy).not.toBeNull();
    }
  });

  test('中海天谷时代 2026-Q2 环比：整体下跌但共同户型上涨，单期无成交正确分流且零误差闭合', () => {
    const res = decomposeCommunityQuarterPair(TIANGU_28_DEALS, '中海天谷时代', '2026-Q2', 'qoq');
    expect(res).not.toBeNull();
    if (!res) return;

    expect(res.baseQuarter).toBe('2026-Q1');
    expect(res.altModeAvailable).toBe(true);
    expect(res.matchedPlanCount).toBe(1);
    expect(Math.round(res.totalDeltaYuan)).toBe(-340);
    expect(Math.round(res.priceEffectYuan)).toBe(105);
    expect(Math.round(res.structureEffectYuan)).toBe(-445);
    // 数学恒等式严格闭合（元/㎡ 与百分比口径均严丝合缝）
    expect(res.priceEffectYuan + res.structureEffectYuan).toBeCloseTo(res.totalDeltaYuan, 6);
    expect((res.priceEffectPct ?? 0) + (res.structureEffectPct ?? 0)).toBeCloseTo(
      res.totalDeltaPct ?? 0,
      6
    );

    const byPlan = new Map(res.items.map(item => [item.planLabel, item]));
    expect(byPlan.get('118㎡')?.status).toBe('cur_missing');
    expect(byPlan.get('118㎡')?.priceEffectYuan).toBeNull();
    expect(byPlan.get('118㎡')?.structureEffectYuan).toBeLessThan(0);

    expect(byPlan.get('128㎡')?.status).toBe('matched');
    expect(Math.round(byPlan.get('128㎡')?.priceEffectYuan ?? 0)).toBe(105);

    expect(byPlan.get('132㎡')?.status).toBe('base_missing');
    expect(byPlan.get('132㎡')?.priceEffectYuan).toBeNull();
    expect(byPlan.get('132㎡')?.structureEffectYuan).toBeGreaterThan(0);

    // 143㎡ 两期无成交，排在最后
    expect(res.items[res.items.length - 1]?.planLabel).toBe('143㎡');
    expect(byPlan.get('143㎡')?.status).toBe('both_missing');
    expect(byPlan.get('143㎡')?.priceEffectYuan).toBeNull();
    expect(byPlan.get('143㎡')?.structureEffectYuan).toBeNull();
  });

  test('中海天谷时代 2026-Q4 环比：三大主力户型全齐，价格效应与结构效应严丝合缝', () => {
    const res = decomposeCommunityQuarterPair(TIANGU_28_DEALS, '中海天谷时代', '2026-Q4', 'qoq');
    expect(res).not.toBeNull();
    if (!res) return;

    expect(res.matchedPlanCount).toBe(3);
    expect(Math.round(res.totalDeltaYuan)).toBe(-35);
    expect(Math.round(res.priceEffectYuan)).toBe(-198);
    expect(Math.round(res.structureEffectYuan)).toBe(164);
    expect(res.priceEffectYuan + res.structureEffectYuan).toBeCloseTo(res.totalDeltaYuan, 6);
    expect((res.priceEffectPct ?? 0) + (res.structureEffectPct ?? 0)).toBeCloseTo(
      res.totalDeltaPct ?? 0,
      6
    );

    const sumItemPrice = res.items.reduce((s, item) => s + (item.priceEffectYuan ?? 0), 0);
    const sumItemStruct = res.items.reduce((s, item) => s + (item.structureEffectYuan ?? 0), 0);
    expect(sumItemPrice).toBeCloseTo(res.priceEffectYuan, 6);
    expect(sumItemStruct).toBeCloseTo(res.structureEffectYuan, 6);
  });

  test('两期无共同成交户型时，matchedPlanCount 为 0 且全部变动归入结构效应', () => {
    // 2025-Q2 只有 118㎡，2026-Q2 只有 128/132㎡：同比完全无共同成交户型
    const res = decomposeCommunityQuarterPair(TIANGU_28_DEALS, '中海天谷时代', '2026-Q2', 'yoy');
    expect(res).not.toBeNull();
    if (!res) return;

    expect(res.matchedPlanCount).toBe(0);
    expect(res.priceEffectYuan).toBe(0);
    expect(res.structureEffectYuan).toBeCloseTo(res.totalDeltaYuan, 6);
    expect(res.items.every(i => i.priceEffectYuan === null)).toBe(true);
  });

  test('断档季度与无基期季度返回 null 而不误算', () => {
    const sparseDeals = [
      makeDeal(1, '中国铁建西派樘樾', '2025-03-16', 171, 21000, 361),
      makeDeal(2, '中国铁建西派樘樾', '2025-07-04', 190, 18900, 359),
    ];
    const overview = buildCommunityQuarterlyOverview(sparseDeals, '中国铁建西派樘樾', '2025');
    expect(overview.rows.map(r => r.dealCount)).toEqual([1, 0, 1, 0]);
    expect(overview.rows[0].qoq).toBeNull();
    expect(overview.rows[1].avgPriceYuan).toBeNull();
    expect(overview.rows[2].qoq).toBeNull();
    expect(
      decomposeCommunityQuarterPair(sparseDeals, '中国铁建西派樘樾', '2025-Q3', 'qoq')
    ).toBeNull();
  });

  test('「全部」模式补全首尾之间的无成交空季，防止跨期等距压缩与误连线', () => {
    const gapDeals = [
      makeDeal(1, '中海天谷时代', '2024-05-10', 118, 20000),
      makeDeal(2, '中海天谷时代', '2024-11-10', 118, 19500),
      makeDeal(3, '中海天谷时代', '2025-05-10', 118, 19000),
      makeDeal(4, '中海天谷时代', '2025-11-10', 118, 18500),
    ];
    const overview = buildCommunityQuarterlyOverview(gapDeals, '中海天谷时代', 'all');
    expect(overview.rows.map(r => r.quarter)).toEqual([
      '2024-Q2',
      '2024-Q3',
      '2024-Q4',
      '2025-Q1',
      '2025-Q2',
      '2025-Q3',
      '2025-Q4',
    ]);
    expect(overview.rows.map(r => r.dealCount)).toEqual([1, 0, 1, 0, 1, 0, 1]);
    expect(overview.rows[4].yoy).not.toBeNull();
    expect(overview.rows[5].yoy).toBeNull();
    expect(overview.rows[6].yoy).not.toBeNull();
  });

  test('展示取整差检测同时覆盖元/㎡整数差与百分比 1 位小数差', () => {
    // 2026-Q2 环比：-340 = +105 + (-445) 且 -1.8% = +0.6% + (-2.4%)，无取整差
    const q2 = decomposeCommunityQuarterPair(TIANGU_28_DEALS, '中海天谷时代', '2026-Q2', 'qoq');
    expect(q2 && hasDisplayRoundingDiff(q2)).toBe(false);

    // 2026-Q4 环比：元值 -35 vs (-198 + 164 = -34)，存在 1 元取整差
    const q4 = decomposeCommunityQuarterPair(TIANGU_28_DEALS, '中海天谷时代', '2026-Q4', 'qoq');
    expect(q4 && hasDisplayRoundingDiff(q4)).toBe(true);

    // 2025-Q4 环比：元值恰好闭合，但百分比 -3.6% vs (-4.0% + 0.3% = -3.7%) 存在 0.1% 取整差
    const y25q4 = decomposeCommunityQuarterPair(TIANGU_28_DEALS, '中海天谷时代', '2025-Q4', 'qoq');
    expect(y25q4 && hasDisplayRoundingDiff(y25q4)).toBe(true);
  });

  test('忽略异常面积或单价为非正数的脏记录，成交套数只统计有效记录', () => {
    const dirtyDeals = [
      makeDeal(1, '中海天谷时代', '2026-03-01', 116, 18000, 210),
      makeDeal(2, '中海天谷时代', '2026-03-02', 0, 18500, 0),
      makeDeal(3, '中海天谷时代', '2026-03-03', 128, 0, 0),
    ];
    const overview = buildCommunityQuarterlyOverview(dirtyDeals, '中海天谷时代', 'all');
    expect(overview.rows).toHaveLength(1);
    expect(overview.rows[0].dealCount).toBe(1);
    expect(Math.round(overview.rows[0].avgPriceYuan ?? 0)).toBe(18000);
  });

  test('占比变化以 1 位小数和百分点展示，两端与括号差值严格自洽', () => {
    // 复现 2026 Q3 同比 132㎡（27.6% → 27.3%）和 Q1 环比 118㎡（57.4% → 47.5%）
    expect(formatSharePair(0.276, 0.273)).toBe('27.6% → 27.3%（−0.3 百分点）');
    expect(formatSharePair(0.574, 0.475)).toBe('57.4% → 47.5%（−9.9 百分点）');
    expect(formatSharePair(0.5, 0.5)).toBe('50.0% → 50.0%（0.0 百分点）');
  });

  test('共享 Esc 栈：同页多个下钻同时打开时，按一次 Esc 仅关闭当前活跃下钻', () => {
    const firstPanel = document.createElement('div');
    const secondPanel = document.createElement('div');
    const firstBtn = document.createElement('button');
    const secondBtn = document.createElement('button');
    firstPanel.appendChild(firstBtn);
    secondPanel.appendChild(secondBtn);
    document.body.append(firstPanel, secondPanel);

    const onFirstEsc = jest.fn();
    const onSecondEsc = jest.fn();
    const unregFirst = registerDrilldownEscHandler(() => firstPanel, onFirstEsc);
    const unregSecond = registerDrilldownEscHandler(() => secondPanel, onSecondEsc);

    try {
      secondBtn.focus();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
      expect(onSecondEsc).toHaveBeenCalledTimes(1);
      expect(onFirstEsc).toHaveBeenCalledTimes(0);

      // 按住 Esc 不放触发的 repeat 事件不应误关下层仍打开的面板
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', repeat: true, cancelable: true })
      );
      expect(onFirstEsc).toHaveBeenCalledTimes(0);
      expect(onSecondEsc).toHaveBeenCalledTimes(1);

      // 松手后聚焦第一个下钻再独立按 Esc，仅关闭第一个
      firstBtn.focus();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
      expect(onFirstEsc).toHaveBeenCalledTimes(1);
      expect(onSecondEsc).toHaveBeenCalledTimes(1);
    } finally {
      unregFirst();
      unregSecond();
      firstPanel.remove();
      secondPanel.remove();
    }
  });
});
