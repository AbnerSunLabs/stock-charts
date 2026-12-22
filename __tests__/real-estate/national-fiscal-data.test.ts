import {
  ANNUAL_FISCAL_DATA,
  buildFiscalSankeyData,
  findFiscalRecord,
  getFiscalYearSummary,
} from '@/lib/real-estate/national-fiscal-data';

describe('national-fiscal-data (2012-2025 国家财政收支数据与桑基图守恒)', () => {
  it('覆盖 2012–2025 连续 14 个年度，且所有财政部原文链接合法', () => {
    const years = ANNUAL_FISCAL_DATA.map((r) => r.year);
    expect(years).toEqual([
      2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025,
    ]);
    for (const record of ANNUAL_FISCAL_DATA) {
      expect(record.sourceUrl).toMatch(/^https:\/\/gks\.mof\.gov\.cn\/tongjishuju\/\d{6}\/t\d+_\d+\.htm$/);
    }
  });

  it('各年度收支的央地加总、税费加总与明细边界均严格成立', () => {
    for (const record of ANNUAL_FISCAL_DATA) {
      const { revenue: rev, expenditure: exp } = record;
      expect(rev.general.central + rev.general.local).toBe(rev.general.total);
      expect(rev.general.taxTotal + rev.general.nonTaxTotal).toBe(rev.general.total);
      expect(rev.fund.central + rev.fund.local).toBe(rev.fund.total);
      expect(rev.fund.landRevenue).toBeGreaterThan(0);
      expect(rev.fund.landRevenue).toBeLessThanOrEqual(rev.fund.local);

      expect(exp.general.central + exp.general.local).toBe(exp.general.total);
      expect(exp.fund.central + exp.fund.local).toBe(exp.fund.total);
      const namedSpend = exp.general.items.reduce((acc, item) => acc + item.amount, 0);
      expect(namedSpend).toBeGreaterThan(0);
      expect(namedSpend).toBeLessThan(exp.general.total);

      if (exp.fund.landSpend != null) {
        expect(exp.fund.landSpend).toBeGreaterThan(0);
        expect(exp.fund.landSpend).toBeLessThanOrEqual(exp.fund.local);
      }
      if (rev.soe && exp.soe) {
        expect(rev.soe.central + rev.soe.local).toBe(rev.soe.total);
        expect(exp.soe.central + exp.soe.local).toBe(exp.soe.total);
      }
    }
  });

  it.each(['category', 'tier'] as const)(
    '在 %s 视角下，所有 14 个年度的桑基图三列流量严格守恒',
    (mode) => {
      for (const record of ANNUAL_FISCAL_DATA) {
        const summary = getFiscalYearSummary(record);
        const graph = buildFiscalSankeyData(record, mode);

        const outSum = new Map<number, number>();
        const inSum = new Map<number, number>();
        for (const link of graph.links) {
          expect(link.value).toBeGreaterThan(0);
          expect(Number.isFinite(link.value)).toBe(true);
          outSum.set(link.source, (outSum.get(link.source) ?? 0) + link.value);
          inSum.set(link.target, (inSum.get(link.target) ?? 0) + link.value);
        }

        let totalDepth0Out = 0;
        let totalDepth1 = 0;
        let totalDepth2In = 0;

        graph.nodes.forEach((node, idx) => {
          if (node.depth === 0) {
            expect(outSum.get(idx)).toBe(node.amount);
            totalDepth0Out += node.amount;
          } else if (node.depth === 1) {
            expect(inSum.get(idx)).toBe(node.amount);
            expect(outSum.get(idx)).toBe(node.amount);
            totalDepth1 += node.amount;
          } else if (node.depth === 2) {
            expect(inSum.get(idx)).toBe(node.amount);
            totalDepth2In += node.amount;
          }
        });

        expect(totalDepth0Out).toBe(summary.sankeyTotalFlow);
        expect(totalDepth1).toBe(summary.sankeyTotalFlow);
        expect(totalDepth2In).toBe(summary.sankeyTotalFlow);
      }
    }
  );

  it('多税种聚合节点不借用单一子项同比，避免涨跌方向误导', () => {
    const aggregatedNames = new Set(['增值税及进口净额', '土地与房产相关税', '其他税收']);
    for (const record of ANNUAL_FISCAL_DATA) {
      const graph = buildFiscalSankeyData(record, 'category');
      for (const node of graph.nodes) {
        if (aggregatedNames.has(node.name)) {
          expect(node.yoy).toBeNull();
        }
      }
      for (const link of graph.links) {
        if (aggregatedNames.has(link.sourceName)) {
          expect(link.yoy).toBeNull();
        }
      }
    }
  });

  it('findFiscalRecord 命中返回对应年度，未命中回退最新年度 2025', () => {
    expect(findFiscalRecord(2012).year).toBe(2012);
    expect(findFiscalRecord(2025).year).toBe(2025);
    expect(findFiscalRecord(1999).year).toBe(2025);
  });
});
