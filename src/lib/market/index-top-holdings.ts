/** 指数前十大持仓。数据由定时任务仓库从中证、国证官网同步进共享表 `index_top_holdings`，本仓只读。 */

export type IndexHoldingsSource = 'csindex' | 'cnindex';

export interface IndexHolding {
  /** 名次，从 1 起 */
  rank: number;
  /** 证券代码 */
  code: string;
  /** 证券简称 */
  name: string;
  /** 占指数的权重（%） */
  weight: number;
  /** 官网给出的行业 */
  industry: string;
}

export interface IndexTopHoldings {
  indexCode: string;
  source: IndexHoldingsSource;
  /** 数据截止日 */
  asOf: string;
  /** 前十合计（%） */
  top10Sum: number;
  items: IndexHolding[];
}

/** 官网的中文名，界面上标明出处时用。 */
export const HOLDINGS_SOURCE_NAME: Record<IndexHoldingsSource, string> = {
  csindex: '中证指数官网',
  cnindex: '国证指数官网',
};

/** 共享表 `index_top_holdings` 的一行，只列本仓用到的列。 */
export interface IndexTopHoldingRow {
  as_of_date?: unknown;
  holding_rank?: unknown;
  security_code?: unknown;
  security_name?: unknown;
  weight_pct?: unknown;
  precise_weight?: unknown;
  industry?: unknown;
  source?: unknown;
}

const HOLDING_COUNT = 10;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SOURCES: readonly IndexHoldingsSource[] = ['csindex', 'cnindex'];

/** 交易所简称里用来对齐的空格（如「五 粮 液」）和首尾空白都不带到界面上。 */
export function tidySecurityName(name: string): string {
  return name.trim().replace(/([㐀-鿿])\s+(?=[㐀-鿿])/g, '$1');
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readNumber(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** 权重是 (0, 100] 之间的有限数才算有效。 */
function readWeight(value: unknown): number | null {
  const weight = readNumber(value);
  return weight != null && weight > 0 && weight <= 100 ? weight : null;
}

function readRank(value: unknown): number | null {
  const rank = readNumber(value);
  return rank != null && Number.isInteger(rank) && rank >= 1 && rank <= HOLDING_COUNT
    ? rank
    : null;
}

function readSource(value: unknown): IndexHoldingsSource | null {
  const source = readText(value);
  return SOURCES.find((item) => item === source) ?? null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * 把最新一个数据日的十行映射成前十大持仓。
 * 只认第一行的数据日；凑不齐十条、名次不是 1 到 10 各一次、权重不合规，都当作没有数据。
 */
export function toIndexTopHoldings(
  rows: readonly IndexTopHoldingRow[],
  indexCode: string
): IndexTopHoldings | null {
  const asOf = String(rows[0]?.as_of_date ?? '').slice(0, 10);
  const source = readSource(rows[0]?.source);
  if (!ISO_DATE_RE.test(asOf) || !source) return null;

  const byRank = new Map<number, IndexHolding>();
  let total = 0;
  for (const row of rows) {
    if (String(row.as_of_date ?? '').slice(0, 10) !== asOf) continue;
    const weight = readWeight(row.weight_pct);
    const rank = readRank(row.holding_rank);
    const code = readText(row.security_code);
    const name = tidySecurityName(readText(row.security_name));
    if (weight == null || rank == null || !code || !name || byRank.has(rank)) continue;
    byRank.set(rank, { rank, code, name, weight, industry: readText(row.industry) });
    // 中证另外给了未取整的权重，相加才对得上官网的合计；国证只有两位小数
    const precise = readNumber(row.precise_weight);
    total += precise != null && precise > 0 ? precise : weight;
  }

  const items: IndexHolding[] = [];
  for (let rank = 1; rank <= HOLDING_COUNT; rank += 1) {
    const item = byRank.get(rank);
    if (!item) return null;
    items.push(item);
  }
  return { indexCode, source, asOf, top10Sum: round2(total), items };
}
