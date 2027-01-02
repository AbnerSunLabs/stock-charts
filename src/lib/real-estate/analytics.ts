import type {
  CommunityDealRow,
  CommunitySizeOption,
  LandPeriodOption,
  LprMonthlyRow,
  Nbs70CityRow,
  NbsScopeOption,
  TimeSpanOption,
  XianLandDealRow,
  XianZjjMonthlyRow,
} from '@/lib/real-estate/types';

/** 北上广深 + 12 座有国家统计局 70 城同口径的新一线城市（不含苏州、东莞、佛山） */
export const FOCUS_16_CITIES: readonly string[] = [
  '北京', '上海', '广州', '深圳',
  '成都', '杭州', '重庆', '武汉', '西安', '南京',
  '长沙', '郑州', '天津', '合肥', '青岛', '宁波',
];

/** 70 城房价走势默认高亮的 6 座代表城市（西安 + 北上广深津）。 */
export const DEFAULT_HIGHLIGHT_CITIES: readonly string[] = [
  '西安', '北京', '上海', '广州', '深圳', '天津',
];

/** 70 城房价走势展示口径：定基指数（起始=100）或同比涨跌幅（%）。 */
export type City70ChartMode = 'index' | 'yoy';

export interface City70DrawdownStat {
  city: string;
  latestVal: number;
  peakVal: number;
  peakYm: string;
  drawdownPct: number;
}

export interface City70TrendResult {
  /** 全部可用城市（重点城市置前，其余按拼音排序） */
  cities: string[];
  /** 宽表走势序列（每行包含 ym 及各城数值） */
  series: Array<Record<string, string | number | null>>;
  /** 定基模式下各城相对高点回撤统计（供悬浮提示使用） */
  drawdowns: Record<string, City70DrawdownStat>;
}

/** 重点小区展示色 */
export const COMMUNITY_COLORS: Record<string, string> = {
  中海天谷时代: '#171a24',
  保利云谷天汇: '#3b73f0',
  中海学仕里: '#0f8c6c',
  保利天汇: '#d96b27',
  中国铁建西派樘樾: '#8957ba',
  苏宁云著: '#0d7377',
  云水天境: '#c25450',
  山海境: '#7c6f64',
};

/** 区域固定排序（高新区置顶） */
export const LAND_DISTRICT_ORDER: readonly string[] = [
  '高新区', '未央区', '浐灞国际港', '新城区', '曲江新区',
  '雁塔区', '莲湖区', '经开区', '长安区', '阎良区', '航天基地', '灞桥区', '碑林区', '其他',
];

export interface XianVs70Point {
  ym: string;
  xianYoy: number | null;
  avg70Yoy: number | null;
  diff: number | null;
  xianMom: number | null;
  baseYear: number;
  sourceUrl: string;
}

export interface CityRankItem {
  city: string;
  rank: number;
  yoy: number;
  mom: number | null;
}

export interface City16RankingSummary {
  ym: string;
  sourceUrl: string;
  items: CityRankItem[];
  upCount: number;
  flatCount: number;
  downCount: number;
  xianRank: number | null;
  xianYoy: number | null;
}

export interface ZjjVolumeBucket {
  label: string;
  resUnits: number;
  sumUnits: number | null;
  resArea: number;
  totalArea: number | null;
  avgSqm: number;
  roll3Yoy: number | null;
  lpr5y: number | null;
  publishedDate: string | null;
}

export interface LandBucket {
  label: string;
  count: number;
  areaMu: number;
  dealPriceYi: number;
  weightedFloorPrice: number | null;
}

export interface CommunityMonthlyCell {
  avgUnitPriceYuan: number;
  dealCount: number;
}

export interface CommunityMonthlyTrendResult {
  rows: CommunityDealRow[];
  series: Array<Record<string, string | number | null>>;
  statsByYm: Record<string, Record<string, CommunityMonthlyCell>>;
  activeEstates: string[];
}

