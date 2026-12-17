/**
 * @jest-environment jsdom
 */
import { createElement, useEffect, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { User } from '@supabase/supabase-js';
import {
  useGridStrategyPersistence,
  type UseGridStrategyPersistenceReturn,
} from '@/hooks/use-grid-strategy-persistence';
import { useBrowserAuthUser } from '@/hooks/use-browser-auth-user';
import type { GridStrategyRepository } from '@/lib/supabase/grid-strategy-repository';
import {
  PENDING_GRID_STRATEGY_LIBRARY_KEY,
  PENDING_GRID_STRATEGY_SAVE_KEY,
  writePendingGridStrategyLibrary,
  writePendingGridStrategySave,
} from '@/lib/grid/grid-strategy-pending-save';
import { runGridCalculation } from '@/lib/grid/grid-run-calculation';
import { validateGridParams } from '@/lib/grid/grid-validate-params';
import { DEFAULT_GRID_PARAMS } from '@/types/grid';
import type {
  GridStrategyMetadata,
  GridStrategySavePayload,
  SavedGridStrategyV1,
} from '@/types/grid-strategy-storage';
import { deferred } from './deferred';

const getUserMock = jest.fn();
let authStateListener:
  | ((event: string, session: { user: User } | null) => void)
  | null = null;

jest.mock('@/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      getUser: getUserMock,
      onAuthStateChange: (
        cb: (event: string, session: { user: User } | null) => void
      ) => {
        authStateListener = cb;
        return { data: { subscription: { unsubscribe: jest.fn() } } };
      },
    },
  }),
}));

function buildPayload(): GridStrategySavePayload {
  const validation = validateGridParams(DEFAULT_GRID_PARAMS);
  const resultSnapshot = runGridCalculation(
    DEFAULT_GRID_PARAMS,
    { dynamicGridEnabled: false, dynamicGridMode: 'stable' },
    validation
  );
  return {
    config: {
      params: DEFAULT_GRID_PARAMS,
      dynamicGridEnabled: false,
      dynamicGridMode: 'stable',
    },
    resultSnapshot,
  };
}

function meta(partial: Partial<GridStrategyMetadata> = {}): GridStrategyMetadata {
  return {
    id: 'strategy-1',
    name: '策略一',
    symbol: '',
    note: '',
    schemaVersion: 1,
    createdAt: '2026-08-07T01:00:00.000Z',
    updatedAt: '2026-08-07T02:00:00.000Z',
    ...partial,
  };
}

