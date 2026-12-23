/**
 * 全国财政收支桑基图构图逻辑（纯函数层，无 UI 依赖）。
 * 采用「资金来源（收入 + 广义赤字举债补口）→ 全国财政总盘（单一连续资金池）→ 资金去向（全部财政支出）」
 * 三列严格守恒结构，保证中列资金池连续不断开，且总流量严格等于全国财政总支出。
 */

import {
  ANNUAL_FISCAL_DATA,
  FISCAL_DATA_SOURCE,
  type AnnualFiscalRecord,
  type FiscalSpendGroup,
  type FiscalTaxGroup,
} from './national-fiscal-dataset';

export { ANNUAL_FISCAL_DATA, FISCAL_DATA_SOURCE };
export type { AnnualFiscalRecord, FiscalExpenditureItem, FiscalTaxItem } from './national-fiscal-dataset';

export type FiscalSankeyMode = 'category' | 'tier';

export interface FiscalYearSummary {
  year: number;
  budgetCount: 2 | 3;
  totalRevenue: number;
  totalExpenditure: number;
  /** 广义收支差额 = 总收入 - 总支出（负值表示支出大于收入） */
  netBalance: number;
  /** 桑基图总流量规模 = max(总收入, 总支出) */
  sankeyTotalFlow: number;
  centralRevenue: number;
  localRevenue: number;
  centralRevenueSharePct: number;
  localRevenueSharePct: number;
  centralExpenditure: number;
  localExpenditure: number;
  centralExpenditureSharePct: number;
  localExpenditureSharePct: number;
  landRevenue: number;
  landRevenueYoy: number;
  landRevenueShareOfTotalPct: number;
}

export interface FiscalSankeyNode {
  name: string;
  color: string;
  depth: 0 | 1 | 2;
  amount: number;
  shareOfFlow: number;
  budgetLabel: string;
  yoy: number | null;
  yoyLabel?: string;
  note?: string;
}

export interface FiscalSankeyLink {
  source: number;
  target: number;
  value: number;
  color: string;
  sourceName: string;
  targetName: string;
  shareOfFlow: number;
  budgetLabel: string;
  yoy: number | null;
  yoyLabel?: string;
  note?: string;
}

export interface FiscalSankeyGraph {
  nodes: FiscalSankeyNode[];
  links: FiscalSankeyLink[];
}

const COLOR_POOL = '#3b5bdb';
const COLOR_LAND = '#d96b27';
const COLOR_FUND_OTHER = '#e69b45';
const COLOR_FUND_CENTRAL = '#b45309';
const COLOR_SOE = '#0d9488';
const COLOR_DEFICIT = '#dc2626';
const COLOR_SURPLUS = '#64748b';
const COLOR_CENTRAL = '#6366f1';
const COLOR_LOCAL = '#3b73f0';
const COLOR_NONTAX = '#5b8def';

const TAX_GROUP_COLOR: Record<FiscalTaxGroup, string> = {
  vat: '#2563eb',
  biz: '#3b82f6',
  cit: '#4f46e5',
  cons: '#0f8c6c',
  pit: '#0891b2',
  property: '#d96b27',
  other: '#64748b',
};

const SPEND_GROUP_COLOR: Record<FiscalSpendGroup, string> = {
  livelihood: '#4c82f2',
  infra: '#0f8c6c',
  tech: '#6366f1',
  debt: '#c2410c',
  other: '#64748b',
};

interface FlowBranch {
  name: string;
  amount: number;
  color: string;
  budgetLabel: string;
  yoy: number | null;
  yoyLabel?: string;
  note?: string;
}

function pctOf(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return (part / whole) * 100;
}

/** 按年份查找全国财政收支记录；未命中时返回最新年度。 */
export function findFiscalRecord(year: number): AnnualFiscalRecord {
  return ANNUAL_FISCAL_DATA.find((r) => r.year === year) ?? ANNUAL_FISCAL_DATA[ANNUAL_FISCAL_DATA.length - 1];
}