/** 校验外部链接仅允许 http/https 协议，防止 javascript:/data: XSS。 */
export function toSafeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/** 将 YYYY-MM 按自然月偏移 deltaMonths 个月。 */
function shiftCalendarYm(ym: string, deltaMonths: number): string {
  const total =
    Number.parseInt(ym.slice(0, 4), 10) * 12 +
    (Number.parseInt(ym.slice(5, 7), 10) - 1) +
    deltaMonths;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

/** 统计按 ym 排列的月度序列首尾之间缺失的自然月个数。 */
export function countMissingCalendarMonths(yms: readonly string[]): number {
  const unique = Array.from(new Set(yms)).sort();
  if (unique.length <= 1) return 0;
  const first = unique[0];
  const last = unique[unique.length - 1];
  const spanMonths =
    (Number.parseInt(last.slice(0, 4), 10) - Number.parseInt(first.slice(0, 4), 10)) * 12 +
    (Number.parseInt(last.slice(5, 7), 10) - Number.parseInt(first.slice(5, 7), 10)) +
    1;
  return Math.max(0, spanMonths - unique.length);
}

/** 按真实自然月时间跨度截取按 ym 升序排列的记录列表（缺月时不向更早月份顺延）。 */
export function sliceByTimeSpan<T extends { ym: string }>(
  rows: readonly T[],
  span: TimeSpanOption
): T[] {
  if (span === 'all' || rows.length === 0) return [...rows];
  const months = span === '1y' ? 12 : span === '3y' ? 36 : 60;
  let latestYm = rows[0].ym;
  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i].ym > latestYm) latestYm = rows[i].ym;
  }
  const cutoff = shiftCalendarYm(latestYm, -(months - 1));
  return rows.filter((r) => r.ym >= cutoff);
}

/** 构造「西安与 70 城同比」月度序列（同比以去年同月 = 100 换算为涨跌幅 %）。 */
export function buildXianVs70Series(
  rows: readonly Nbs70CityRow[],
  span: TimeSpanOption
): XianVs70Point[] {
  const byYm = new Map<string, Nbs70CityRow[]>();
  for (const r of rows) {
    const list = byYm.get(r.ym);
    if (list) list.push(r);
    else byYm.set(r.ym, [r]);
  }
  const allPoints: XianVs70Point[] = [];
  for (const ym of Array.from(byYm.keys()).sort()) {
    const list = byYm.get(ym) ?? [];
    const xian = list.find((r) => r.city === '西安');
    const validYoy = list
      .map((r) => r.all_yoy)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const avg70 =
      validYoy.length > 0
        ? Number((validYoy.reduce((s, v) => s + v, 0) / validYoy.length - 100).toFixed(2))
        : null;
    const xianYoy =
      xian?.all_yoy != null && Number.isFinite(xian.all_yoy)
        ? Number((xian.all_yoy - 100).toFixed(2))
        : null;
    const diff =
      xianYoy !== null && avg70 !== null ? Number((xianYoy - avg70).toFixed(2)) : null;
    allPoints.push({
      ym,
      xianYoy,
      avg70Yoy: avg70,
      diff,
      xianMom:
        xian?.all_mom != null && Number.isFinite(xian.all_mom)
          ? Number((xian.all_mom - 100).toFixed(2))
          : null,
      baseYear: xian?.base_year ?? list[0]?.base_year ?? 2020,
      sourceUrl: xian?.source_url ?? list[0]?.source_url ?? '',
    });
  }
  return sliceByTimeSpan(allPoints, span);
}

