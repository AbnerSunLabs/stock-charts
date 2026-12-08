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

/**
 * 有十大持仓可看的指数：由定时任务从中证、国证官网同步进共享表。
 * 恒生指数、恒生医疗、标普500 的官网不给权重，美元兑人民币没有持仓，它们不在名单里，页面也不为它们发请求。
 * 创业板指和创业板R 成分相同，国证的接口又不回显是哪一只，名单里只留创业板R。
 */
export const INDEX_HOLDINGS_CODES: ReadonlySet<string> = new Set([
  '000905.SH',
  '000922.SH',
  '399989.SZ',
  '000991.SH',
  '000990.SH',
  '000942.SH',
  '000815.SH',
  '399971.SZ',
  '000993.SH',
  '399975.SZ',
  '930955.CSI',
  '399606.SZ',
  '000300.SH',
  '000852.SH',
  '000510.SH',
]);

export function hasIndexHoldings(code: string): boolean {
  return INDEX_HOLDINGS_CODES.has(code);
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
  industry_name?: unknown;
  source?: unknown;
}

const HOLDING_COUNT = 10;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SOURCES: readonly IndexHoldingsSource[] = ['csindex', 'cnindex'];
/**
 * 合计的容差：十条权重各自保留两位小数，相加最多比真实值多出十个「半个末位」，也就是 0.05。
 * 公布的权重按整数（百分之一的百分点）加，这个数就是 5；未取整的权重是小数，用 0.05 来比
 */
const TOTAL_SLACK = HOLDING_COUNT * 0.005;
const TOTAL_SLACK_HUNDREDTHS = HOLDING_COUNT / 2;
/** 小数相加的误差：容差正好卡在边界上的合法快照（合计 100.05%）不能被这点误差误拒 */
const FLOAT_EPSILON = 1e-9;
/** 未取整权重和公布的两位小数是同一个数：差在半个末位以内 */
const PUBLISHED_WEIGHT_TOLERANCE = 0.005;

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
 * 只认第一行的数据日和来源；凑不齐十条、名次不是 1 到 10 各一次、权重不合规、来源不一致、
 * 十条加起来超过整只指数，都当作没有数据。
 */
export function toIndexTopHoldings(
  rows: readonly IndexTopHoldingRow[],
  indexCode: string
): IndexTopHoldings | null {
  const asOf = String(rows[0]?.as_of_date ?? '').slice(0, 10);
  const source = readSource(rows[0]?.source);
  if (!ISO_DATE_RE.test(asOf) || !source) return null;

  const byRank = new Map<number, IndexHolding>();
  const codes = new Set<string>();
  let total = 0;
  // 画在标签上的十个公布权重，按整数加
  let shownHundredths = 0;
  for (const row of rows) {
    if (String(row.as_of_date ?? '').slice(0, 10) !== asOf) continue;
    // 一只指数只有一个来源。同一天混进别家来源的行，这份快照就是写坏了
    if (readSource(row.source) !== source) return null;
    const weight = readWeight(row.weight_pct);
    const rank = readRank(row.holding_rank);
    const code = readText(row.security_code);
    const name = tidySecurityName(readText(row.security_name));
    if (weight == null || rank == null || !code || !name || byRank.has(rank)) continue;
    if (codes.has(code)) return null;
    codes.add(code);
    byRank.set(rank, { rank, code, name, weight, industry: readText(row.industry_name) });
    shownHundredths += Math.round(weight * 100);
    // 中证另外给了未取整的权重，相加才对得上官网的合计；国证只有两位小数。
    // 超出 (0, 100] 的当作这一列没有，合计退回用公布的权重。
    // 两个数都在范围内、却对不上公布值的两位小数，整份就是写坏了，不能画。
    const precise = readWeight(row.precise_weight);
    if (precise != null && Math.abs(precise - weight) > PUBLISHED_WEIGHT_TOLERANCE + FLOAT_EPSILON) {
      return null;
    }
    total += precise ?? weight;
  }

  const items: IndexHolding[] = [];
  for (let rank = 1; rank <= HOLDING_COUNT; rank += 1) {
    const item = byRank.get(rank);
    if (!item) return null;
    items.push(item);
  }
  // 前十合计不可能超过整只指数。逐行看都合规、加起来却超过 100% 的快照不能画：
  // 标签各写各的权重，扇区却会被拉平铺满一整圈，读出来是错的。
  // 画在图上的是公布的权重，写「前十合计」的是未取整的权重，两个都要查
  if (shownHundredths > 10000 + TOTAL_SLACK_HUNDREDTHS) return null;
  if (total > 100 + TOTAL_SLACK + FLOAT_EPSILON) return null;
  return { indexCode, source, asOf, top10Sum: round2(total), items };
}
