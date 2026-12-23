/**
 * 国家财政收支桑基图下钻详情纯函数层（无 UI 依赖）。
 * 负责将任意点击的桑基图节点拆解为：当年细项构成 + 2012–2025 历年规模/占比走势 + 历史峰值统计。
 */

import {
  ANNUAL_FISCAL_DATA,
  buildFiscalSankeyData,
  findFiscalRecord,
  getFiscalYearSummary,
  type AnnualFiscalRecord,
  type FiscalSankeyMode,
  type FiscalSankeyNode,
  type FiscalTaxItem,
} from './national-fiscal-data';

export interface FiscalDrilldownSubItem {
  name: string;
  /** 金额（亿元；出口退税等冲减项可为负值） */
  amount: number;
  /** 占当前节点分项参考基准的比重（0–100，用于展示横向占比条） */
  sharePct: number;
  yoy: number | null;
  yoyLabel?: string;
  note?: string;
}

export interface FiscalDrilldownHistoryPoint {
  year: number;
  /** 当年金额（亿元）；该年度无此科目或未单列时为 null */
  amount: number | null;
  /** 占当年财政总盘比重（%） */
  shareOfFlow: number | null;
  yoy: number | null;
  yoyLabel?: string;
}

export interface FiscalDrilldownDetail {
  /** 跨年度匹配用的稳定标识（中列总盘统一为 pool） */
  stableKey: string;
  name: string;
  directionLabel: '资金来源' | '预算资金池' | '资金去向';
  color: string;
  budgetLabel: string;
  selectedYear: number;
  amount: number;
  shareOfFlow: number;
  yoy: number | null;
  yoyLabel?: string;
  note?: string;
  sourceUrl: string;
  breakdownTitle: string | null;
  breakdownNote?: string;
  breakdownItems: FiscalDrilldownSubItem[];
  historyNote?: string;
  history: FiscalDrilldownHistoryPoint[];
  peakYear: number | null;
  peakAmount: number | null;
  deltaFromPeakPct: number | null;
}

function pctOf(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Number(((Math.abs(part) / whole) * 100).toFixed(1));
}

function toSubItemsFromTaxes(
  items: readonly FiscalTaxItem[],
  denom: number
): FiscalDrilldownSubItem[] {
  return [...items]
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
    .map((item) => ({
      name: item.name,
      amount: item.amount,
      sharePct: pctOf(item.amount, denom),
      yoy: item.yoy,
      yoyLabel: item.yoyLabel,
    }));
}

function buildBudgetBalanceBreakdown(record: AnnualFiscalRecord): {
  title: string;
  note?: string;
  items: FiscalDrilldownSubItem[];
} {
  const genGap = record.expenditure.general.total - record.revenue.general.total;
  const fundGap = record.expenditure.fund.total - record.revenue.fund.total;
  const soeGap =
    record.revenue.soe && record.expenditure.soe
      ? record.expenditure.soe.total - record.revenue.soe.total
      : null;

  const raw: Array<{ name: string; amount: number; note: string }> = [
    {
      name: '一般公共预算收支差额',
      amount: genGap,
      note: `支出 ${record.expenditure.general.total.toLocaleString('zh-CN')} 亿 − 收入 ${record.revenue.general.total.toLocaleString('zh-CN')} 亿`,
    },
    {
      name: '政府性基金预算收支差额',
      amount: fundGap,
      note: `支出 ${record.expenditure.fund.total.toLocaleString('zh-CN')} 亿 − 收入 ${record.revenue.fund.total.toLocaleString('zh-CN')} 亿${
        fundGap >= 0 ? '（专项债等弥补）' : '（负值代表当期结余冲减总缺口）'
      }`,
    },
  ];
  if (soeGap != null && record.revenue.soe && record.expenditure.soe) {
    raw.push({
      name: '国有资本经营预算收支差额',
      amount: soeGap,
      note: `支出 ${record.expenditure.soe.total.toLocaleString('zh-CN')} 亿 − 收入 ${record.revenue.soe.total.toLocaleString('zh-CN')} 亿（负值代表调入一般公共预算）`,
    });
  }
  const absDenom = raw.reduce((acc, item) => acc + Math.abs(item.amount), 0);
  const hasNeg = raw.some((item) => item.amount < 0);
  const budgetWord = raw.length === 3 ? '三本预算' : '两本预算';
  return {
    title: `${budgetWord}收支缺口构成（支出 − 收入）`,
    note: hasNeg
      ? '占比按各项绝对值之和计算，负项表示该本预算有结余/调入冲减总缺口。'
      : undefined,
    items: raw.map((item) => ({
      name: item.name,
      amount: item.amount,
      sharePct: pctOf(item.amount, absDenom),
      yoy: null,
      note: item.note,
    })),
  };
}

