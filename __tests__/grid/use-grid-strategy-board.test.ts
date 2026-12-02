/**
 * @jest-environment jsdom
 */
import { createElement, useEffect, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  useGridStrategyBoard,
  type UseGridStrategyBoardResult,
} from '@/hooks/use-grid-strategy-board';
import { deferred } from './deferred';

interface StubStrategy {
  id: string;
}


describe('useGridStrategyBoard 策略列表加载状态轨迹', () => {
  let container: HTMLDivElement;
  let root: Root;
  let latest: UseGridStrategyBoardResult<StubStrategy>;
  let listAll: jest.Mock;
  let onListError: jest.Mock;
  let userId: string | null;
  // 策略仓储对象在整个用例内保持同一个引用（页面里同样由 useMemo 固定）
  let repository: { listAll: () => Promise<StubStrategy[]> };

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
  });

  beforeEach(() => {
    latest = null as unknown as UseGridStrategyBoardResult<StubStrategy>;
    listAll = jest.fn();
    onListError = jest.fn();
    userId = 'user-1';
    repository = { listAll: listAll as unknown as () => Promise<StubStrategy[]> };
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
    const api = useGridStrategyBoard<StubStrategy>({
      userId,
      repository,
      onListError,
    });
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

  it('首次成功：写入列表、boardFetched 置位、loading 先升后降', async () => {
    const rows: StubStrategy[] = [{ id: 'a' }, { id: 'b' }];
    const pending = deferred<StubStrategy[]>();
    listAll.mockReturnValue(pending.promise);

    await render();
    await act(async () => {
      void latest.refreshBoardStrategies();
    });
    expect(latest.boardLoading).toBe(true);
    expect(latest.boardFetched).toBe(false);

    await act(async () => {
      pending.resolve(rows);
      await Promise.resolve();
    });
    expect(latest.boardLoading).toBe(false);
    expect(latest.boardFetched).toBe(true);
    expect(latest.boardStrategies).toEqual(rows);
    expect(onListError).not.toHaveBeenCalled();
  });

  it('首次失败：保持未确认（boardFetched=false），空列表不冒充成功结果', async () => {
    const pending = deferred<StubStrategy[]>();
    listAll.mockReturnValue(pending.promise);

    await render();
    await act(async () => {
      void latest.refreshBoardStrategies();
    });
    await act(async () => {
      pending.reject(new Error('network down'));
      await Promise.resolve();
    });

    expect(latest.boardFetched).toBe(false);
    expect(latest.boardLoading).toBe(false);
    expect(latest.boardStrategies).toEqual([]);
    expect(onListError).toHaveBeenCalledWith(expect.any(Error));
  });

  it('成功后再次失败：保留最后成功列表且 boardFetched 仍为 true（不误伤有效筛选）', async () => {
    // 第一次成功
    listAll.mockResolvedValue([{ id: 'a' }, { id: 'deep-1' }]);
    await render();
    await act(async () => {
      void latest.refreshBoardStrategies();
    });
    expect(latest.boardFetched).toBe(true);

    // 第二次失败（真实轨迹：列表与确认态都不动，仅提示错误）
    const retry = deferred<StubStrategy[]>();
    listAll.mockReturnValue(retry.promise);
    await act(async () => {
      void latest.refreshBoardStrategies();
    });
    await act(async () => {
      retry.reject(new Error('flaky'));
      await Promise.resolve();
    });

    expect(latest.boardStrategies).toEqual([{ id: 'a' }, { id: 'deep-1' }]);
    expect(latest.boardFetched).toBe(true);
    expect(latest.boardLoading).toBe(false);
    expect(onListError).toHaveBeenCalledTimes(1);
  });

  it('乱序：新请求成功落地后，旧请求失败晚到不覆盖不报错', async () => {
    const oldFail = deferred<StubStrategy[]>();
    const fresh = deferred<StubStrategy[]>();
    // 第一次请求（慢、将失败），随后立即重试（快、成功）
    listAll.mockReturnValueOnce(oldFail.promise).mockReturnValueOnce(fresh.promise);

    await render();
    await act(async () => {
      void latest.refreshBoardStrategies();
    });
    await act(async () => {
      void latest.refreshBoardStrategies();
    });

    // 新请求先成功
    await act(async () => {
      fresh.resolve([{ id: 'fresh' }]);
      await Promise.resolve();
    });
    expect(latest.boardStrategies).toEqual([{ id: 'fresh' }]);
    expect(latest.boardFetched).toBe(true);

    // 旧请求失败晚到：代际不匹配，整体丢弃
    await act(async () => {
      oldFail.reject(new Error('stale failure'));
      await Promise.resolve();
    });
    expect(latest.boardStrategies).toEqual([{ id: 'fresh' }]);
    expect(latest.boardFetched).toBe(true);
    expect(onListError).not.toHaveBeenCalled();
    expect(latest.boardLoading).toBe(false);
  });

  it('乱序：新请求失败落地后，旧请求成功晚到也不覆盖', async () => {
    const oldSuccess = deferred<StubStrategy[]>();
    const freshFail = deferred<StubStrategy[]>();
    listAll.mockReturnValueOnce(oldSuccess.promise).mockReturnValueOnce(freshFail.promise);

    await render();
    await act(async () => {
      void latest.refreshBoardStrategies();
    });
    await act(async () => {
      void latest.refreshBoardStrategies();
    });

    // 新请求失败：报错但不清空（此前无成功，列表保持空、未确认）
    await act(async () => {
      freshFail.reject(new Error('current failure'));
      await Promise.resolve();
    });
    expect(onListError).toHaveBeenCalledTimes(1);
    expect(latest.boardFetched).toBe(false);

    // 旧请求成功晚到：代际不匹配，丢弃
    await act(async () => {
      oldSuccess.resolve([{ id: 'old' }]);
      await Promise.resolve();
    });
    expect(latest.boardStrategies).toEqual([]);
    expect(latest.boardFetched).toBe(false);
  });

  it('登出（user 置空）：清空列表并回到未确认态', async () => {
    listAll.mockResolvedValue([{ id: 'a' }]);
    await render();
    await act(async () => {
      void latest.refreshBoardStrategies();
    });
    expect(latest.boardFetched).toBe(true);

    userId = null;
    await render();
    await act(async () => {
      void latest.refreshBoardStrategies();
    });
    expect(latest.boardStrategies).toEqual([]);
    expect(latest.boardFetched).toBe(false);
  });

  it('在途列表请求期间登出：旧账号的响应不落地、不报错', async () => {
    const stale = deferred<StubStrategy[]>();
    listAll.mockReturnValueOnce(stale.promise);
    await render();
    await act(async () => {
      void latest.refreshBoardStrategies();
    });
    expect(latest.boardLoading).toBe(true);

    userId = null;
    await render();
    expect(latest.boardLoading).toBe(false);

    // 旧账号的列表成功晚到：不写回已登出的页面
    await act(async () => {
      stale.resolve([{ id: 'private-of-user-a' }]);
      await Promise.resolve();
    });
    expect(latest.boardStrategies).toEqual([]);
    expect(latest.boardFetched).toBe(false);
    expect(onListError).not.toHaveBeenCalled();
  });

  it('在途列表请求登出后失败晚到：不弹失败提示', async () => {
    const stale = deferred<StubStrategy[]>();
    listAll.mockReturnValueOnce(stale.promise);
    await render();
    await act(async () => {
      void latest.refreshBoardStrategies();
    });

    userId = null;
    await render();
    await act(async () => {
      stale.reject(new Error('network down'));
      await Promise.resolve();
    });
    expect(onListError).not.toHaveBeenCalled();
    expect(latest.boardFetched).toBe(false);
  });

  it('同一用户下父组件重渲染：refreshBoardStrategies 引用不变（按 userId 驱动，页面不会重复加载）', async () => {
    await render();
    const before = latest.refreshBoardStrategies;

    // 鉴权层每次返回新的用户对象，页面因此重渲染，但传进来的 userId 不变
    await render();
    await render();
    expect(latest.refreshBoardStrategies).toBe(before);

    // 换用户才换引用，页面据此重新加载
    userId = 'user-2';
    await render();
    expect(latest.refreshBoardStrategies).not.toBe(before);
  });
});
