import {
  buildFiscalNodeDrilldown,
} from '@/lib/real-estate/fiscal-drilldown';
import {
  ANNUAL_FISCAL_DATA,
  buildFiscalSankeyData,
  findFiscalRecord,
} from '@/lib/real-estate/national-fiscal-data';

describe('national fiscal sankey drilldown pure functions', () => {
  it('2025 年所有桑基图节点（税种视角 + 央地视角）均可下钻且具备完整 14 年序列', () => {
    const rec2025 = findFiscalRecord(2025);
    for (const mode of ['category', 'tier'] as const) {
      const graph = buildFiscalSankeyData(rec2025, mode);
      for (const node of graph.nodes) {
        const key = node.depth === 1 ? 'pool' : node.name;
        const detail = buildFiscalNodeDrilldown(2025, mode, key);
        expect(detail).not.toBeNull();
        expect(detail!.amount).toBe(node.amount);
        expect(detail!.history).toHaveLength(ANNUAL_FISCAL_DATA.length);
        expect(detail!.history[0].year).toBe(2012);
        expect(detail!.history[detail!.history.length - 1].year).toBe(2025);
      }
    }
    expect(buildFiscalNodeDrilldown(2025, 'category', '不存在的类目')).toBeNull();
  });

  it('聚合类目的当年细项拆解严格代数守恒', () => {
    // 1. 土地与房产相关税（2025 为 5 税，2014 为 4 税且显式标注未单列房产税）
    const prop = buildFiscalNodeDrilldown(2025, 'category', '土地与房产相关税')!;
    expect(prop.breakdownTitle).toBe('房地产相关 5 税明细');
    expect(prop.breakdownItems).toHaveLength(5);
    const propSum = prop.breakdownItems.reduce((s, x) => s + x.amount, 0);
    expect(propSum).toBe(prop.amount);
    expect(prop.historyNote).toMatch(/2012–2015/);

    const prop2014 = buildFiscalNodeDrilldown(2014, 'category', '土地与房产相关税')!;
    expect(prop2014.breakdownTitle).toBe('房地产相关 4 税明细');
    expect(prop2014.breakdownItems).toHaveLength(4);
    expect(prop2014.breakdownNote).toMatch(/未单列房产税/);
    expect(prop2014.breakdownItems.reduce((s, x) => s + x.amount, 0)).toBe(prop2014.amount);

    // 2. 增值税及进口净额（国内增值税 + 进口增消税 - 出口退税 === 净额，含冲减占比说明）
    const vat = buildFiscalNodeDrilldown(2025, 'category', '增值税及进口净额')!;
    expect(vat.breakdownItems).toHaveLength(3);
    const vatSum = vat.breakdownItems.reduce((s, x) => s + x.amount, 0);
    expect(vatSum).toBe(vat.amount);
    expect(vat.breakdownItems.some((x) => x.amount < 0)).toBe(true);
    expect(vat.breakdownNote).toMatch(/绝对值之和/);

    // 3. 其他税收（含未单列小税种残差后严格等于总额）
    const other = buildFiscalNodeDrilldown(2025, 'category', '其他税收')!;
    const otherSum = other.breakdownItems.reduce((s, x) => s + x.amount, 0);
    expect(otherSum).toBe(other.amount);

    // 4. 赤字/举债及结转补口（三本预算收支差额代数和严格等于广义赤字）
    const deficit = buildFiscalNodeDrilldown(2025, 'category', '赤字/举债及结转补口')!;
    expect(deficit.breakdownItems).toHaveLength(3);
    const deficitSum = deficit.breakdownItems.reduce((s, x) => s + x.amount, 0);
    expect(deficitSum).toBe(deficit.amount);

    // 5. 财政总盘（三本预算合计严格等于总流量）
    const pool = buildFiscalNodeDrilldown(2025, 'category', 'pool')!;
    expect(pool.breakdownItems).toHaveLength(3);
    expect(pool.breakdownItems.reduce((s, x) => s + x.amount, 0)).toBe(pool.amount);

    // 6. 央地视角（地方财政本级收入按三本预算拆解严格守恒）
    const localRev = buildFiscalNodeDrilldown(2025, 'tier', '地方财政本级收入')!;
    expect(localRev.breakdownItems).toHaveLength(3);
    expect(localRev.breakdownItems.reduce((s, x) => s + x.amount, 0)).toBe(localRev.amount);
  });

  it('国有土地出让收入历史峰值与回撤准确，且缺少年份如实保持 null 不伪造 0', () => {
    const land = buildFiscalNodeDrilldown(2025, 'category', '国有土地出让收入')!;
    expect(land.peakYear).toBe(2021);
    expect(land.peakAmount).toBe(87051);
    expect(land.deltaFromPeakPct).toBeCloseTo(-52.3, 1);
    expect(land.breakdownItems).toEqual([]);

    // 国有资本经营收入 2012–2014 未单列，应为 null
    const soe = buildFiscalNodeDrilldown(2025, 'category', '国有资本经营收入')!;
    const pre2015 = soe.history.filter((h) => h.year <= 2014);
    expect(pre2015).toHaveLength(3);
    expect(pre2015.every((h) => h.amount === null && h.shareOfFlow === null)).toBe(true);

    // 土地出让相关支出 2019 年未公布绝对数，应为 null
    const landSpend = buildFiscalNodeDrilldown(2025, 'category', '土地出让相关支出')!;
    const y2019 = landSpend.history.find((h) => h.year === 2019);
    expect(y2019?.amount).toBeNull();

    // 2012 年两本预算口径与基金结余备注准确；营业税附营改增历史说明
    const deficit2012 = buildFiscalNodeDrilldown(2012, 'category', '赤字/举债及结转补口')!;
    expect(deficit2012.breakdownTitle).toMatch(/^两本预算/);
    expect(deficit2012.breakdownItems.find((i) => i.name.includes('政府性基金'))?.note).toMatch(
      /当期结余冲减总缺口/
    );
    const biz2014 = buildFiscalNodeDrilldown(2014, 'category', '营业税')!;
    expect(biz2014.historyNote).toMatch(/营改增/);
  });
});