/** 计算指定年度的财政收支核心汇总指标。 */
export function getFiscalYearSummary(record: AnnualFiscalRecord): FiscalYearSummary {
  const { revenue: rev, expenditure: exp } = record;
  const totalRevenue = rev.general.total + rev.fund.total + (rev.soe?.total ?? 0);
  const totalExpenditure = exp.general.total + exp.fund.total + (exp.soe?.total ?? 0);
  const centralRevenue = rev.general.central + rev.fund.central + (rev.soe?.central ?? 0);
  const localRevenue = rev.general.local + rev.fund.local + (rev.soe?.local ?? 0);
  const centralExpenditure = exp.general.central + exp.fund.central + (exp.soe?.central ?? 0);
  const localExpenditure = exp.general.local + exp.fund.local + (exp.soe?.local ?? 0);

  return {
    year: record.year,
    budgetCount: rev.soe && exp.soe ? 3 : 2,
    totalRevenue,
    totalExpenditure,
    netBalance: totalRevenue - totalExpenditure,
    sankeyTotalFlow: Math.max(totalRevenue, totalExpenditure),
    centralRevenue,
    localRevenue,
    centralRevenueSharePct: pctOf(centralRevenue, totalRevenue),
    localRevenueSharePct: pctOf(localRevenue, totalRevenue),
    centralExpenditure,
    localExpenditure,
    centralExpenditureSharePct: pctOf(centralExpenditure, totalExpenditure),
    localExpenditureSharePct: pctOf(localExpenditure, totalExpenditure),
    landRevenue: rev.fund.landRevenue,
    landRevenueYoy: rev.fund.landRevenueYoy,
    landRevenueShareOfTotalPct: pctOf(rev.fund.landRevenue, totalRevenue),
  };
}

function buildCategorySources(record: AnnualFiscalRecord, summary: FiscalYearSummary): FlowBranch[] {
  const g = record.revenue.general;
  const f = record.revenue.fund;
  const byGroup = new Map<FiscalTaxGroup, number>();
  for (const item of g.taxItems) {
    byGroup.set(item.group, (byGroup.get(item.group) ?? 0) + item.amount);
  }
  const vatNet = byGroup.get('vat') ?? 0;
  const biz = byGroup.get('biz') ?? 0;
  const cit = byGroup.get('cit') ?? 0;
  const cons = byGroup.get('cons') ?? 0;
  const pit = byGroup.get('pit') ?? 0;
  const property = byGroup.get('property') ?? 0;
  const otherTax = g.taxTotal - (vatNet + biz + cit + cons + pit + property);

  const findItem = (name: string) => g.taxItems.find((i) => i.name === name);
  const vatItem = findItem('国内增值税');
  const vatRaw = vatItem?.amount ?? 0;
  const vatYoyText =
    vatItem?.yoy != null
      ? `（同比 ${vatItem.yoy > 0 ? '+' : ''}${vatItem.yoy.toFixed(1)}%）`
      : '';
  const impRaw = findItem('进口货物增值税、消费税')?.amount ?? 0;
  const rebateRaw = Math.abs(findItem('出口退税（冲减收入）')?.amount ?? 0);
  const propNames = g.taxItems.filter((i) => i.group === 'property').map((i) => i.name).join('、');

  const revenueItems: FlowBranch[] = [
    {
      name: '增值税及进口净额',
      amount: vatNet,
      color: TAX_GROUP_COLOR.vat,
      budgetLabel: '一般公共预算 · 税收',
      yoy: null,
      note: `国内增值税 ${vatRaw} 亿${vatYoyText} + 进口增消税 ${impRaw} 亿 − 出口退税 ${rebateRaw} 亿`,
    },
    {
      name: '国有土地出让收入',
      amount: f.landRevenue,
      color: COLOR_LAND,
      budgetLabel: '政府性基金预算',
      yoy: f.landRevenueYoy,
      note: '全国地方政府国有土地使用权出让收入合计',
    },
    {
      name: '企业所得税',
      amount: cit,
      color: TAX_GROUP_COLOR.cit,
      budgetLabel: '一般公共预算 · 税收',
      yoy: findItem('企业所得税')?.yoy ?? null,
    },
    {
      name: '非税收入',
      amount: g.nonTaxTotal,
      color: COLOR_NONTAX,
      budgetLabel: '一般公共预算 · 非税',
      yoy: g.nonTaxYoy,
    },
    {
      name: '土地与房产相关税',
      amount: property,
      color: TAX_GROUP_COLOR.property,
      budgetLabel: '一般公共预算 · 税收',
      yoy: null,
      note: `含 ${propNames}`,
    },
    {
      name: '国内消费税',
      amount: cons,
      color: TAX_GROUP_COLOR.cons,
      budgetLabel: '一般公共预算 · 税收',
      yoy: findItem('国内消费税')?.yoy ?? null,
    },
    {
      name: '个人所得税',
      amount: pit,
      color: TAX_GROUP_COLOR.pit,
      budgetLabel: '一般公共预算 · 税收',
      yoy: findItem('个人所得税')?.yoy ?? null,
    },
    ...(biz > 0
      ? [{
          name: '营业税',
          amount: biz,
          color: TAX_GROUP_COLOR.biz,
          budgetLabel: '一般公共预算 · 税收',
          yoy: findItem('营业税')?.yoy ?? null,
        }]
      : []),
    ...(otherTax > 0
      ? [{
          name: '其他税收',
          amount: otherTax,
          color: TAX_GROUP_COLOR.other,
          budgetLabel: '一般公共预算 · 税收',
          yoy: null,
          note: '含城建税、印花税、关税、资源税、车购税等',
        }]
      : []),
    ...(f.local - f.landRevenue > 0
      ? [{
          name: '地方其他基金收入',
          amount: f.local - f.landRevenue,
          color: COLOR_FUND_OTHER,
          budgetLabel: '政府性基金预算',
          yoy: null,
        }]
      : []),
    {
      name: '中央政府性基金收入',
      amount: f.central,
      color: COLOR_FUND_CENTRAL,
      budgetLabel: '政府性基金预算',
      yoy: f.centralYoy,
    },
    ...(record.revenue.soe
      ? [{
          name: '国有资本经营收入',
          amount: record.revenue.soe.total,
          color: COLOR_SOE,
          budgetLabel: '国有资本经营预算',
          yoy: record.revenue.soe.yoy,
          note: `中央 ${record.revenue.soe.central} 亿 · 地方 ${record.revenue.soe.local} 亿`,
        }]
      : []),
  ].sort((a, b) => b.amount - a.amount);

  const gap = summary.totalExpenditure - summary.totalRevenue;
  if (gap > 0) {
    revenueItems.push({
      name: '赤字/举债及结转补口',
      amount: gap,
      color: COLOR_DEFICIT,
      budgetLabel: '财政赤字与融资',
      yoy: null,
      note: '广义财政支出大于收入差额（国债、地方一般债/专项债、超长期特别国债及结转资金弥补）',
    });
  }
  return revenueItems;
}