describe('useGridStrategyPersistence', () => {
  let container: HTMLDivElement;
  let root: Root;
  let latest: UseGridStrategyPersistenceReturn | null;
  let onOpenStrategy: jest.Mock;
  let onRestorePendingSave: jest.Mock;
  let onDeleteCurrentStrategy: jest.Mock;
  let onSignedOut: jest.Mock;
  let repository: {
    list: jest.Mock;
    get: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    rename: jest.Mock;
    delete: jest.Mock;
  };

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
  });

  beforeEach(() => {
    window.sessionStorage.clear();
    authStateListener = null;
    onOpenStrategy = jest.fn();
    onRestorePendingSave = jest.fn();
    onDeleteCurrentStrategy = jest.fn();
    onSignedOut = jest.fn();
    repository = {
      list: jest.fn().mockResolvedValue([]),
      get: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      rename: jest.fn(),
      delete: jest.fn(),
    };
    getUserMock.mockResolvedValue({ data: { user: null }, error: null });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    latest = null;
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  function Harness() {
    const api = useGridStrategyPersistence({
      onOpenStrategy,
      onRestorePendingSave,
      onDeleteCurrentStrategy,
      onSignedOut,
      repository: repository as unknown as GridStrategyRepository,
    });
    useEffect(() => {
      latest = api;
    });
    return null;
  }

  async function mount() {
    await act(async () => {
      root.render(createElement(Harness));
    });
  }

  it('无 session 时不自动弹窗、不读列表', async () => {
    await mount();
    expect(latest?.user).toBeNull();
    expect(latest?.loginOpen).toBe(false);
    expect(repository.list).not.toHaveBeenCalled();
  });

  it('getUser 抛错时按未登录处理，不把页面打崩', async () => {
    getUserMock.mockRejectedValue(
      new TypeError("Cannot read properties of undefined (reading 'ok')")
    );
    await mount();
    expect(latest?.user).toBeNull();
    expect(latest?.authLoading).toBe(false);
    expect(latest?.loginOpen).toBe(false);
  });

  it('有用户且存在 pending-save 时恢复并清理', async () => {
    const payload = buildPayload();
    writePendingGridStrategySave(payload, window.sessionStorage);
    getUserMock.mockResolvedValue({
      data: { user: { id: 'user-1' } as User },
      error: null,
    });

    await mount();
    await act(async () => {
      await Promise.resolve();
    });

    expect(onRestorePendingSave).toHaveBeenCalledWith({
      ...payload,
      config: { ...payload.config, note: '' },
    });
    expect(window.sessionStorage.getItem(PENDING_GRID_STRATEGY_SAVE_KEY)).toBeNull();
  });

  it('openLibrary 无 session 时写入 pending-library 并打开登录', async () => {
    await mount();
    await act(async () => {
      await latest!.openLibrary();
    });
    expect(latest!.loginOpen).toBe(true);
    expect(latest!.loginPurpose).toBe('library');
    expect(window.sessionStorage.getItem(PENDING_GRID_STRATEGY_LIBRARY_KEY)).not.toBeNull();
  });

  it('openLibrary 有 session 时加载元数据', async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'user-1' } as User },
      error: null,
    });
    repository.list.mockResolvedValue([meta()]);
    await mount();
    await act(async () => {
      await latest!.openLibrary();
    });
    expect(repository.list).toHaveBeenCalled();
    expect(latest!.libraryOpen).toBe(true);
    expect(latest!.strategies).toHaveLength(1);
  });

  it('create 成功后更新 currentStrategy 与列表排序', async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'user-1' } as User },
      error: null,
    });
    const created: SavedGridStrategyV1 = {
      ...meta({
        id: 'strategy-2',
        name: '新策略',
        updatedAt: '2026-08-07T05:00:00.000Z',
      }),
      config: buildPayload().config,
      resultSnapshot: buildPayload().resultSnapshot,
    };
    repository.create.mockResolvedValue(created);
    await mount();
    await act(async () => {
      await latest!.createStrategy('新策略', buildPayload());
    });
    expect(latest!.currentStrategy?.id).toBe('strategy-2');
    expect(latest!.strategies[0]?.id).toBe('strategy-2');
  });

  it('会话失效打开登录但不触发删除回调', async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'user-1' } as User },
      error: null,
    });
    repository.list.mockRejectedValue(new Error('登录状态已失效，请重新登录'));
    await mount();
    await act(async () => {
      await latest!.openLibrary();
    });
    expect(latest!.loginOpen).toBe(true);
    expect(onDeleteCurrentStrategy).not.toHaveBeenCalled();
  });

  it('有 pending-library 时自动打开抽屉', async () => {
    writePendingGridStrategyLibrary(window.sessionStorage);
    getUserMock.mockResolvedValue({
      data: { user: { id: 'user-1' } as User },
      error: null,
    });
    repository.list.mockResolvedValue([meta()]);
    await mount();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(latest!.libraryOpen).toBe(true);
    expect(window.sessionStorage.getItem(PENDING_GRID_STRATEGY_LIBRARY_KEY)).toBeNull();
  });

  it('openStrategy 成功时返回 true 并回调 onOpenStrategy', async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'user-1' } as User },
      error: null,
    });
    const saved: SavedGridStrategyV1 = {
      ...meta(),
      config: buildPayload().config,
      resultSnapshot: buildPayload().resultSnapshot,
    };
    repository.get.mockResolvedValue(saved);
    await mount();
    let opened: boolean | undefined;
    await act(async () => {
      opened = await latest!.openStrategy('strategy-1');
    });
    expect(opened).toBe(true);
    expect(onOpenStrategy).toHaveBeenCalledWith(saved);
    expect(latest!.currentStrategy?.id).toBe('strategy-1');
  });

  it('openStrategy 进行中重复调用被跳过并返回 false', async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'user-1' } as User },
      error: null,
    });
    let resolveGet: (value: SavedGridStrategyV1) => void = () => {};
    repository.get.mockReturnValue(
      new Promise<SavedGridStrategyV1>(resolve => {
        resolveGet = resolve;
      })
    );
    await mount();
    let first: Promise<boolean> | undefined;
    let second: Promise<boolean> | undefined;
    await act(async () => {
      first = latest!.openStrategy('strategy-1');
      second = latest!.openStrategy('strategy-1');
    });
    const saved: SavedGridStrategyV1 = {
      ...meta(),
      config: buildPayload().config,
      resultSnapshot: buildPayload().resultSnapshot,
    };
    await act(async () => {
      resolveGet(saved);
    });
    expect(await second).toBe(false);
    expect(await first).toBe(true);
    expect(onOpenStrategy).toHaveBeenCalledTimes(1);
  });

  it('openStrategy 会话失效时返回 false 且不回调 onOpenStrategy', async () => {
    getUserMock.mockResolvedValue({
      data: { user: { id: 'user-1' } as User },
      error: null,
    });
    repository.get.mockRejectedValue(new Error('登录状态已失效，请重新登录'));
    await mount();
    let opened: boolean | undefined;
    await act(async () => {
      opened = await latest!.openStrategy('strategy-1');
    });
    expect(opened).toBe(false);
    expect(onOpenStrategy).not.toHaveBeenCalled();
    expect(latest!.loginOpen).toBe(true);
  });

  describe('在途请求的作废（用户新建草稿 / 登出）', () => {
    let heldGet = deferred<SavedGridStrategyV1>();

    function saved(id: string): SavedGridStrategyV1 {
      const payload = buildPayload();
      return {
        ...meta({ id }),
        config: payload.config,
        resultSnapshot: payload.resultSnapshot,
      };
    }

    /** 让 repo.get 挂起，由用例决定何时成功 / 失败 */
    function holdGet(): void {
      heldGet = deferred<SavedGridStrategyV1>();
      repository.get.mockReturnValue(heldGet.promise);
    }

    /** 发起一次在途打开并返回它的 promise（之后由用例决定何时成功 / 失败）。
     *  不在 act 里等它：它要等 repo.get 决议，而决议权在用例手里 */
    function startOpen(id: string): Promise<boolean> {
      let pending: Promise<boolean> = Promise.resolve(false);
      act(() => {
        pending = latest!.openStrategy(id);
      });
      return pending;
    }

    it('新建草稿取消在途打开：旧请求成功晚到不写入、不回调、返回 false', async () => {
      holdGet();
      await mount();
      const pending = startOpen('strategy-old');
      expect(latest!.actionId).toBe('strategy-old');

      act(() => {
        latest!.cancelInFlightOpen();
      });
      expect(latest!.actionId).toBeNull();

      let opened: boolean | undefined;
      await act(async () => {
        heldGet.resolve(saved('strategy-old'));
        opened = await pending;
      });
      expect(opened).toBe(false);
      expect(onOpenStrategy).not.toHaveBeenCalled();
      expect(latest!.currentStrategy).toBeNull();
      expect(latest!.actionId).toBeNull();
    });

    it('取消后旧请求失败晚到：不上抛、不弹登录', async () => {
      holdGet();
      await mount();
      const pending = startOpen('strategy-old');
      act(() => {
        latest!.cancelInFlightOpen();
      });

      let opened: boolean | undefined;
      await act(async () => {
        heldGet.reject(new Error('登录状态已失效，请重新登录'));
        opened = await pending;
      });
      expect(opened).toBe(false);
      expect(latest!.loginOpen).toBe(false);
    });

    it('取消后立即手动打开另一策略可成功，旧请求晚到不覆盖', async () => {
      const staleRequest = deferred<SavedGridStrategyV1>();
      const freshRequest = deferred<SavedGridStrategyV1>();
      repository.get
        .mockReturnValueOnce(staleRequest.promise)
        .mockReturnValueOnce(freshRequest.promise);
      await mount();
      const staleOpen = startOpen('strategy-old');
      act(() => {
        latest!.cancelInFlightOpen();
      });

      // 取消释放了防重入锁：新的手动打开不必等旧请求结束
      const freshOpen = startOpen('strategy-new');
      expect(repository.get).toHaveBeenCalledTimes(2);

      let freshOpened: boolean | undefined;
      await act(async () => {
        freshRequest.resolve(saved('strategy-new'));
        freshOpened = await freshOpen;
      });
      expect(freshOpened).toBe(true);
      expect(latest!.currentStrategy?.id).toBe('strategy-new');

      let staleOpened: boolean | undefined;
      await act(async () => {
        staleRequest.resolve(saved('strategy-old'));
        staleOpened = await staleOpen;
      });
      expect(staleOpened).toBe(false);
      expect(latest!.currentStrategy?.id).toBe('strategy-new');
      expect(onOpenStrategy).toHaveBeenCalledTimes(1);
      expect(latest!.actionId).toBeNull();
    });

    it('登出作废在途打开：加载态复位、旧结果不写入', async () => {
      holdGet();
      await mount();
      const pending = startOpen('strategy-old');
      expect(latest!.actionId).toBe('strategy-old');

      act(() => {
        latest!.handleSignedOut();
      });
      expect(latest!.actionId).toBeNull();
      expect(latest!.currentStrategy).toBeNull();

      let opened: boolean | undefined;
      await act(async () => {
        heldGet.resolve(saved('strategy-old'));
        opened = await pending;
      });
      expect(opened).toBe(false);
      expect(latest!.currentStrategy).toBeNull();
      expect(onOpenStrategy).not.toHaveBeenCalled();
    });

    it('改名在途时调用取消：不清改名正在显示的加载态', async () => {
      const renameRequest = deferred<GridStrategyMetadata>();
      repository.rename.mockReturnValue(renameRequest.promise);
      await mount();
      let renaming: Promise<void> | undefined;
      act(() => {
        renaming = latest!.renameStrategy('strategy-1', '新名字', '', '');
      });
      expect(latest!.actionId).toBe('strategy-1');

      act(() => {
        latest!.cancelInFlightOpen();
      });
      expect(latest!.actionId).toBe('strategy-1');

      await act(async () => {
        renameRequest.resolve(meta({ id: 'strategy-1', name: '新名字' }));
        await renaming;
      });
      expect(latest!.actionId).toBeNull();
    });

    it('打开与改名同时在途时取消：只清打开的加载态，不清改名的', async () => {
      const renameRequest = deferred<GridStrategyMetadata>();
      repository.rename.mockReturnValue(renameRequest.promise);
      holdGet();
      await mount();
      const pendingOpen = startOpen('strategy-a');

      let renaming: Promise<void> | undefined;
      act(() => {
        renaming = latest!.renameStrategy('strategy-b', '新名字', '', '');
      });
      expect(latest!.actionId).toBe('strategy-b');

      act(() => {
        latest!.cancelInFlightOpen();
      });
      expect(latest!.actionId).toBe('strategy-b');

      let opened: boolean | undefined;
      await act(async () => {
        renameRequest.resolve(meta({ id: 'strategy-b', name: '新名字' }));
        await renaming;
        heldGet.resolve(saved('strategy-a'));
        opened = await pendingOpen;
      });
      expect(opened).toBe(false);
      expect(latest!.actionId).toBeNull();
      expect(latest!.currentStrategy).toBeNull();
    });

    it('打开与改名同时在途（不取消）：打开先完成，不清改名的加载态', async () => {
      const renameRequest = deferred<GridStrategyMetadata>();
      repository.rename.mockReturnValue(renameRequest.promise);
      holdGet();
      await mount();
      const pendingOpen = startOpen('strategy-a');

      let renaming: Promise<void> | undefined;
      act(() => {
        renaming = latest!.renameStrategy('strategy-b', '新名字', '', '');
      });
      expect(latest!.actionId).toBe('strategy-b');

      let opened: boolean | undefined;
      await act(async () => {
        heldGet.resolve(saved('strategy-a'));
        opened = await pendingOpen;
      });
      expect(opened).toBe(true);
      // 改名还在路上：加载态归它
      expect(latest!.actionId).toBe('strategy-b');

      await act(async () => {
        renameRequest.resolve(meta({ id: 'strategy-b', name: '新名字' }));
        await renaming;
      });
      expect(latest!.actionId).toBeNull();
    });

    it('在途保存期间登出：结果不写回已清空的页面', async () => {
      getUserMock.mockResolvedValue({
        data: { user: { id: 'user-1' } as User },
        error: null,
      });
      const createRequest = deferred<SavedGridStrategyV1>();
      repository.create.mockReturnValue(createRequest.promise);
      await mount();
      let saving: Promise<void> | undefined;
      act(() => {
        saving = latest!.createStrategy('新策略', buildPayload());
      });

      act(() => {
        latest!.handleSignedOut();
      });
      await act(async () => {
        createRequest.resolve(saved('strategy-new'));
        await saving;
      });
      expect(latest!.user).toBeNull();
      expect(latest!.currentStrategy).toBeNull();
      expect(latest!.strategies).toEqual([]);
    });

    it('在途改名期间登出：结果不写回已清空的列表', async () => {
      const renameRequest = deferred<GridStrategyMetadata>();
      repository.rename.mockReturnValue(renameRequest.promise);
      await mount();
      let renaming: Promise<void> | undefined;
      act(() => {
        renaming = latest!.renameStrategy('strategy-1', '新名字', '', '');
      });

      act(() => {
        latest!.handleSignedOut();
      });
      await act(async () => {
        renameRequest.resolve(meta({ id: 'strategy-1', name: '新名字' }));
        await renaming;
      });
      expect(latest!.strategies).toEqual([]);
    });

    it('无在途打开时取消无副作用，之后的打开照常成功', async () => {
      repository.get.mockResolvedValue(saved('strategy-1'));
      await mount();
      act(() => {
        latest!.cancelInFlightOpen();
      });
      act(() => {
        latest!.cancelInFlightOpen();
      });

      let opened: boolean | undefined;
      await act(async () => {
        opened = await latest!.openStrategy('strategy-1');
      });
      expect(opened).toBe(true);
      expect(latest!.currentStrategy?.id).toBe('strategy-1');
      expect(latest!.actionId).toBeNull();
    });
  });

  describe('鉴权只在挂载时执行一次', () => {
    it('页面每次渲染传入新的恢复回调：鉴权 effect 不重跑（不形成请求风暴）', async () => {
      const authCalls = { count: 0 };
      getUserMock.mockImplementation(async () => {
        authCalls.count += 1;
        // 风暴一旦发生就在这里截断：让用例失败，而不是挂死整套测试
        if (authCalls.count > 5) {
          throw new Error('鉴权请求风暴');
        }
        // 鉴权层每次返回新的用户对象（同一个 id）
        return { data: { user: { id: 'user-1' } as User }, error: null };
      });

      function InlineCallbackHarness() {
        const api = useGridStrategyPersistence({
          onOpenStrategy,
          // 页面写内联函数：每次渲染都是新引用
          onRestorePendingSave: () => undefined,
          onDeleteCurrentStrategy: () => undefined,
          repository: repository as unknown as GridStrategyRepository,
        });
        useEffect(() => {
          latest = api;
        });
        return null;
      }
      await act(async () => {
        root.render(createElement(InlineCallbackHarness));
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(latest?.user?.id).toBe('user-1');

      // 与登录态无关的重渲染不应再触发鉴权
      act(() => {
        latest!.setLoginOpen(true);
      });
      act(() => {
        latest!.setLoginOpen(false);
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(authCalls.count).toBe(1);
    });
  });

  describe('顶栏登出、换号与会话失效联动', () => {
    it('收到 SIGNED_OUT 事件时清理已打开的云端策略并回调 onSignedOut(true)', async () => {
      const userA = { id: 'user-a' } as User;
      getUserMock.mockResolvedValue({ data: { user: userA }, error: null });
      const payload = buildPayload();
      repository.get.mockResolvedValue({
        ...meta({ id: 'strategy-1', name: '云端策略' }),
        config: payload.config,
        resultSnapshot: payload.resultSnapshot,
      } satisfies SavedGridStrategyV1);

      await mount();
      await act(async () => {
        await latest!.openStrategy('strategy-1');
      });
      expect(latest?.currentStrategy?.id).toBe('strategy-1');

      await act(async () => {
        authStateListener?.('SIGNED_OUT', null);
      });

      expect(latest?.user).toBeNull();
      expect(latest?.currentStrategy).toBeNull();
      expect(onSignedOut).toHaveBeenCalledWith(true);
    });

    it('跨标签页切换至另一账号时，先清理原账号云端策略再切换到新账号', async () => {
      const userA = { id: 'user-a' } as User;
      const userB = { id: 'user-b' } as User;
      getUserMock.mockResolvedValue({ data: { user: userA }, error: null });
      const payload = buildPayload();
      repository.get.mockResolvedValue({
        ...meta({ id: 'strategy-a', name: 'A的策略' }),
        config: payload.config,
        resultSnapshot: payload.resultSnapshot,
      } satisfies SavedGridStrategyV1);

      await mount();
      await act(async () => {
        await latest!.openStrategy('strategy-a');
      });
      expect(latest?.currentStrategy?.id).toBe('strategy-a');

      await act(async () => {
        authStateListener?.('SIGNED_IN', { user: userB });
      });

      expect(onSignedOut).toHaveBeenCalledWith(true);
      expect(latest?.currentStrategy).toBeNull();
      expect(latest?.strategies).toEqual([]);
      expect(latest?.user?.id).toBe('user-b');
    });

    it('仓储抛出登录状态已失效时，同步清空顶栏 useBrowserAuthUser 的用户态', async () => {
      const userA = { id: 'user-a' } as User;
      getUserMock.mockResolvedValue({ data: { user: userA }, error: null });
      repository.list.mockRejectedValue(new Error('登录状态已失效，请重新登录'));

      let topbarUser: User | null = null;
      function CombinedHarness() {
        const shellAuth = useBrowserAuthUser();
        const api = useGridStrategyPersistence({
          onOpenStrategy,
          onRestorePendingSave,
          onDeleteCurrentStrategy,
          onSignedOut,
          repository: repository as unknown as GridStrategyRepository,
        });
        useEffect(() => {
          topbarUser = shellAuth.user;
          latest = api;
        });
        return null;
      }

      await act(async () => {
        root.render(createElement(CombinedHarness));
      });
      expect(topbarUser).toEqual(userA);

      await act(async () => {
        await latest!.openLibrary();
      });

      expect(latest?.user).toBeNull();
      expect(latest?.loginOpen).toBe(true);
      expect(topbarUser).toBeNull();
    });
  });
});
