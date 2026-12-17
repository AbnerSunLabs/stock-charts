import type { SupabaseClient } from '@supabase/supabase-js';
import { GridStrategyTradeRepository } from '@/lib/supabase/grid-strategy-trade-repository';

type QueryResult = {
  data: unknown;
  error: { code?: string; message: string } | null;
};

function createQueryBuilder(result: QueryResult) {
  const builder: Record<string, jest.Mock> & {
    then?: typeof Promise.prototype.then;
  } = {};
  const methods = [
    'select',
    'eq',
    'order',
    'insert',
    'update',
    'delete',
    'single',
    'maybeSingle',
  ] as const;

  for (const method of methods) {
    builder[method] = jest.fn(() => builder);
  }

  builder.then = (onfulfilled, onrejected) =>
    Promise.resolve(result).then(onfulfilled, onrejected);

  return builder;
}

function createSequenceClient(results: QueryResult[]) {
  const builders = results.map(r => createQueryBuilder(r));
  let idx = 0;
  const from = jest.fn(() => {
    const next = builders[idx];
    idx += 1;
    if (!next) {
      throw new Error(`未预期的第 ${idx} 次数据库调用`);
    }
    return next;
  });
  const client = {
    auth: {
      getUser: jest.fn().mockResolvedValue({
        data: { user: { id: 'user-1' } },
        error: null,
      }),
    },
    from,
  } as unknown as SupabaseClient;

  return { client, from, builders };
}

function tradeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'trade-1',
    user_id: 'user-1',
    strategy_id: 'strategy-1',
    level_key: '小网-0-0',
    side: 'buy',
    price: 0.85,
    qty: 3000,
    trade_date: '2026-10-01',
    created_at: '2026-10-01T08:00:00.000Z',
    ...overrides,
  };
}

describe('GridStrategyTradeRepository.update', () => {
  it('校验通过后仅更新成交价、股数与成交日并返回解析后的流水', async () => {
    const buyRow = tradeRow({ id: 't1', side: 'buy', price: 0.85, qty: 3000 });
    const sellRow = tradeRow({
      id: 't2',
      side: 'sell',
      price: 0.92,
      qty: 2800,
      trade_date: '2026-10-10',
      created_at: '2026-10-10T08:00:00.000Z',
    });
    const updatedRow = {
      ...buyRow,
      price: 0.835,
      qty: 5000,
      trade_date: '2026-10-02',
    };
    const { client, builders } = createSequenceClient([
      { data: buyRow, error: null },
      { data: [sellRow, buyRow], error: null },
      { data: updatedRow, error: null },
    ]);

    const repo = new GridStrategyTradeRepository(client);
    const result = await repo.update('t1', {
      price: 0.835,
      qty: 5000,
      tradeDate: '2026-10-02',
    });

    expect(builders[2].update).toHaveBeenCalledWith({
      price: 0.835,
      qty: 5000,
      trade_date: '2026-10-02',
    });
    expect(builders[2].eq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(builders[2].eq).toHaveBeenCalledWith('id', 't1');
    expect(result).toEqual({
      id: 't1',
      strategyId: 'strategy-1',
      levelKey: '小网-0-0',
      side: 'buy',
      price: 0.835,
      qty: 5000,
      tradeDate: '2026-10-02',
      createdAt: '2026-10-01T08:00:00.000Z',
    });
  });

  it('编辑历史买入导致后续卖超时拦截，不写入数据库', async () => {
    const buyRow = tradeRow({ id: 't1', side: 'buy', qty: 3000 });
    const sellRow = tradeRow({
      id: 't2',
      side: 'sell',
      qty: 2800,
      created_at: '2026-10-10T08:00:00.000Z',
    });
    const { client, from } = createSequenceClient([
      { data: buyRow, error: null },
      { data: [sellRow, buyRow], error: null },
    ]);

    const repo = new GridStrategyTradeRepository(client);
    await expect(
      repo.update('t1', { price: 0.85, qty: 2700, tradeDate: '2026-10-01' })
    ).rejects.toThrow(/不能少于 2800/);
    expect(from).toHaveBeenCalledTimes(2);
  });

  it('编辑卖出超过可卖上限时拦截，不写入数据库', async () => {
    const buyRow = tradeRow({ id: 't1', side: 'buy', qty: 3000 });
    const sellRow = tradeRow({
      id: 't2',
      side: 'sell',
      qty: 2800,
      created_at: '2026-10-10T08:00:00.000Z',
    });
    const { client, from } = createSequenceClient([
      { data: sellRow, error: null },
      { data: [sellRow, buyRow], error: null },
    ]);

    const repo = new GridStrategyTradeRepository(client);
    await expect(
      repo.update('t2', { price: 0.92, qty: 3100, tradeDate: '2026-10-10' })
    ).rejects.toThrow(/可卖上限 3000/);
    expect(from).toHaveBeenCalledTimes(2);
  });

  it('拒绝非法输入且不查询数据库', async () => {
    const { client, from } = createSequenceClient([]);
    const repo = new GridStrategyTradeRepository(client);

    await expect(
      repo.update('t1', { price: 0, qty: 100, tradeDate: '2026-10-01' })
    ).rejects.toThrow(/成交价无效/);
    await expect(
      repo.update('t1', { price: 1, qty: 1.5, tradeDate: '2026-10-01' })
    ).rejects.toThrow(/正整数/);
    await expect(
      repo.update('t1', { price: 1, qty: 100, tradeDate: 'bad-date' })
    ).rejects.toThrow(/成交日期无效/);
    expect(from).not.toHaveBeenCalled();
  });

  it('流水不存在时抛无权访问错误', async () => {
    const { client } = createSequenceClient([{ data: null, error: null }]);
    const repo = new GridStrategyTradeRepository(client);

    await expect(
      repo.update('missing', { price: 1, qty: 100, tradeDate: '2026-10-01' })
    ).rejects.toThrow(/流水不存在或无权访问/);
  });
});
