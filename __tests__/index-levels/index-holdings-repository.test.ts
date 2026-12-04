import type { SupabaseClient } from '@supabase/supabase-js';

import { fetchLatestIndexTopHoldings } from '@/lib/supabase/index-holdings-repository';

const FIRST_ROW = {
  as_of_date: '2026-12-03',
  holding_rank: 1,
  security_code: '300604',
  security_name: '长川科技',
  weight_pct: 1.26,
  precise_weight: 1.2639,
  industry_name: '半导体',
  source: 'csindex',
};

/** 造一个只会记调用、最后给出固定回包的查询链。 */
function mockClient(result: { data?: unknown; error?: unknown }) {
  const steps = { from: jest.fn(), select: jest.fn(), eq: jest.fn(), order: jest.fn(), limit: jest.fn() };
  const chain = { select: steps.select, eq: steps.eq, order: steps.order, limit: steps.limit };
  steps.from.mockReturnValue(chain);
  steps.select.mockReturnValue(chain);
  steps.eq.mockReturnValue(chain);
  steps.order.mockReturnValue(chain);
  steps.limit.mockResolvedValue(result);
  return { client: { from: steps.from } as unknown as SupabaseClient, steps };
}

const tenRows = () =>
  Array.from({ length: 10 }, (_, index) => ({
    ...FIRST_ROW,
    holding_rank: index + 1,
    security_code: `60000${index}`,
    security_name: `股票${index + 1}`,
  }));

describe('fetchLatestIndexTopHoldings', () => {
  it('按数据日倒序、名次正序取这只指数最新的十行，交给行映射', async () => {
    const { client, steps } = mockClient({ data: tenRows(), error: null });

    const holdings = await fetchLatestIndexTopHoldings(client, '000905.SH');

    expect(steps.from).toHaveBeenCalledWith('index_top_holdings');
    expect(steps.select).toHaveBeenCalledWith(
      'as_of_date, holding_rank, security_code, security_name, weight_pct, precise_weight, industry_name, source'
    );
    expect(steps.eq).toHaveBeenCalledWith('index_code', '000905.SH');
    expect(steps.order).toHaveBeenNthCalledWith(1, 'as_of_date', { ascending: false });
    expect(steps.order).toHaveBeenNthCalledWith(2, 'holding_rank', { ascending: true });
    expect(steps.limit).toHaveBeenCalledWith(10);
    expect(holdings?.asOf).toBe('2026-12-03');
    expect(holdings?.items.map((item) => item.name)).toEqual(
      tenRows().map((row) => row.security_name)
    );
    // 行里的列名是表里的 industry_name，到领域对象里叫 industry
    expect(holdings?.items[0].industry).toBe('半导体');
  });

  it('这只指数还没有行时返回 null', async () => {
    const { client } = mockClient({ data: [], error: null });

    await expect(fetchLatestIndexTopHoldings(client, 'HSI.HI')).resolves.toBeNull();
  });

  it('最新一个数据日凑不齐十条时按没有数据处理', async () => {
    const { client } = mockClient({ data: tenRows().slice(0, 9), error: null });

    await expect(fetchLatestIndexTopHoldings(client, '000905.SH')).resolves.toBeNull();
  });

  it('查询出错（比如表还没建好）时原样抛出，由页面给出重试', async () => {
    const error = { code: 'PGRST205', message: 'could not find the table' };
    const { client } = mockClient({ data: null, error });

    await expect(fetchLatestIndexTopHoldings(client, '000905.SH')).rejects.toEqual(error);
  });
});