function buildPoolBreakdown(record: AnnualFiscalRecord): {
  title: string;
  items: FiscalDrilldownSubItem[];
} {
  const summary = getFiscalYearSummary(record);
  const isSurplus = summary.totalRevenue > summary.totalExpenditure;
  const side = isSurplus ? record.revenue : record.expenditure;
  const total = summary.sankeyTotalFlow;

  const items: FiscalDrilldownSubItem[] = [
    {
      name: '一般公共预算',
      amount: side.general.total,
      sharePct: pctOf(side.general.total, total),
      yoy: side.general.yoy,
      note: `中央 ${side.general.central.toLocaleString('zh-CN')} 亿 · 地方 ${side.general.local.toLocaleString('zh-CN')} 亿`,
    },
    {
      name: '政府性基金预算',
      amount: side.fund.total,
      sharePct: pctOf(side.fund.total, total),
      yoy: side.fund.yoy,
      note: `中央 ${side.fund.central.toLocaleString('zh-CN')} 亿 · 地方 ${side.fund.local.toLocaleString('zh-CN')} 亿`,
    },
  ];
  if (side.soe) {
    items.push({
      name: '国有资本经营预算',
      amount: side.soe.total,
      sharePct: pctOf(side.soe.total, total),
      yoy: side.soe.yoy,
      note: `中央 ${side.soe.central.toLocaleString('zh-CN')} 亿 · 地方 ${side.soe.local.toLocaleString('zh-CN')} 亿`,
    });
  }
  const budgetWord = items.length === 3 ? '三本预算' : '两本预算';
  return {
    title: isSurplus ? `${budgetWord}收入构成` : `${budgetWord}支出构成`,
    items,
  };
}

function buildTierSideBreakdown(
  record: AnnualFiscalRecord,
  nodeName: string,
  nodeAmount: number
): { title: string | null; items: FiscalDrilldownSubItem[] } {
  const pickSide =
    nodeName === '地方财政本级收入' || nodeName === '中央财政本级收入'
      ? record.revenue
      : record.expenditure;
  const isLocal = nodeName.startsWith('地方');
  const suffix = isLocal ? '地方' : '中央';

  const items: FiscalDrilldownSubItem[] = [
    {
      name: `一般公共预算（${suffix}）`,
      amount: isLocal ? pickSide.general.local : pickSide.general.central,
      sharePct: pctOf(isLocal ? pickSide.general.local : pickSide.general.central, nodeAmount),
      yoy: isLocal ? pickSide.general.localYoy : pickSide.general.centralYoy,
    },
    {
      name: `政府性基金预算（${suffix}）`,
      amount: isLocal ? pickSide.fund.local : pickSide.fund.central,
      sharePct: pctOf(isLocal ? pickSide.fund.local : pickSide.fund.central, nodeAmount),
      yoy: isLocal ? pickSide.fund.localYoy : pickSide.fund.centralYoy,
      yoyLabel:
        !isLocal && 'centralYoyLabel' in pickSide.fund
          ? pickSide.fund.centralYoyLabel
          : undefined,
    },
  ];
  if (pickSide.soe) {
    const soeAmt = isLocal ? pickSide.soe.local : pickSide.soe.central;
    items.push({
      name: `国有资本经营预算（${suffix}）`,
      amount: soeAmt,
      sharePct: pctOf(soeAmt, nodeAmount),
      yoy: isLocal ? pickSide.soe.localYoy : pickSide.soe.centralYoy,
    });
  }
  const budgetWord = items.length === 3 ? '三本预算' : '两本预算';
  return { title: `按${budgetWord}拆解（${nodeName}）`, items };
}

