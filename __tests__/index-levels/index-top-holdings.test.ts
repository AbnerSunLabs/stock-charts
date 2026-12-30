import {
  hasIndexHoldings,
  INDEX_HOLDINGS_CODES,
  tidySecurityName,
  toIndexTopHoldings,
  type IndexTopHoldingRow,
} from '@/lib/market/index-top-holdings';
import { INDEX_WATCHES } from '@/lib/index-levels/catalog';
import { csindexSymbol } from '@/lib/index-levels/pe-series';

/** 中证500 在 2026-12-03 的十大权重，取自中证官网的真实回包。 */
const CSI_ROWS: IndexTopHoldingRow[] = [
  { as_of_date: '2026-12-03', holding_rank: 1, security_code: '300604', security_name: '长川科技', weight_pct: 1.26, precise_weight: 1.2639076885104237, industry_name: '半导体', source: 'csindex' },
  { as_of_date: '2026-12-03', holding_rank: 2, security_code: '688120', security_name: '华海清科', weight_pct: 1.1, precise_weight: 1.1019799891161228, industry_name: '半导体', source: 'csindex' },
  { as_of_date: '2026-12-03', holding_rank: 3, security_code: '688347', security_name: '华虹宏力', weight_pct: 1.09, precise_weight: 1.0894034812887083, industry_name: '半导体', source: 'csindex' },
  { as_of_date: '2026-12-03', holding_rank: 4, security_code: '688498', security_name: '源杰科技', weight_pct: 0.99, precise_weight: 0.9862892230828512, industry_name: '电子', source: 'csindex' },
  { as_of_date: '2026-12-03', holding_rank: 5, security_code: '688361', security_name: '中科飞测', weight_pct: 0.85, precise_weight: 0.8543799291378101, industry_name: '半导体', source: 'csindex' },
  { as_of_date: '2026-12-03', holding_rank: 6, security_code: '600988', security_name: '赤峰黄金', weight_pct: 0.76, precise_weight: 0.7581877290310125, industry_name: '有色金属', source: 'csindex' },
  { as_of_date: '2026-12-03', holding_rank: 7, security_code: '002281', security_name: '光迅科技', weight_pct: 0.72, precise_weight: 0.7221119941636689, industry_name: '通信设备及技术服务', source: 'csindex' },
  { as_of_date: '2026-12-03', holding_rank: 8, security_code: '002436', security_name: '兴森科技', weight_pct: 0.7, precise_weight: 0.7015039661153772, industry_name: '电子', source: 'csindex' },
  { as_of_date: '2026-12-03', holding_rank: 9, security_code: '300054', security_name: '鼎龙股份', weight_pct: 0.62, precise_weight: 0.6224309111545597, industry_name: '商业服务与用品', source: 'csindex' },
  { as_of_date: '2026-12-03', holding_rank: 10, security_code: '300857', security_name: '协创数据', weight_pct: 0.62, precise_weight: 0.6150649795598967, industry_name: '电子', source: 'csindex' },
];

/** 创业板R 同一天的十大权重，取自国证官网的真实回包；国证只有两位小数、没有未取整的权重。 */
const CNI_ROWS: IndexTopHoldingRow[] = (
  [
    ['300750', '宁德时代', 12.87, '工业'],
    ['300308', '中际旭创', 9.76, '电信业务'],
    ['300502', '新易盛', 6.21, '电信业务'],
    ['300059', '东方财富', 5.5, '金融'],
    ['300124', '汇川技术', 2.55, '工业'],
    ['300274', '阳光电源', 2.52, '工业'],
    ['300604', '长川科技', 2.51, '信息技术'],
    ['300760', '迈瑞医疗', 2.51, '医药卫生'],
    ['300408', '三环集团', 2.31, '信息技术'],
    ['300394', '天孚通信', 2.3, '电信业务'],
  ] as const
).map(([code, name, weight, industry], index) => ({
  as_of_date: '2026-12-03',
  holding_rank: String(index + 1),
  security_code: code,
  security_name: name,
  weight_pct: String(weight),
  industry_name: industry,
  source: 'cnindex',
}));