/** 计算指定月份、指定面积口径下的 16 城同比排名（涨跌幅相同并列）。 */
export function build16CityRanking(
  rows: readonly Nbs70CityRow[],
  ym: string,
  scope: NbsScopeOption
): City16RankingSummary {
  const monthRows = rows.filter(
    (r) => r.ym === ym && FOCUS_16_CITIES.includes(r.city)
  );
  const rawItems: Array<{ city: string; yoy: number; mom: number | null }> = [];
  for (const r of monthRows) {
    const yoyIdx = scope === 'mid' ? r.mid_yoy : r.all_yoy;
    const momIdx = scope === 'mid' ? r.mid_mom : r.all_mom;
    if (yoyIdx === null || !Number.isFinite(yoyIdx)) continue;
    rawItems.push({
      city: r.city,
      yoy: Number((yoyIdx - 100).toFixed(2)),
      mom: momIdx !== null && Number.isFinite(momIdx) ? Number((momIdx - 100).toFixed(2)) : null,
    });
  }
  rawItems.sort((a, b) => b.yoy - a.yoy || a.city.localeCompare(b.city, 'zh-CN'));

  const items: CityRankItem[] = [];
  let prevYoy: number | null = null;
  let currentRank = 0;
  rawItems.forEach((item, idx) => {
    if (prevYoy === null || item.yoy !== prevYoy) {
      currentRank = idx + 1;
      prevYoy = item.yoy;
    }
    items.push({ ...item, rank: currentRank });
  });

  const xian = items.find((i) => i.city === '西安');
  return {
    ym,
    sourceUrl: monthRows[0]?.source_url ?? '',
    items,
    upCount: items.filter((i) => i.yoy > 0).length,
    flatCount: items.filter((i) => i.yoy === 0).length,
    downCount: items.filter((i) => i.yoy < 0).length,
    xianRank: xian?.rank ?? null,
    xianYoy: xian?.yoy ?? null,
  };
}