function buildCategoryTargets(record: AnnualFiscalRecord, summary: FiscalYearSummary): FlowBranch[] {
  const g = record.expenditure.general;
  const f = record.expenditure.fund;
  const namedSum = g.items.reduce((acc, item) => acc + item.amount, 0);
  const generalOther = g.total - namedSum;

  const spendItems: FlowBranch[] = [
    ...g.items.map((item) => ({
      name: item.name,
      amount: item.amount,
      color: SPEND_GROUP_COLOR[item.group],
      budgetLabel: '一般公共预算',
      yoy: item.yoy,
    })),
    ...(f.landSpend != null
      ? [
          {
            name: '土地出让相关支出',
            amount: f.landSpend,
            color: COLOR_LAND,
            budgetLabel: '政府性基金预算',
            yoy: f.landSpendYoy,
            note: '国有土地使用权出让收入安排的支出',
          },
          ...(f.local - f.landSpend > 0
            ? [{
                name: '地方其他政府性基金',
                amount: f.local - f.landSpend,
                color: COLOR_FUND_OTHER,
                budgetLabel: '政府性基金预算',
                yoy: null,
                note: '含专项债券对应项目支出及其他地方基金',
              }]
            : []),
        ]
      : [{
          name: '地方政府性基金支出',
          amount: f.local,
          color: COLOR_LAND,
          budgetLabel: '政府性基金预算',
          yoy: f.localYoy,
          note: `当年快报未单列土地出让支出绝对数（同比 ${f.landSpendYoy > 0 ? '+' : ''}${f.landSpendYoy.toFixed(1)}%）`,
        }]),
    {
      name: '中央政府性基金本级',
      amount: f.central,
      color: COLOR_FUND_CENTRAL,
      budgetLabel: '政府性基金预算',
      yoy: f.centralYoy,
      yoyLabel: f.centralYoyLabel,
    },
    ...(record.expenditure.soe
      ? [{
          name: '国有资本经营支出',
          amount: record.expenditure.soe.total,
          color: COLOR_SOE,
          budgetLabel: '国有资本经营预算',
          yoy: record.expenditure.soe.yoy,
          note: `中央本级 ${record.expenditure.soe.central} 亿 · 地方 ${record.expenditure.soe.local} 亿`,
        }]
      : []),
  ].sort((a, b) => b.amount - a.amount);

  if (generalOther > 0) {
    spendItems.push({
      name: '其他一般公共预算',
      amount: generalOther,
      color: SPEND_GROUP_COLOR.other,
      budgetLabel: '一般公共预算',
      yoy: null,
      note: '含国防、公共安全、一般公共服务等快报未单列科目',
    });
  }

  const surplus = summary.totalRevenue - summary.totalExpenditure;
  if (surplus > 0) {
    spendItems.push({
      name: '广义财政结余',
      amount: surplus,
      color: COLOR_SURPLUS,
      budgetLabel: '结转结余',
      yoy: null,
    });
  }
  return spendItems;
}

