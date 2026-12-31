/**
 * @jest-environment jsdom
 */
import { act, createContext, createElement, useContext, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { App } from 'antd';
import { AuthGate } from '@/components/auth/auth-gate';
import { deferred } from '../grid/deferred';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockCheckFamilyAccess = jest.fn();
const mockSignOut = jest.fn();
let authStateListener: ((event: string, session: unknown) => void) | null = null;
const mockUnsubscribe = jest.fn();

jest.mock('@/lib/supabase/auth', () => ({
  checkFamilyAccess: (...args: unknown[]) => mockCheckFamilyAccess(...args),
  signOut: (...args: unknown[]) => mockSignOut(...args),
}));

jest.mock('@/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      onAuthStateChange: (
        cb: (event: string, session: unknown) => void
      ) => {
        authStateListener = cb;
        return { data: { subscription: { unsubscribe: mockUnsubscribe } } };
      },
    },
  }),
}));

jest.mock('@/components/auth/login-modal', () => ({
  LoginModal: () => null,
}));

jest.mock('@/components/auth/user-menu', () => ({
  UserMenu: () => null,
}));

const FAKE_USER = { id: 'u-1', email: 'a@example.com' };

async function flushMicrotasks() {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

describe('AuthGate 路由切换与会话变更核验', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    mockCheckFamilyAccess.mockReset();
    mockSignOut.mockReset().mockResolvedValue(undefined);
    mockUnsubscribe.mockReset();
    authStateListener = null;
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('子路由切换前同步暂停挂载新页面，白名单被撤销时拦截新页面启动', async () => {
    const firstCheck = deferred<{
      allowed: boolean;
      session: unknown;
      user: unknown;
    }>();
    const secondCheck = deferred<{
      allowed: boolean;
      session: unknown;
      user: unknown;
    }>();
    mockCheckFamilyAccess
      .mockReturnValueOnce(firstCheck.promise)
      .mockReturnValueOnce(secondCheck.promise);

    let ledgerMounts = 0;
    function OverviewChild() {
      return createElement('div', { 'data-testid': 'overview' }, 'overview');
    }
    function LedgerChild() {
      ledgerMounts += 1;
      return createElement('div', { 'data-testid': 'ledger' }, 'ledger');
    }

    await act(async () => {
      root.render(
        createElement(
          App,
          null,
          createElement(AuthGate, {
            redirectPath: '/view/family',
            children: createElement(OverviewChild),
          })
        )
      );
      await flushMicrotasks();
    });

    await act(async () => {
      firstCheck.resolve({ allowed: true, session: { access_token: 't' }, user: FAKE_USER });
      await flushMicrotasks();
    });
    expect(container.querySelector('[data-testid="overview"]')).not.toBeNull();

    // 切换到 /view/family/ledger：核验未返回前不得挂载 LedgerChild
    await act(async () => {
      root.render(
        createElement(
          App,
          null,
          createElement(AuthGate, {
            redirectPath: '/view/family/ledger',
            children: createElement(LedgerChild),
          })
        )
      );
      await flushMicrotasks();
    });
    expect(ledgerMounts).toBe(0);
    expect(mockCheckFamilyAccess).toHaveBeenCalledTimes(2);

    // 第二次核验返回白名单被撤销：应登出并阻止挂载 LedgerChild
    await act(async () => {
      secondCheck.resolve({ allowed: false, session: { access_token: 't' }, user: FAKE_USER });
      await flushMicrotasks();
    });
    expect(ledgerMounts).toBe(0);
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('无访问权限');
  });

  it('跨标签页触发 SIGNED_OUT 会即时重验并撤回放行态', async () => {
    mockCheckFamilyAccess
      .mockResolvedValueOnce({
        allowed: true,
        session: { access_token: 't' },
        user: FAKE_USER,
      })
      .mockResolvedValueOnce({
        allowed: false,
        session: null,
        user: null,
      });

    await act(async () => {
      root.render(
        createElement(
          App,
          null,
          createElement(AuthGate, {
            redirectPath: '/view/family',
            children: createElement('div', { 'data-testid': 'secret' }, 'secret'),
          })
        )
      );
      await flushMicrotasks();
    });
    expect(container.querySelector('[data-testid="secret"]')).not.toBeNull();
    expect(authStateListener).not.toBeNull();

    await act(async () => {
      authStateListener?.('SIGNED_OUT', null);
      await flushMicrotasks();
    });
    expect(container.textContent).toContain('需要登录');
    // 离开 allowed 时立即同步卸载受保护子树，不再留存在退场层中
    expect(container.querySelector('[data-testid="secret"]')).toBeNull();
  });

  it('过期在途核验请求晚到时作废，不覆盖最新路由结果也不误触发 signOut', async () => {
    const staleFirst = deferred<{
      allowed: boolean;
      session: unknown;
      user: unknown;
    }>();
    const freshSecond = deferred<{
      allowed: boolean;
      session: unknown;
      user: unknown;
    }>();
    mockCheckFamilyAccess
      .mockReturnValueOnce(staleFirst.promise)
      .mockReturnValueOnce(freshSecond.promise);

    await act(async () => {
      root.render(
        createElement(
          App,
          null,
          createElement(AuthGate, {
            redirectPath: '/view/family',
            children: createElement('div', { 'data-testid': 'page' }, 'page'),
          })
        )
      );
      await flushMicrotasks();
    });

    // 快速切换到 ledger，产生新一次核验
    await act(async () => {
      root.render(
        createElement(
          App,
          null,
          createElement(AuthGate, {
            redirectPath: '/view/family/ledger',
            children: createElement('div', { 'data-testid': 'page' }, 'page'),
          })
        )
      );
      await flushMicrotasks();
    });

    // 最新请求先通过
    await act(async () => {
      freshSecond.resolve({ allowed: true, session: { access_token: 't' }, user: FAKE_USER });
      await flushMicrotasks();
    });
    expect(container.querySelector('[data-testid="page"]')).not.toBeNull();

    // 旧请求后到达且返回 denied：必须被静默丢弃
    await act(async () => {
      staleFirst.resolve({ allowed: false, session: { access_token: 't' }, user: FAKE_USER });
      await flushMicrotasks();
    });
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="page"]')).not.toBeNull();
  });

  it('标签页切回时同账号重复 SIGNED_IN 不重置放行态，保留未保存表单内容', async () => {
    mockCheckFamilyAccess.mockResolvedValue({
      allowed: true,
      session: { access_token: 't' },
      user: FAKE_USER,
    });

    function DraftForm() {
      return createElement('input', {
        'data-testid': 'draft-input',
        defaultValue: '',
      });
    }

    await act(async () => {
      root.render(
        createElement(
          App,
          null,
          createElement(AuthGate, {
            redirectPath: '/view/family/ledger',
            children: createElement(DraftForm),
          })
        )
      );
      await flushMicrotasks();
    });

    const input = container.querySelector<HTMLInputElement>('[data-testid="draft-input"]');
    expect(input).not.toBeNull();
    input!.value = '未保存账目';

    // 模拟 auth-js 标签页恢复可见时对同一会话重复发出 SIGNED_IN
    await act(async () => {
      authStateListener?.('SIGNED_IN', { user: { id: FAKE_USER.id } });
      await flushMicrotasks();
    });

    // 不得重新触发核验，也不得卸载表单丢失输入值
    expect(mockCheckFamilyAccess).toHaveBeenCalledTimes(1);
    const sameInput = container.querySelector<HTMLInputElement>('[data-testid="draft-input"]');
    expect(sameInput).toBe(input);
    expect(sameInput?.value).toBe('未保存账目');
  });

  it('白名单明确拒绝时内部 signOut 同步触发 SIGNED_OUT 不得覆盖 denied 态', async () => {
    mockCheckFamilyAccess.mockResolvedValue({
      allowed: false,
      session: { access_token: 't' },
      user: FAKE_USER,
    });
    // 模拟真实 Supabase SDK：signOut 完成前即通知订阅者 SIGNED_OUT
    mockSignOut.mockImplementation(async () => {
      authStateListener?.('SIGNED_OUT', null);
    });

    await act(async () => {
      root.render(
        createElement(
          App,
          null,
          createElement(AuthGate, {
            redirectPath: '/view/family',
            children: createElement('div', { 'data-testid': 'secret' }, 'secret'),
          })
        )
      );
      await flushMicrotasks();
    });

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(mockCheckFamilyAccess).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('无访问权限');
    expect(container.textContent).not.toContain('需要登录');
  });

  it('受路由上下文驱动的稳定出口在路径切换且二次核验 pending 时，不提前挂载新页或触发仓储 effect', async () => {
    const firstCheck = deferred<{
      allowed: boolean;
      session: unknown;
      user: unknown;
    }>();
    const secondCheck = deferred<{
      allowed: boolean;
      session: unknown;
      user: unknown;
    }>();
    mockCheckFamilyAccess
      .mockReturnValueOnce(firstCheck.promise)
      .mockReturnValueOnce(secondCheck.promise);

    const RouterContext = createContext('/view/family');
    let ledgerEffectRuns = 0;

    function LedgerView() {
      useEffect(() => {
        ledgerEffectRuns += 1;
      }, []);
      return createElement('div', { 'data-testid': 'ctx-ledger' }, 'ledger');
    }

    function OverviewView() {
      return createElement('div', { 'data-testid': 'ctx-overview' }, 'overview');
    }

    // 模拟 Next.js LayoutRouter：同一组件实例读取更新后的路由 Context 并切换子页面
    function ContextRouterOutlet() {
      const pathname = useContext(RouterContext);
      return pathname === '/view/family/ledger'
        ? createElement(LedgerView)
        : createElement(OverviewView);
    }

    const stableOutlet = createElement(ContextRouterOutlet);

    await act(async () => {
      root.render(
        createElement(
          App,
          null,
          createElement(
            RouterContext.Provider,
            { value: '/view/family' },
            createElement(AuthGate, {
              redirectPath: '/view/family',
              children: stableOutlet,
            })
          )
        )
      );
      await flushMicrotasks();
    });

    await act(async () => {
      firstCheck.resolve({
        allowed: true,
        session: { access_token: 't' },
        user: FAKE_USER,
      });
      await flushMicrotasks();
    });
    expect(container.querySelector('[data-testid="ctx-overview"]')).not.toBeNull();

    // 路由 Context 与 redirectPath 同时切到 ledger（二次核验仍在 pending）
    await act(async () => {
      root.render(
        createElement(
          App,
          null,
          createElement(
            RouterContext.Provider,
            { value: '/view/family/ledger' },
            createElement(AuthGate, {
              redirectPath: '/view/family/ledger',
              children: stableOutlet,
            })
          )
        )
      );
      await flushMicrotasks();
    });

    // 即使不靠外层 key 重建，AuthGate 离开 allowed 时也会立即卸载旧层，新页 effect 不得执行
    expect(ledgerEffectRuns).toBe(0);
    expect(container.querySelector('[data-testid="ctx-ledger"]')).toBeNull();

    // 二次核验放行后才挂载新页面并触发 effect
    await act(async () => {
      secondCheck.resolve({
        allowed: true,
        session: { access_token: 't' },
        user: FAKE_USER,
      });
      await flushMicrotasks();
    });
    expect(ledgerEffectRuns).toBe(1);
    expect(container.querySelector('[data-testid="ctx-ledger"]')).not.toBeNull();
  });

  it('放行态展示家庭财务单行顶栏与子导航，并高亮当前路径', async () => {
    mockCheckFamilyAccess.mockResolvedValue({
      allowed: true,
      session: { access_token: 't' },
      user: FAKE_USER,
    });

    await act(async () => {
      root.render(
        createElement(
          App,
          null,
          createElement(AuthGate, {
            redirectPath: '/view/family/policies',
            children: createElement('div', { 'data-testid': 'policies-body' }, 'ok'),
          })
        )
      );
      await flushMicrotasks();
    });

    const navLinks = Array.from(
      container.querySelectorAll<HTMLAnchorElement>('.family-shell-subnav a')
    );
    expect(navLinks.map(a => a.getAttribute('href'))).toEqual([
      '/view/family',
      '/view/family/ledger',
      '/view/family/policies',
      '/view/family/mortgage',
    ]);
    expect(
      container
        .querySelector('a[href="/view/family/policies"]')
        ?.getAttribute('aria-current')
    ).toBe('page');
  });

  it('未登录、无权限与校验失败态均提供「返回首页」出口', async () => {
    mockCheckFamilyAccess
      .mockResolvedValueOnce({ allowed: false, session: null, user: null })
      .mockResolvedValueOnce({ allowed: false, session: { access_token: 't' }, user: FAKE_USER })
      .mockResolvedValueOnce({ allowed: false, session: null, user: null, reason: 'error' });

    for (const path of ['/view/family', '/view/family/ledger', '/view/family/policies']) {
      await act(async () => {
        root.render(
          createElement(
            App,
            null,
            createElement(AuthGate, {
              redirectPath: path,
              children: createElement('div', null, 'secret'),
            })
          )
        );
        await flushMicrotasks();
      });
      const homeLink = container.querySelector<HTMLAnchorElement>('a[href="/"]');
      expect(homeLink).not.toBeNull();
      expect(homeLink?.textContent?.replace(/\s+/g, '')).toContain('返回首页');
    }
  });
});
