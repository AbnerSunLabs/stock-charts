/**
 * @jest-environment jsdom
 */
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { User } from '@supabase/supabase-js';
import { ResearchShell } from '@/components/research/research-shell';
import { notifyAuthSessionInvalidated } from '@/hooks/use-browser-auth-user';
import { deferred } from '../grid/deferred';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const getUserMock = jest.fn();
const signOutMock = jest.fn();
const unsubscribeMock = jest.fn();
let authListener:
  | ((event: string, session: { user: User } | null) => void)
  | null = null;

jest.mock('next/navigation', () => ({
  usePathname: () => '/view/grid',
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => require('react').createElement('a', { ...rest, href }, children),
}));

jest.mock('@/hooks/use-media-query', () => ({
  useMediaQuery: () => false,
}));

jest.mock('@/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      getUser: getUserMock,
      onAuthStateChange: (
        cb: (event: string, session: { user: User } | null) => void
      ) => {
        authListener = cb;
        return { data: { subscription: { unsubscribe: unsubscribeMock } } };
      },
    },
  }),
}));

jest.mock('@/lib/supabase/auth', () => ({
  signOut: (...args: unknown[]) => signOutMock(...args),
}));

const FAKE_USER = {
  id: 'user-1',
  email: 'abner@example.com',
  user_metadata: {
    user_name: 'AbnerSunLabs',
    avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
  },
} as unknown as User;

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

describe('ResearchShell 顶栏登录信息', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        dispatchEvent: jest.fn(),
      })),
    });
  });

  beforeEach(() => {
    authListener = null;
    getUserMock.mockReset();
    signOutMock.mockReset().mockResolvedValue(undefined);
    unsubscribeMock.mockReset();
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

  async function mount(): Promise<void> {
    await act(async () => {
      root.render(
        createElement(
          ResearchShell,
          null,
          createElement('div', { className: 'grid-page-stub' }, '网格内容')
        )
      );
      await flushMicrotasks();
    });
  }

  it('未登录时顶栏不渲染用户菜单', async () => {
    getUserMock.mockResolvedValue({ data: { user: null }, error: null });
    await mount();

    expect(container.querySelector('.research-head-right')).toBeNull();
    expect(
      container.querySelector('button[aria-label="用户菜单"]')
    ).toBeNull();
  });

  it('已登录时在顶栏右侧渲染头像与用户名，收到登出或会话失效广播后立即收起', async () => {
    getUserMock.mockResolvedValue({ data: { user: FAKE_USER }, error: null });
    await mount();

    const headRight = container.querySelector('.research-head .research-head-right');
    expect(headRight).not.toBeNull();
    const menuBtn = headRight?.querySelector('button[aria-label="用户菜单"]');
    expect(menuBtn).not.toBeNull();
    expect(menuBtn?.textContent).toContain('AbnerSunLabs');

    await act(async () => {
      authListener?.('SIGNED_OUT', null);
      await flushMicrotasks();
    });

    expect(container.querySelector('.research-head-right')).toBeNull();

    // 重新登录事件恢复显示，随后业务层广播会话失效时同步收起
    await act(async () => {
      authListener?.('SIGNED_IN', { user: FAKE_USER });
      await flushMicrotasks();
    });
    expect(
      container.querySelector('.research-head button[aria-label="用户菜单"]')
    ).not.toBeNull();

    await act(async () => {
      notifyAuthSessionInvalidated();
      await flushMicrotasks();
    });
    expect(container.querySelector('.research-head-right')).toBeNull();
  });

  it('首屏 getUser 尚未返回前若已发生 SIGNED_OUT，晚到的 getUser 结果不会复活旧用户', async () => {
    const pendingUser = deferred<{ data: { user: User | null }; error: null }>();
    getUserMock.mockReturnValue(pendingUser.promise);

    await mount();
    expect(container.querySelector('.research-head-right')).toBeNull();

    await act(async () => {
      authListener?.('SIGNED_OUT', null);
      await flushMicrotasks();
    });

    await act(async () => {
      pendingUser.resolve({ data: { user: FAKE_USER }, error: null });
      await flushMicrotasks();
    });

    expect(container.querySelector('.research-head-right')).toBeNull();
  });
});