function buildTierBranches(
  summary: FiscalYearSummary
): { sources: FlowBranch[]; targets: FlowBranch[] } {
  const gap = summary.totalExpenditure - summary.totalRevenue;
  const surplus = summary.totalRevenue - summary.totalExpenditure;

  const sources: FlowBranch[] = [
    {
      name: '地方财政本级收入',
      amount: summary.localRevenue,
      color: COLOR_LOCAL,
      budgetLabel: '地方本级收入',
      yoy: null,
      note: `占总收入 ${summary.localRevenueSharePct.toFixed(1)}%（含国有土地出让收入）`,
    },
    {
      name: '中央财政本级收入',
      amount: summary.centralRevenue,
      color: COLOR_CENTRAL,
      budgetLabel: '中央本级收入',
      yoy: null,
      note: `占总收入 ${summary.centralRevenueSharePct.toFixed(1)}%（后续大规模转移支付给地方）`,
    },
    ...(gap > 0
      ? [{
          name: '赤字/举债及结转补口',
          amount: gap,
          color: COLOR_DEFICIT,
          budgetLabel: '财政赤字与融资',
          yoy: null,
          note: '国债、地方一般债/专项债、超长期特别国债及结转资金',
        }]
      : []),
  ];

  const targets: FlowBranch[] = [
    {
      name: '地方财政支出合计',
      amount: summary.localExpenditure,
      color: COLOR_LOCAL,
      budgetLabel: '地方财政支出',
      yoy: null,
      note: `占总支出 ${summary.localExpenditureSharePct.toFixed(1)}%（含中央转移支付安排支出）`,
    },
    {
      name: '中央本级支出合计',
      amount: summary.centralExpenditure,
      color: COLOR_CENTRAL,
      budgetLabel: '中央本级支出',
      yoy: null,
      note: `占总支出 ${summary.centralExpenditureSharePct.toFixed(1)}%（不含对地方转移支付）`,
    },
    ...(surplus > 0
      ? [{
          name: '广义财政结余',
          amount: surplus,
          color: COLOR_SURPLUS,
          budgetLabel: '结转结余',
          yoy: null,
        }]
      : []),
  ];

  return { sources, targets };
}

/** 构造 Recharts `<Sankey>` 所需的严格守恒单中柱图数据（左：来源 → 中：全国财政总盘 → 右：去向）。 */
export function buildFiscalSankeyData(
  record: AnnualFiscalRecord,
  mode: FiscalSankeyMode
): FiscalSankeyGraph {
  const summary = getFiscalYearSummary(record);
  const totalFlow = summary.sankeyTotalFlow;
  const { sources, targets } =
    mode === 'tier'
      ? buildTierBranches(summary)
      : { sources: buildCategorySources(record, summary), targets: buildCategoryTargets(record, summary) };

  const dominant =
    summary.totalRevenue > summary.totalExpenditure ? record.revenue : record.expenditure;
  const poolNote = dominant.soe
    ? `一般公共预算 ${dominant.general.total} 亿 · 政府性基金 ${dominant.fund.total} 亿 · 国资经营 ${dominant.soe.total} 亿`
    : `一般公共预算 ${dominant.general.total} 亿 · 政府性基金 ${dominant.fund.total} 亿`;

  const nodes: FiscalSankeyNode[] = [
    {
      name: `${record.year} 年财政总盘`,
      color: COLOR_POOL,
      depth: 1,
      amount: totalFlow,
      shareOfFlow: 100,
      budgetLabel: `${summary.budgetCount} 本预算合计`,
      yoy: null,
      note: poolNote,
    },
  ];
  const links: FiscalSankeyLink[] = [];

  for (const s of sources) {
    const idx = nodes.length;
    const share = pctOf(s.amount, totalFlow);
    nodes.push({
      name: s.name,
      color: s.color,
      depth: 0,
      amount: s.amount,
      shareOfFlow: share,
      budgetLabel: s.budgetLabel,
      yoy: s.yoy,
      yoyLabel: s.yoyLabel,
      note: s.note,
    });
    links.push({
      source: idx,
      target: 0,
      value: s.amount,
      color: s.color,
      sourceName: s.name,
      targetName: nodes[0].name,
      shareOfFlow: share,
      budgetLabel: s.budgetLabel,
      yoy: s.yoy,
      yoyLabel: s.yoyLabel,
      note: s.note,
    });
  }

  for (const t of targets) {
    const idx = nodes.length;
    const share = pctOf(t.amount, totalFlow);
    nodes.push({
      name: t.name,
      color: t.color,
      depth: 2,
      amount: t.amount,
      shareOfFlow: share,
      budgetLabel: t.budgetLabel,
      yoy: t.yoy,
      yoyLabel: t.yoyLabel,
      note: t.note,
    });
    links.push({
      source: 0,
      target: idx,
      value: t.amount,
      color: t.color,
      sourceName: nodes[0].name,
      targetName: t.name,
      shareOfFlow: share,
      budgetLabel: t.budgetLabel,
      yoy: t.yoy,
      yoyLabel: t.yoyLabel,
      note: t.note,
    });
  }

  return { nodes, links };
}