function buildCategoryBreakdown(
  record: AnnualFiscalRecord,
  node: FiscalSankeyNode
): { title: string | null; note?: string; items: FiscalDrilldownSubItem[] } {
  const { name, amount } = node;
  const taxes = record.revenue.general.taxItems;

  if (name === '增值税及进口净额') {
    const vatItems = taxes.filter((t) => t.group === 'vat');
    const grossSum = vatItems.reduce((acc, t) => acc + Math.abs(t.amount), 0);
    return {
      title: '增值税与进出口环节构成（出口退税作冲减）',
      note: '占比按三项绝对值之和计算，出口退税为负值冲减项（三项代数和等于净额）。',
      items: toSubItemsFromTaxes(vatItems, grossSum),
    };
  }
  if (name === '土地与房产相关税') {
    const propItems = taxes.filter((t) => t.group === 'property');
    const missingPropertyTax = !propItems.some((t) => t.name === '房产税');
    return {
      title: `房地产相关 ${propItems.length} 税明细`,
      note: missingPropertyTax
        ? `${record.year} 年财政部快报未单列房产税，该项合计含契税等 ${propItems.length} 个税种。`
        : undefined,
      items: toSubItemsFromTaxes(propItems, amount),
    };
  }
  if (name === '其他税收') {
    const otherNamed = taxes.filter((t) => t.group === 'other');
    const namedSum = otherNamed.reduce((acc, t) => acc + t.amount, 0);
    const items = toSubItemsFromTaxes(otherNamed, amount);
    const residual = amount - namedSum;
    if (residual > 0) {
      items.push({
        name: '其他未单列小税种',
        amount: residual,
        sharePct: pctOf(residual, amount),
        yoy: null,
        note: '车船税、烟叶税、船舶吨税等快报未逐项单列税种合计',
      });
    }
    return { title: '其他税收分项明细', items };
  }
  if (name === '国有资本经营收入' && record.revenue.soe) {
    const soe = record.revenue.soe;
    return {
      title: '中央与地方收入分布',
      items: [
        { name: '地方国有资本经营收入', amount: soe.local, sharePct: pctOf(soe.local, soe.total), yoy: soe.localYoy },
        { name: '中央国有资本经营收入', amount: soe.central, sharePct: pctOf(soe.central, soe.total), yoy: soe.centralYoy },
      ],
    };
  }
  if (name === '国有资本经营支出' && record.expenditure.soe) {
    const soe = record.expenditure.soe;
    return {
      title: '中央与地方支出分布',
      items: [
        { name: '地方国有资本经营支出', amount: soe.local, sharePct: pctOf(soe.local, soe.total), yoy: soe.localYoy },
        { name: '中央本级国有资本经营支出', amount: soe.central, sharePct: pctOf(soe.central, soe.total), yoy: soe.centralYoy },
      ],
    };
  }
  if (name === '赤字/举债及结转补口') {
    return buildBudgetBalanceBreakdown(record);
  }
  return { title: null, items: [] };
}

function buildBreakdownForNode(
  record: AnnualFiscalRecord,
  mode: FiscalSankeyMode,
  node: FiscalSankeyNode
): { title: string | null; note?: string; items: FiscalDrilldownSubItem[] } {
  if (node.depth === 1) {
    return buildPoolBreakdown(record);
  }
  if (mode === 'tier') {
    if (node.name === '赤字/举债及结转补口') {
      return buildBudgetBalanceBreakdown(record);
    }
    if (
      node.name === '地方财政本级收入' ||
      node.name === '中央财政本级收入' ||
      node.name === '地方财政支出合计' ||
      node.name === '中央本级支出合计'
    ) {
      return buildTierSideBreakdown(record, node.name, node.amount);
    }
    return { title: null, items: [] };
  }
  return buildCategoryBreakdown(record, node);
}

