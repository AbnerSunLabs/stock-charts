/**
 * @jest-environment jsdom
 */
import { StrictMode, createElement, useEffect, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  useGridDeepLink,
  type UseGridDeepLinkResult,
} from '@/hooks/use-grid-deep-link';
import { GRID_STRATEGY_NOT_FOUND_CODE } from '@/lib/supabase/grid-strategy-repository';
import { deferred } from './deferred';

function setUrl(url: string): void {
  window.history.replaceState(null, '', url);
}

describe('useGridDeepLink 深链消费与 URL 同步', () => {
  let container: HTMLDivElement;
  let root: Root;
  let latest: UseGridDeepLinkResult | null;
  let openStrategy: jest.Mock;
  let onOpenStrategyError: jest.Mock;
  // Harness props（模块级变量，rerender 时读取最新值）
  let userId: string | null;
  let boardLoading: boolean;
  let boardFetched: boolean;
  let boardStrategies: { id: string }[];
  let strict: boolean;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
  });

  beforeEach(() => {
    setUrl('/view/grid');
    latest = null;
    openStrategy = jest.fn().mockResolvedValue(true);
    onOpenStrategyError = jest.fn();
    userId = null;
    boardLoading = false;
    boardFetched = false;
    boardStrategies = [];
    strict = false;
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
    const api = useGridDeepLink({
      userId,
      openStrategy,
      onOpenStrategyError,
      boardLoading,
      boardFetched,
      boardStrategies,
    });
    useEffect(() => {
      latest = api;
    });
    return null;
  }

  async function render() {
    await act(async () => {
      root.render(
        strict
          ? createElement(StrictMode, null, createElement(Harness))
          : createElement(Harness)
      );
    });
  }

  it('StrictMode 下 calc 深链在鉴权完成前不被 URL 写回抹掉，登录后就位打开', async () => {
    strict = true;
    setUrl('/view/grid?tab=calc&strategy=deep-1');
    await render();

    // StrictMode 重跑 effect 后深链仍完整保留（旧实现此处会被写成 ?tab=calc）
    expect(window.location.search).toBe('?tab=calc&strategy=deep-1');
    expect(openStrategy).not.toHaveBeenCalled();

    userId = 'user-1';
    await render();
    expect(openStrategy).toHaveBeenCalledWith('deep-1');
    // 深链已消费但用户未操作：URL 保留原样，刷新后仍可恢复
    expect(window.location.search).toBe('?tab=calc&strategy=deep-1');
  });

  it('未登录时保留深链在 URL（供登录回跳消费），不尝试打开', async () => {
    setUrl('/view/grid?tab=calc&strategy=deep-1');
    await render();
    await act(async () => {
      await Promise.resolve();
    });

    expect(openStrategy).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?tab=calc&strategy=deep-1');
  });

  it('StrictMode 下 journal 深链在策略列表确认前不被归一或写掉', async () => {
    strict = true;
    setUrl('/view/grid?tab=journal&strategy=deep-1');
    userId = 'user-1';
    boardLoading = true;
    await render();

    expect(latest!.mainTab).toBe('journal');
    expect(latest!.journalStrategyFilter).toBe('deep-1');
    expect(window.location.search).toBe('?tab=journal&strategy=deep-1');
  });

  it('journal 深链在列表首次失败时不被当成成功空列表，恢复成功后正确归一', async () => {
    setUrl('/view/grid?tab=journal&strategy=deep-1');
    userId = 'user-1';
    await render();
    expect(latest!.journalStrategyFilter).toBe('deep-1');

    // 首次加载失败：boardFetched 保持 false，深链筛选与 URL 均保留
    boardStrategies = [];
    boardFetched = false;
    await render();
    expect(latest!.journalStrategyFilter).toBe('deep-1');
    expect(window.location.search).toBe('?tab=journal&strategy=deep-1');

    // 重试成功且包含该策略：筛选保留
    boardStrategies = [{ id: 'deep-1' }, { id: 'other' }];
    boardFetched = true;
    await render();
    expect(latest!.journalStrategyFilter).toBe('deep-1');
    expect(window.location.search).toBe('?tab=journal&strategy=deep-1');

    // 再次失败（新策略列表被清空）：仍不归一
    boardStrategies = [];
    boardFetched = false;
    await render();
    expect(latest!.journalStrategyFilter).toBe('deep-1');
  });

  it('列表成功加载后丢弃已失效的深链筛选，并清掉网址里失效的策略（其余参数保留）', async () => {
    setUrl('/view/grid?tab=journal&strategy=deep-1&foo=1#section');
    userId = 'user-1';
    await render();

    boardStrategies = [{ id: 'other' }];
    boardFetched = true;
    await render();
    expect(latest!.journalStrategyFilter).toBe('all');
    // 失效 ID 不再留在网址里：刷新、分享都不会再带着它；其它 query 与 hash 原样保留
    expect(window.location.search).toBe('?tab=journal&foo=1');
    expect(window.location.hash).toBe('#section');
  });

  it('挂载首帧不写 URL；用户主动切页签/改筛选才写回并保留其它 query', async () => {
    setUrl('/view/grid?foo=1');
    await render();
    expect(window.location.search).toBe('?foo=1');

    act(() => {
      latest!.switchMainTab('journal');
    });
    expect(window.location.search).toBe('?foo=1&tab=journal');

    act(() => {
      latest!.setJournalStrategyFilter('s1');
    });
    expect(window.location.search).toBe('?foo=1&tab=journal&strategy=s1');

    // 切回 calc：清 strategy、保留 foo 与 tab
    act(() => {
      latest!.switchMainTab('calc');
    });
    expect(window.location.search).toBe('?foo=1&tab=calc');
  });

  it('用户主动切换页签后，深链保护随之让位于用户选择', async () => {
    setUrl('/view/grid?tab=calc&strategy=deep-1');
    await render();

    act(() => {
      latest!.switchMainTab('board');
    });
    expect(window.location.search).toBe('?tab=board');
  });

  it('深链打开失败走错误提示出口且不重复打开', async () => {
    openStrategy.mockRejectedValue(new Error('boom'));
    setUrl('/view/grid?tab=calc&strategy=deep-1');
    userId = 'user-1';
    await render();
    await act(async () => {
      await Promise.resolve();
    });

    expect(onOpenStrategyError).toHaveBeenCalledWith(expect.any(Error));
    await render();
    expect(openStrategy).toHaveBeenCalledTimes(1);
  });

  it('mainTabRef 跟踪最新页签，供异步打开完成后判断是否已被用户切走', async () => {
    setUrl('/view/grid?tab=board');
    await render();
    expect(latest!.mainTab).toBe('board');
    expect(latest!.mainTabRef.current).toBe('board');

    act(() => {
      latest!.switchMainTab('calc');
    });
    expect(latest!.mainTabRef.current).toBe('calc');
  });

  it('列表成功后再次失败（保留最后成功列表）：深链筛选不被归一', async () => {
    // 真实失败轨迹的稳定快照：useGridStrategyBoard 成功后再失败时
    // 列表与 boardFetched 均不动（见 use-grid-strategy-board.test.ts），
    // 此处直接喂该快照验证深链侧行为
    setUrl('/view/grid?tab=journal&strategy=deep-1');
    userId = 'user-1';
    boardStrategies = [{ id: 'deep-1' }];
    boardFetched = true;
    await render();

    // 一次刷新开始：加载中不算确认，筛选与网址都不动
    boardLoading = true;
    await render();
    expect(latest!.journalStrategyFilter).toBe('deep-1');
    expect(window.location.search).toBe('?tab=journal&strategy=deep-1');

    // 这次刷新失败落地：列表保留最后成功的结果、确认态保留（由 board hook 保证），
    // 筛选与网址都不变
    boardLoading = false;
    boardStrategies = [{ id: 'deep-1' }];
    boardFetched = true;
    await render();
    expect(latest!.journalStrategyFilter).toBe('deep-1');
    expect(window.location.search).toBe('?tab=journal&strategy=deep-1');
  });

  it('calc 深链指向不存在或无权访问的策略：提示失败并清掉网址里的失效参数', async () => {
    setUrl('/view/grid?tab=calc&strategy=ghost&foo=1');
    userId = 'user-1';
    openStrategy.mockRejectedValue(
      Object.assign(new Error('策略不存在或无权访问'), { code: GRID_STRATEGY_NOT_FOUND_CODE })
    );
    await render();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(onOpenStrategyError).toHaveBeenCalledTimes(1);
    // 已确认失效：参数清掉，刷新不再反复提示；其它 query 保留
    expect(window.location.search).toBe('?tab=calc&foo=1');
  });

  it('calc 深链打开遇到临时失败：提示失败，网址参数保留（刷新还能重试）', async () => {
    setUrl('/view/grid?tab=calc&strategy=deep-1');
    userId = 'user-1';
    openStrategy.mockRejectedValue(new Error('操作失败，请稍后重试'));
    await render();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(onOpenStrategyError).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('?tab=calc&strategy=deep-1');
  });

  it('流水页签上 clearStaleStrategyParam 不动网址：这里的 strategy 是筛选条件', async () => {
    setUrl('/view/grid?tab=journal&strategy=deep-1&foo=1');
    userId = 'user-1';
    await render();

    act(() => {
      latest!.clearStaleStrategyParam();
    });
    expect(window.location.search).toBe('?tab=journal&strategy=deep-1&foo=1');
  });

  it('clearStaleStrategyParam 清掉 strategy 并保留其它 query 与 hash', async () => {
    setUrl('/view/grid?tab=calc&strategy=deep-1&foo=1#section');
    await render();

    act(() => {
      latest!.clearStaleStrategyParam();
    });
    expect(window.location.search).toBe('?tab=calc&foo=1');
    expect(window.location.pathname).toBe('/view/grid');
    expect(window.location.hash).toBe('#section');
  });

  it('URL 无 strategy 时 clearStaleStrategyParam 幂等（不改写 URL）', async () => {
    setUrl('/view/grid?tab=calc');
    await render();

    act(() => {
      latest!.clearStaleStrategyParam();
    });
    expect(window.location.search).toBe('?tab=calc');
  });

  it('用户主动切页签写回网址时同样保留 hash（与清失效策略参数一致）', async () => {
    setUrl('/view/grid?foo=1#section');
    userId = 'user-1';
    await render();

    act(() => {
      latest!.switchMainTab('board');
    });
    expect(window.location.search).toBe('?foo=1&tab=board');
    expect(window.location.hash).toBe('#section');
  });

  it('深链打开在途时用户已换了筛选：失败清理不误删网址里新的策略参数', async () => {
    setUrl('/view/grid?tab=calc&strategy=ghost');
    userId = 'user-1';
    const request = deferred<boolean>();
    openStrategy.mockReturnValue(request.promise);
    await render();
    expect(openStrategy).toHaveBeenCalledWith('ghost');

    // 用户切到流水页签并选了另一个策略：网址随之写回
    act(() => {
      latest!.switchMainTab('journal');
    });
    act(() => {
      latest!.setJournalStrategyFilter('other');
    });
    expect(window.location.search).toBe('?tab=journal&strategy=other');

    // 深链这时才失败「不存在」：网址里的 other 不能被当成失效参数删掉
    await act(async () => {
      request.reject(
        Object.assign(new Error('策略不存在或无权访问'), {
          code: GRID_STRATEGY_NOT_FOUND_CODE,
        })
      );
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onOpenStrategyError).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('?tab=journal&strategy=other');
  });
});