const patchRow = (rows: IndexTopHoldingRow[], rank: number, patch: Partial<IndexTopHoldingRow>) =>
  rows.map((row) => (row.holding_rank === rank || row.holding_rank === String(rank) ? { ...row, ...patch } : row));

describe('tidySecurityName', () => {
  it('去掉交易所简称里用来对齐的空格', () => {
    expect(tidySecurityName('五 粮 液')).toBe('五粮液');
    expect(tidySecurityName('金山办公')).toBe('金山办公');
    expect(tidySecurityName('  中国平安 ')).toBe('中国平安');
  });
});

describe('toIndexTopHoldings', () => {
  it('中证的十行：按名次排好，前十合计用未取整的权重相加，和官网的合计一致', () => {
    const holdings = toIndexTopHoldings(CSI_ROWS, '000905.SH');

    expect(holdings?.indexCode).toBe('000905.SH');
    expect(holdings?.source).toBe('csindex');
    expect(holdings?.asOf).toBe('2026-12-03');
    // 十条公布的权重直接相加是 8.71；官网给的合计是 8.72
    expect(holdings?.top10Sum).toBe(8.72);
    expect(holdings?.items.map((item) => item.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(holdings?.items[0]).toEqual({
      rank: 1,
      code: '300604',
      name: '长川科技',
      weight: 1.26,
      industry: '半导体',
    });
  });

  it('国证的十行：名次和权重是字符串也能读，没有未取整权重时合计按公布值相加', () => {
    const holdings = toIndexTopHoldings(CNI_ROWS, '399606.SZ');

    expect(holdings?.source).toBe('cnindex');
    expect(holdings?.top10Sum).toBe(49.04);
    expect(holdings?.items[0]).toMatchObject({ rank: 1, code: '300750', name: '宁德时代', weight: 12.87 });
  });

  it('未取整的权重不合规时合计退回用公布的权重相加', () => {
    const broken = CSI_ROWS.map((row, index) =>
      index === 0 ? { ...row, precise_weight: 126.39 } : row
    );

    // 公布的权重直接相加是 8.71
    expect(toIndexTopHoldings(broken, '000905.SH')?.top10Sum).toBe(8.71);
  });

  it('十行里名次乱了会按名次重新排好', () => {
    const shuffled = [...CSI_ROWS].reverse();
    const holdings = toIndexTopHoldings(shuffled, '000905.SH');

    expect(holdings?.items.map((item) => item.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(holdings?.items[9].name).toBe('协创数据');
  });

  it('最新一个数据日凑不齐十条、被前一天的行补足到十行时，按没有数据处理', () => {
    // 接口按「数据日倒序、名次正序」取十行：最新一天只写了八行时，剩下两行会来自前一天
    const rows = [...CSI_ROWS.slice(0, 8), ...CSI_ROWS.slice(8).map((row) => ({ ...row, as_of_date: '2026-12-02' }))];

    expect(rows).toHaveLength(10);
    expect(toIndexTopHoldings(rows, '000905.SH')).toBeNull();
  });

  it('只认第一行的数据日，别的数据日混进来不参与', () => {
    const stale: IndexTopHoldingRow = { ...CSI_ROWS[0], as_of_date: '2026-12-02' };
    const holdings = toIndexTopHoldings([...CSI_ROWS, stale], '000905.SH');

    expect(holdings?.top10Sum).toBe(8.72);
    expect(holdings?.asOf).toBe('2026-12-03');
  });

  it.each([
    ['一行都没有', []],
    ['不足十行', CSI_ROWS.slice(0, 9)],
    ['名次重复', patchRow(CSI_ROWS, 10, { holding_rank: 9 })],
    ['缺一个名次', patchRow(CSI_ROWS, 10, { holding_rank: 11 })],
    ['权重是 0', patchRow(CSI_ROWS, 3, { weight_pct: 0 })],
    ['权重超过 100', patchRow(CSI_ROWS, 3, { weight_pct: 120 })],
    ['权重读不出数', patchRow(CSI_ROWS, 3, { weight_pct: '--' })],
    ['没有证券代码', patchRow(CSI_ROWS, 3, { security_code: '' })],
    ['没有证券简称', patchRow(CSI_ROWS, 3, { security_name: '  ' })],
    ['数据日不合规', CSI_ROWS.map((row) => ({ ...row, as_of_date: '20261203' }))],
    ['来源不认识', CSI_ROWS.map((row) => ({ ...row, source: 'wind' }))],
    ['十条各占 11%、合计 110%', CSI_ROWS.map((row) => ({ ...row, weight_pct: 11, precise_weight: 11 }))],
    ['同一天混进别家来源的行', patchRow(CSI_ROWS, 10, { source: 'cnindex' })],
    ['同一只证券占了两个名次', patchRow(CSI_ROWS, 2, { security_code: '300604', security_name: '长川科技' })],
    ['未取整权重和公布值不是同一个数', CSI_ROWS.map((row) => ({ ...row, weight_pct: 10, precise_weight: 0.1 }))],
  ])('%s时当作没有数据', (_label, rows) => {
    expect(toIndexTopHoldings(rows, '000905.SH')).toBeNull();
  });

  it('十条两位小数的权重相加正好是 100.05%（在舍入容差里）仍然接受，不被小数运算的误差误拒', () => {
    // 十进制相加是 100.05，二进制浮点相加会得到 100.05000000000001
    const weights = [25.43, 14.53, 13.29, 12.42, 11.15, 8.19, 7.32, 4.35, 2.25, 1.12];
    const full = CSI_ROWS.map((row, index) => ({
      ...row,
      weight_pct: weights[index],
      precise_weight: undefined,
    }));

    expect(weights.reduce((sum, weight) => sum + weight, 0)).toBeGreaterThan(100.05);
    expect(toIndexTopHoldings(full, '000905.SH')?.top10Sum).toBe(100.05);
  });

  it('画在标签上的公布权重合计超过 100% 时也当作没有数据，哪怕未取整的权重合计没超', () => {
    // 标签会各写 11%，合计却写 90%：两个口径都要查
    const shown = CSI_ROWS.map((row) => ({ ...row, weight_pct: 11, precise_weight: 9 }));

    expect(toIndexTopHoldings(shown, '000905.SH')).toBeNull();
  });

  it('十条完整的主来源之外又多出一行同日异源的，整份当作没有数据', () => {
    const mixed: IndexTopHoldingRow = { ...CSI_ROWS[0], holding_rank: 11, source: 'cnindex' };

    expect(toIndexTopHoldings([...CSI_ROWS, mixed], '000905.SH')).toBeNull();
  });
});

describe('持仓名单', () => {
  // 成分相同、只留一只的：左边不在名单里，由右边那只代表。再添一对时定时任务仓库的名单也要同步
  const SAME_CONSTITUENTS: ReadonlyMap<string, string> = new Map([['399006.SZ', '399606.SZ']]);

  it('名单里的指数都在跟踪名单里，不会留下早已不跟踪的代码', () => {
    const watched = new Set(INDEX_WATCHES.map((item) => item.code));
    INDEX_HOLDINGS_CODES.forEach((code) => expect(watched.has(code)).toBe(true));
  });

  it('跟踪名单里带沪深、中证后缀的指数都在持仓名单里：新加一只 A 股指数时必须一并决定它的持仓怎么同步', () => {
    const ashare = INDEX_WATCHES.map((item) => item.code).filter((code) => csindexSymbol(code) != null);
    expect(ashare.length).toBeGreaterThan(0);
    for (const code of ashare) {
      const twin = SAME_CONSTITUENTS.get(code);
      if (twin) {
        // 不在名单里的那一只，替它的那只必须在名单里
        expect(hasIndexHoldings(twin)).toBe(true);
        continue;
      }
      expect(hasIndexHoldings(code)).toBe(true);
    }
  });

  it('恒生、恒生医疗、美元兑人民币、创业板指不在名单里，且标普500已从跟踪名单移除', () => {
    ['HSI.HI', 'HSHCI.HI', 'USDCNH.OTH', ...Array.from(SAME_CONSTITUENTS.keys())].forEach((code) => {
      expect(hasIndexHoldings(code)).toBe(false);
    });
    expect(INDEX_WATCHES.some((item) => item.code === 'SPX.OTH')).toBe(false);
  });
});