function resolveHistoryNote(nodeName: string): string | undefined {
  if (nodeName === '土地与房产相关税') {
    return '口径提示：2012–2015 年财政部快报未单列房产税（仅统计 4 税），2016 年起纳入房产税（5 税），2015→2016 年抬升含口径扩围因素。';
  }
  if (nodeName === '土地出让相关支出') {
    return '口径提示：2019 年快报未单列土地出让支出绝对数，该年如实留空断线。';
  }
  if (nodeName === '地方其他政府性基金') {
    return '口径提示：2019 年快报未单列土地出让支出，当年合并展示为「地方政府性基金支出」，该年留空。';
  }
  if (nodeName === '地方政府性基金支出') {
    return '口径提示：仅 2019 年快报未单列土地出让支出时合并展示。';
  }
  if (nodeName === '营业税') {
    return '口径提示：2016 年 5 月全面营改增后逐步退出历史舞台，2017 年起不再单列。';
  }
  if (nodeName === '国有资本经营收入' || nodeName === '国有资本经营支出') {
    return '口径提示：国有资本经营预算自 2015 年起单列，2012–2014 年如实留空。';
  }
  return undefined;
}

/** 根据年份、视角与节点标识构造财政桑基图下钻详情（含当年拆解与 2012–2025 历年走势）。 */
export function buildFiscalNodeDrilldown(
  year: number,
  mode: FiscalSankeyMode,
  nodeKey: string
): FiscalDrilldownDetail | null {
  const record = findFiscalRecord(year);
  const graph = buildFiscalSankeyData(record, mode);
  const target =
    nodeKey === 'pool'
      ? graph.nodes.find((n) => n.depth === 1)
      : graph.nodes.find((n) => n.name === nodeKey);
  if (!target) return null;

  const stableKey = target.depth === 1 ? 'pool' : target.name;
  const directionLabel: FiscalDrilldownDetail['directionLabel'] =
    target.depth === 0 ? '资金来源' : target.depth === 1 ? '预算资金池' : '资金去向';

  const breakdown = buildBreakdownForNode(record, mode, target);

  const history: FiscalDrilldownHistoryPoint[] = ANNUAL_FISCAL_DATA.map((rec) => {
    const g = buildFiscalSankeyData(rec, mode);
    const matched =
      target.depth === 1
        ? g.nodes.find((n) => n.depth === 1)
        : g.nodes.find((n) => n.name === target.name && n.depth === target.depth);
    if (!matched) {
      return { year: rec.year, amount: null, shareOfFlow: null, yoy: null };
    }
    return {
      year: rec.year,
      amount: matched.amount,
      shareOfFlow: Number(matched.shareOfFlow.toFixed(1)),
      yoy: matched.yoy,
      yoyLabel: matched.yoyLabel,
    };
  });

  let peakYear: number | null = null;
  let peakAmount: number | null = null;
  for (const pt of history) {
    if (pt.amount != null && (peakAmount == null || pt.amount > peakAmount)) {
      peakAmount = pt.amount;
      peakYear = pt.year;
    }
  }
  const deltaFromPeakPct =
    peakAmount != null && peakAmount > 0
      ? Number((((target.amount - peakAmount) / peakAmount) * 100).toFixed(1))
      : null;

  return {
    stableKey,
    name: target.name,
    directionLabel,
    color: target.color,
    budgetLabel: target.budgetLabel,
    selectedYear: record.year,
    amount: target.amount,
    shareOfFlow: Number(target.shareOfFlow.toFixed(1)),
    yoy: target.yoy,
    yoyLabel: target.yoyLabel,
    note: target.note,
    sourceUrl: record.sourceUrl,
    breakdownTitle: breakdown.title,
    breakdownNote: breakdown.note,
    breakdownItems: breakdown.items,
    historyNote: resolveHistoryNote(target.name),
    history,
    peakYear,
    peakAmount,
    deltaFromPeakPct,
  };
}
