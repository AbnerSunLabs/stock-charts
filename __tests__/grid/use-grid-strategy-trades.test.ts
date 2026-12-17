/**
 * @jest-environment jsdom
 */
import { createElement, useEffect, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  useGridStrategyTrades,
  type UseGridStrategyTradesOptions,
} from '@/hooks/use-grid-strategy-trades';
import { deferred } from './deferred';
import type { GridStrategyTradeRepository } from '@/lib/supabase/grid-strategy-trade-repository';
import type { GridStrategyTrade } from '@/types/grid-strategy-trade';

type TradesApi = ReturnType<typeof useGridStrategyTrades>;

function trade(id: string): GridStrategyTrade {
  return {
    id,
    strategyId: 's1',
    levelKey: 'L1',
    side: 'buy',
    price: 1,
    qty: 100,
    tradeDate: '2026-11-01',
    createdAt: '2026-11-01T00:00:00.000Z',
  };
}


describe('useGridStrategyTrades 用户身份与在途请求', () => {
  let container: HTMLDivElement;
  let root: Root;
  let latest: TradesApi | null;
  let list: jest.Mock;
  let create: jest.Mock;
  let update: jest.Mock;
  let remove: jest.Mock;
  let enabled: boolean;
  let userId: string | null;
  // 仓储对象在整个用例内保持同一个引用（页面里同样由 useMemo 固定）：
  // 引用一变 hook 就会重新加载，测试里跟着重渲染会变成死循环
  let repository: GridStrategyTradeRepository;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
  });

  beforeEach(() => {
    latest = null;
    list = jest.fn();
    create = jest.fn();
    update = jest.fn();
    remove = jest.fn();
    enabled = true;
    userId = 'user-1';
    repository = {
      list,
      create,
      update,
      delete: remove,
    } as unknown as GridStrategyTradeRepository;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  function Harness() {
    const options: UseGridStrategyTradesOptions = {
      enabled,
      userId,
      repository,
    };
    const api = useGridStrategyTrades(options);
    useEffect(() => {
      latest = api;
    });
    return null;
  }

  async function render() {
    await act(async () => {
      root.render(createElement(Harness));
    });
  }

  it('在途刷新期间登出：结果不回填，现役状态清干净', async () => {
    const pending = deferred<GridStrategyTrade[]>();
    list.mockReturnValue(pending.promise);
    await render();
    expect(latest!.loading).toBe(true);

    // 登出：enabled 翻 false、userId 置 null
    enabled = false;
    userId = null;
    await render();
    expect(latest!.loading).toBe(false);
    expect(latest!.trades).toEqual([]);

    // 在途响应晚到：不回填旧账号数据
    await act(async () => {
      pending.resolve([trade('old-1')]);
      await Promise.resolve();
    });
    expect(latest!.trades).toEqual([]);
    expect(latest!.loading).toBe(false);
  });

  it('在途刷新期间换账号（enabled 恒真）：旧账号响应作废，改为加载新账号', async () => {
    const stale = deferred<GridStrategyTrade[]>();
    const fresh = deferred<GridStrategyTrade[]>();
    list.mockReturnValueOnce(stale.promise).mockReturnValueOnce(fresh.promise);
    await render();

    userId = 'user-2';
    await render();
    expect(list).toHaveBeenCalledTimes(2);
    expect(latest!.trades).toEqual([]);
    expect(latest!.loading).toBe(true);

    // 旧账号响应晚到：不回填
    await act(async () => {
      stale.resolve([trade('old-1')]);
      await Promise.resolve();
    });
    expect(latest!.trades).toEqual([]);

    await act(async () => {
      fresh.resolve([trade('new-1')]);
      await Promise.resolve();
    });
    expect(latest!.trades.map(t => t.id)).toEqual(['new-1']);
    expect(latest!.loading).toBe(false);
  });

  it('换账号后自动加载新账号的流水', async () => {
    list.mockResolvedValue([trade('t1')]);
    await render();
    expect(latest!.trades.map(t => t.id)).toEqual(['t1']);

    list.mockResolvedValue([trade('t2')]);
    userId = 'user-2';
    await render();
    expect(list).toHaveBeenCalledTimes(2);
    expect(latest!.trades.map(t => t.id)).toEqual(['t2']);
  });

  it('在途记账期间登出：创建结果不写回已清空的流水', async () => {
    list.mockResolvedValue([trade('t1')]);
    await render();
    expect(latest!.trades.map(t => t.id)).toEqual(['t1']);

    const pendingCreate = deferred<GridStrategyTrade>();
    create.mockReturnValue(pendingCreate.promise);
    let created: GridStrategyTrade | undefined;
    await act(async () => {
      latest!.createTrade({
        strategyId: 's1',
        levelKey: 'L1',
        side: 'buy',
        price: 1,
        qty: 100,
        tradeDate: '2026-11-01',
      }).then(v => {
        created = v;
      });
    });

    // 等待期间登出
    enabled = false;
    userId = null;
    await render();
    expect(latest!.trades).toEqual([]);

    await act(async () => {
      pendingCreate.resolve(trade('created-1'));
      await Promise.resolve();
    });
    // 创建本身完成（调用方拿到结果），但不写回已清空的现役状态
    expect(created?.id).toBe('created-1');
    expect(latest!.trades).toEqual([]);
  });

  it('在途记账期间发生一次刷新：新流水仍写回（刷新不让记账结果被丢弃）', async () => {
    list.mockResolvedValue([]);
    await render();

    const pendingCreate = deferred<GridStrategyTrade>();
    create.mockReturnValue(pendingCreate.promise);
    await act(async () => {
      void latest!.createTrade({
        strategyId: 's1',
        levelKey: 'L1',
        side: 'buy',
        price: 1,
        qty: 100,
        tradeDate: '2026-11-01',
      });
    });

    // 记账还在路上时界面刷新了一次：服务端此时还没记下这笔，列表里没有它
    await act(async () => {
      await latest!.refresh();
    });
    expect(latest!.trades).toEqual([]);

    await act(async () => {
      pendingCreate.resolve(trade('created-1'));
      await Promise.resolve();
    });
    expect(latest!.trades.map(t => t.id)).toEqual(['created-1']);
  });

  it('在途时重复删除同一条流水，只发一个请求', async () => {
    list.mockResolvedValue([]);
    const gate = deferred<void>();
    remove.mockReturnValue(gate.promise);
    await render();
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = latest!.deleteTrade('t1');
      second = latest!.deleteTrade('t1');
    });
    expect(remove).toHaveBeenCalledTimes(1);
    await act(async () => {
      gate.resolve();
      await Promise.all([first, second]);
    });
    // 请求结束后同一键可以再次发起
    remove.mockResolvedValue(undefined);
    await act(async () => {
      await latest!.deleteTrade('t1');
    });
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it('刷新失败保留上次数据与错误提示', async () => {
    list.mockResolvedValueOnce([trade('t1')]);
    await render();
    expect(latest!.trades.map(t => t.id)).toEqual(['t1']);

    list.mockRejectedValue(new Error('flaky'));
    await act(async () => {
      await latest!.refresh();
    });
    expect(latest!.trades.map(t => t.id)).toEqual(['t1']);
    expect(latest!.fetched).toBe(true);
    // 纯英文底层报错走 describeError 收口为中文兜底，不直接透出给用户
    expect(latest!.error).toBe('加载流水失败');
    expect(latest!.loading).toBe(false);
    expect(latest!.fetched).toBe(true);
  });

  it('首次刷新失败不算已确认，空列表不冒充还没有流水', async () => {
    list.mockRejectedValue(new Error('down'));
    await render();
    expect(latest!.fetched).toBe(false);
    expect(latest!.trades).toEqual([]);
    expect(latest!.error).toBe('加载流水失败');
  });

  it('更新流水成功后原地替换该笔记录', async () => {
    list.mockResolvedValue([trade('t1'), trade('t2')]);
    await render();

    const edited = { ...trade('t1'), price: 1.25, qty: 500, tradeDate: '2026-11-05' };
    update.mockResolvedValue(edited);
    await act(async () => {
      await latest!.updateTrade('t1', {
        price: 1.25,
        qty: 500,
        tradeDate: '2026-11-05',
      });
    });

    expect(update).toHaveBeenCalledWith('t1', {
      price: 1.25,
      qty: 500,
      tradeDate: '2026-11-05',
    });
    expect(latest!.trades).toEqual([edited, trade('t2')]);
  });

  it('在途更新期间登出：旧账号更新结果不写回已清空状态', async () => {
    list.mockResolvedValue([trade('t1')]);
    await render();

    const pendingUpdate = deferred<GridStrategyTrade>();
    update.mockReturnValue(pendingUpdate.promise);
    let updated: GridStrategyTrade | undefined;
    await act(async () => {
      latest!
        .updateTrade('t1', { price: 1.5, qty: 200, tradeDate: '2026-11-02' })
        .then(v => {
          updated = v;
        });
    });

    enabled = false;
    userId = null;
    await render();
    expect(latest!.trades).toEqual([]);

    await act(async () => {
      pendingUpdate.resolve({ ...trade('t1'), price: 1.5, qty: 200 });
      await Promise.resolve();
    });
    expect(updated?.qty).toBe(200);
    expect(latest!.trades).toEqual([]);
  });
});
