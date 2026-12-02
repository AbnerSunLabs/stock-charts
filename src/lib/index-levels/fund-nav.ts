import { fetchWithBodyTimeout } from '@/lib/api/fetch-with-timeout';
import type { IndexClosePoint } from '@/lib/index-levels/close-series';

/** 站内跟踪并由定时任务落库的场外基金代码唯一权威清单。 */
export const TRACKED_FUND_CODES = ['004752', '502010', '022424', '162412'] as const;

/** 已由定时任务落库的场外基金集合。 */
export const STORED_FUND_CODES: ReadonlySet<string> = new Set(TRACKED_FUND_CODES);

/** 天天基金单位净值脚本（由权威代码清单派生，只读，不写入共享行情表）。 */
const FUND_NAV_SCRIPTS: Readonly<Record<string, string>> = Object.fromEntries(
  TRACKED_FUND_CODES.map(code => [
    code,
    `https://fund.eastmoney.com/pingzhongdata/${code}.js`,
  ])
);

const SHANGHAI_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const NET_WORTH_TREND_RE = /Data_netWorthTrend\s*=\s*(\[[\s\S]*?\]);/;

/** 从 pingzhongdata 脚本取出单位净值。时间戳按上海日期；历史数组 JSON 损坏时显式抛错。 */
export function parseFundNavScript(script: string): IndexClosePoint[] {
  const match = script.match(NET_WORTH_TREND_RE);
  if (!match?.[1]) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[1]);
  } catch (error) {
    throw new Error(
      `fund nav script malformed JSON: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  if (!Array.isArray(parsed)) {
    throw new Error('fund nav script payload is not an array');
  }
  const rows = parsed as Array<{ x?: unknown; y?: unknown }>;
  const points: IndexClosePoint[] = [];
  for (const row of rows) {
    const close = typeof row.y === 'number' ? row.y : Number(row.y);
    const ms = typeof row.x === 'number' ? row.x : Number(row.x);
    if (!Number.isFinite(close) || !Number.isFinite(ms)) continue;
    points.push({ tradeDate: SHANGHAI_DATE.format(new Date(ms)), close });
  }
  points.sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
  return points;
}

export function fundNavScriptUrl(code: string): string | null {
  return FUND_NAV_SCRIPTS[code] ?? null;
}

/** 拉取一只场外基金的全部单位净值；上游返回缺失/截断脚本时抛错，且不缓存原始未校验回包。 */
export async function fetchFundNavSeries(code: string): Promise<IndexClosePoint[]> {
  const url = fundNavScriptUrl(code);
  if (!url) return [];
  const script = await fetchWithBodyTimeout(
    url,
    {
      headers: {
        Referer: 'https://fund.eastmoney.com/',
        'User-Agent': 'stock-charts',
      },
      // 不在 Next Data Cache 缓存未校验原文，防止损坏或截断的 200 页面污染后续请求
      cache: 'no-store',
    },
    async response => {
      if (!response.ok) throw new Error(`fund nav ${code} failed`);
      return response.text();
    }
  );
  if (!NET_WORTH_TREND_RE.test(script)) {
    throw new Error(`fund nav ${code} script missing Data_netWorthTrend`);
  }
  return parseFundNavScript(script);
}