/** 生成从 startYm 到 endYm（含首尾）的连续自然月列表。 */
function buildCalendarYmRange(startYm: string, endYm: string): string[] {
  const result: string[] = [];
  let y = Number.parseInt(startYm.slice(0, 4), 10);
  let m = Number.parseInt(startYm.slice(5, 7), 10);
  const endY = Number.parseInt(endYm.slice(0, 4), 10);
  const endM = Number.parseInt(endYm.slice(5, 7), 10);
  while (y < endY || (y === endY && m <= endM)) {
    result.push(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return result;
}

/** 构造全部 70 城二手住宅房价走势宽表（支持「定基指数（起始=100）」与「同比涨跌幅（%）」双口径）。 */
export function buildAll70CityTrendSeries(
  rows: readonly Nbs70CityRow[],
  scope: NbsScopeOption,
  mode: City70ChartMode,
  span: TimeSpanOption
): City70TrendResult {
  const uniqueCities = Array.from(new Set(rows.map((r) => r.city)));
  const focusOrder = new Map(FOCUS_16_CITIES.map((c, idx) => [c, idx]));
  const cities = uniqueCities.sort((a, b) => {
    const ia = focusOrder.get(a);
    const ib = focusOrder.get(b);
    if (ia != null && ib != null) return ia - ib;
    if (ia != null) return -1;
    if (ib != null) return 1;
    return a.localeCompare(b, 'zh-CN');
  });

  const slicedRows = sliceByTimeSpan(rows, span);
  const byYm = new Map<string, Map<string, Nbs70CityRow>>();
  for (const r of slicedRows) {
    let map = byYm.get(r.ym);
    if (!map) {
      map = new Map<string, Nbs70CityRow>();
      byYm.set(r.ym, map);
    }
    map.set(r.city, r);
  }
  const rawYms = Array.from(byYm.keys()).sort();
  if (rawYms.length === 0) {
    return { cities, series: [], drawdowns: {} };
  }
  const calendarYms = buildCalendarYmRange(rawYms[0], rawYms[rawYms.length - 1]);

  if (mode === 'yoy') {
    const rawSeries = calendarYms.map((ym) => {
      const entry: Record<string, string | number | null> = { ym };
      const cityMap = byYm.get(ym);
      for (const city of cities) {
        const rec = cityMap?.get(city);
        const raw = scope === 'mid' ? rec?.mid_yoy : rec?.all_yoy;
        entry[city] = raw != null && Number.isFinite(raw) ? Number((raw - 100).toFixed(2)) : null;
      }
      return entry;
    });
    const firstValidIdx = rawSeries.findIndex((row) => cities.some((c) => row[c] != null));
    const series = firstValidIdx >= 0 ? rawSeries.slice(firstValidIdx) : [];
    return { cities, series, drawdowns: {} };
  }

  // 定基指数模式：按连续自然月环比连乘（首个有效月定基为 100.0）；若中途缺月或空环比则停止连乘并显式断线
  const running = new Map<string, number>();
  const broken = new Set<string>();
  const peaks = new Map<string, { val: number; ym: string }>();
  const latestMap = new Map<string, number>();

  const rawSeries = calendarYms.map((ym) => {
    const entry: Record<string, string | number | null> = { ym };
    const cityMap = byYm.get(ym);
    for (const city of cities) {
      if (broken.has(city)) {
        entry[city] = null;
        continue;
      }
      const rec = cityMap?.get(city);
      const mom = scope === 'mid' ? rec?.mid_mom : rec?.all_mom;
      const prev = running.get(city);
      if (mom == null || !Number.isFinite(mom) || mom <= 0) {
        if (prev != null) {
          broken.add(city);
        }
        entry[city] = null;
        continue;
      }
      const next = prev == null ? 100 : prev * (mom / 100);
      running.set(city, next);
      const rounded = Number(next.toFixed(2));
      entry[city] = rounded;
      latestMap.set(city, rounded);
      const curPeak = peaks.get(city);
      if (!curPeak || rounded > curPeak.val) {
        peaks.set(city, { val: rounded, ym });
      }
    }
    return entry;
  });

  const firstValidIdx = rawSeries.findIndex((row) => cities.some((c) => row[c] != null));
  const series = firstValidIdx >= 0 ? rawSeries.slice(firstValidIdx) : [];

  const drawdowns: Record<string, City70DrawdownStat> = {};
  for (const city of cities) {
    if (broken.has(city)) continue;
    const latestVal = latestMap.get(city);
    const peak = peaks.get(city);
    if (latestVal != null && peak && peak.val > 0) {
      drawdowns[city] = {
        city,
        latestVal,
        peakVal: peak.val,
        peakYm: peak.ym,
        drawdownPct: Number((((latestVal - peak.val) / peak.val) * 100).toFixed(2)),
      };
    }
  }
  return { cities, series, drawdowns };
}

/** 构造 16 城同比走势宽表（每行包含 ym 及各城同比涨跌幅 %）。 */
export function build16CityTrendSeries(
  rows: readonly Nbs70CityRow[],
  scope: NbsScopeOption,
  span: TimeSpanOption
): Array<Record<string, string | number | null>> {
  const byYm = new Map<string, Record<string, string | number | null>>();
  for (const r of rows) {
    if (!FOCUS_16_CITIES.includes(r.city)) continue;
    const yoyIdx = scope === 'mid' ? r.mid_yoy : r.all_yoy;
    if (yoyIdx === null || !Number.isFinite(yoyIdx)) continue;
    let entry = byYm.get(r.ym);
    if (!entry) {
      entry = { ym: r.ym };
      byYm.set(r.ym, entry);
    }
    entry[r.city] = Number((yoyIdx - 100).toFixed(2));
  }
  const sorted = Array.from(byYm.values()).sort((a, b) =>
    String(a.ym).localeCompare(String(b.ym))
  );
  return sliceByTimeSpan(
    sorted.map((entry) => ({ ...entry, ym: String(entry.ym) })),
    span
  );
}

/** 构造西安二手住宅网签柱线图数据（严格用住宅面积 ÷ 住宅套数算套均面积；cny 模式先合并 1–2 月再截取跨度）。 */
export function buildZjjVolumeBuckets(
  zjjRows: readonly XianZjjMonthlyRow[],
  lprRows: readonly LprMonthlyRow[],
  mode: 'monthly' | 'cny',
  span: TimeSpanOption
): ZjjVolumeBucket[] {
  const lprByYm = new Map(lprRows.map((r) => [r.ym, r.lpr_5y]));
  const sorted = [...zjjRows].sort((a, b) => a.ym.localeCompare(b.ym));
  const byYm = new Map(sorted.map((r) => [r.ym, r]));

  const shiftYm = (ym: string, deltaMonths: number): string => shiftCalendarYm(ym, deltaMonths);

  // 严格按连续 3 个自然月求和，任一月份缺失返回 null（不跨缺月拼接）
  const roll3Sum = (ym: string): number | null => {
    const m0 = byYm.get(ym);
    const m1 = byYm.get(shiftYm(ym, -1));
    const m2 = byYm.get(shiftYm(ym, -2));
    if (!m0 || !m1 || !m2) return null;
    return m0.res_units + m1.res_units + m2.res_units;
  };
  const prevYearYm = (ym: string): string => shiftYm(ym, -12);

  const roll3YoyOf = (ym: string): number | null => {
    const cur = roll3Sum(ym);
    const prev = roll3Sum(prevYearYm(ym));
    if (cur === null || prev === null || prev <= 0) return null;
    return Number((((cur - prev) / prev) * 100).toFixed(1));
  };

  // 先在完整有序序列上完成春节 1–2 月合并，再按自然月跨度截取，避免窗口起于 2 月时漏合并
  const allBuckets: Array<ZjjVolumeBucket & { ym: string }> = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const cur = sorted[i];
    if (mode === 'cny' && cur.ym.endsWith('-01')) {
      const febYm = `${cur.ym.slice(0, 4)}-02`;
      const feb = byYm.get(febYm);
      if (feb) {
        const sumUnits = cur.res_units + feb.res_units;
        const sumResArea = cur.res_area_wan_sqm + feb.res_area_wan_sqm;
        const sumTotal =
          cur.total_area_wan_sqm != null && feb.total_area_wan_sqm != null
            ? Number(((cur.total_area_wan_sqm + feb.total_area_wan_sqm) / 2).toFixed(2))
            : null;
        allBuckets.push({
          ym: febYm,
          label: `${cur.ym}~02`,
          resUnits: Math.round(sumUnits / 2),
          sumUnits,
          resArea: Number((sumResArea / 2).toFixed(2)),
          totalArea: sumTotal,
          avgSqm: sumUnits > 0 ? Number(((sumResArea * 10000) / sumUnits).toFixed(2)) : 0,
          roll3Yoy: roll3YoyOf(febYm),
          lpr5y: lprByYm.get(febYm) ?? lprByYm.get(cur.ym) ?? null,
          publishedDate: feb.published_date,
        });
        if (sorted[i + 1]?.ym === febYm) i += 1;
        continue;
      }
    }
    allBuckets.push({
      ym: cur.ym,
      label: cur.ym,
      resUnits: cur.res_units,
      sumUnits: null,
      resArea: cur.res_area_wan_sqm,
      totalArea: cur.total_area_wan_sqm,
      avgSqm: cur.res_units > 0 ? Number(((cur.res_area_wan_sqm * 10000) / cur.res_units).toFixed(2)) : 0,
      roll3Yoy: roll3YoyOf(cur.ym),
      lpr5y: lprByYm.get(cur.ym) ?? null,
      publishedDate: cur.published_date,
    });
  }
  return sliceByTimeSpan(allBuckets, span).map(({ ym: _ym, ...bucket }) => bucket);
}

/** 按季度或月度聚合西安住宅用地成交面积与加权平均楼面价。 */
export function buildLandBuckets(
  deals: readonly XianLandDealRow[],
  district: string,
  period: LandPeriodOption
): { buckets: LandBucket[]; filtered: XianLandDealRow[]; totalMu: number; totalYi: number; overallFloorPrice: number | null } {
  const filtered = deals.filter((d) => !district || d.district === district);
  const keyOf = (ym: string): string =>
    period === 'quarter'
      ? `${ym.slice(0, 4)}-Q${Math.floor((Number(ym.slice(5, 7)) - 1) / 3) + 1}`
      : ym;

  const allKeys = Array.from(new Set(deals.map((d) => keyOf(d.ym)))).sort();
  const buckets: LandBucket[] = allKeys.map((label) => {
    const items = filtered.filter((d) => keyOf(d.ym) === label);
    const areaMu = Number(items.reduce((s, x) => s + x.area_mu, 0).toFixed(1));
    const dealPriceYi = Number((items.reduce((s, x) => s + x.deal_price_wan, 0) / 10000).toFixed(2));
    const fpItems = items.filter(
      (x): x is XianLandDealRow & { max_gfa_sqm: number; floor_price_yuan: number } =>
        x.floor_price_yuan !== null && x.max_gfa_sqm !== null && x.max_gfa_sqm > 0
    );
    const gfaSum = fpItems.reduce((s, x) => s + x.max_gfa_sqm, 0);
    const weightedFloorPrice =
      gfaSum > 0
        ? Math.round(fpItems.reduce((s, x) => s + x.deal_price_wan * 10000, 0) / gfaSum)
        : null;
    return { label, count: items.length, areaMu, dealPriceYi, weightedFloorPrice };
  });

  const totalMu = Number(filtered.reduce((s, x) => s + x.area_mu, 0).toFixed(1));
  const totalYi = Number((filtered.reduce((s, x) => s + x.deal_price_wan, 0) / 10000).toFixed(1));
  const fpAll = filtered.filter(
    (x): x is XianLandDealRow & { max_gfa_sqm: number; floor_price_yuan: number } =>
      x.floor_price_yuan !== null && x.max_gfa_sqm !== null && x.max_gfa_sqm > 0
  );
  const allGfa = fpAll.reduce((s, x) => s + x.max_gfa_sqm, 0);
  const overallFloorPrice =
    allGfa > 0
      ? Math.round(fpAll.reduce((s, x) => s + x.deal_price_wan * 10000, 0) / allGfa)
      : null;

  return { buckets, filtered, totalMu, totalYi, overallFloorPrice };
}

/** 筛选小区成交记录并按自然月与小区聚合面积加权均价折线序列。 */
export function buildCommunityMonthlyTrend(
  deals: readonly CommunityDealRow[],
  sizeRange: CommunitySizeOption,
  estate: string,
  month: string
): CommunityMonthlyTrendResult {
  const rows = deals
    .filter(
      d =>
        (sizeRange === 'all' ||
          (sizeRange === 'exact'
            ? d.area_sqm >= 133 && d.area_sqm <= 134
            : d.area_sqm >= 125 && d.area_sqm <= 144)) &&
        (!estate || d.community_name === estate) &&
        (!month || d.ym === month)
    )
    .sort((a, b) => b.deal_date.localeCompare(a.deal_date));

  const priority = Object.keys(COMMUNITY_COLORS);
  const activeEstates = Array.from(new Set(rows.map(r => r.community_name))).sort((a, b) => {
    const ia = priority.indexOf(a);
    const ib = priority.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.localeCompare(b, 'zh-CN');
  });

  const allMonths = Array.from(new Set(deals.map(d => d.ym))).sort();
  const yms = month ? [month] : allMonths;

  const accum = new Map<string, Map<string, { area: number; amount: number; count: number }>>();
  for (const r of rows) {
    if (!Number.isFinite(r.area_sqm) || r.area_sqm <= 0 || !Number.isFinite(r.unit_price_yuan) || r.unit_price_yuan <= 0) {
      continue;
    }
    let monthMap = accum.get(r.ym);
    if (!monthMap) {
      monthMap = new Map();
      accum.set(r.ym, monthMap);
    }
    const prev = monthMap.get(r.community_name);
    const amount = r.unit_price_yuan * r.area_sqm;
    if (prev) {
      prev.area += r.area_sqm;
      prev.amount += amount;
      prev.count += 1;
    } else {
      monthMap.set(r.community_name, { area: r.area_sqm, amount, count: 1 });
    }
  }

  const statsByYm: Record<string, Record<string, CommunityMonthlyCell>> = {};
  const series = yms.map(ym => {
    const entry: Record<string, string | number | null> = { ym };
    const monthMap = accum.get(ym);
    const monthStats: Record<string, CommunityMonthlyCell> = {};
    for (const name of activeEstates) {
      const cell = monthMap?.get(name);
      if (cell && cell.area > 0) {
        const avgUnitPriceYuan = Math.round(cell.amount / cell.area);
        entry[name] = avgUnitPriceYuan;
        monthStats[name] = { avgUnitPriceYuan, dealCount: cell.count };
      } else {
        entry[name] = null;
      }
    }
    statsByYm[ym] = monthStats;
    return entry;
  });

  return { rows, series, statsByYm, activeEstates };
}
