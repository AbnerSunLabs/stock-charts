import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { ResearchShell } from '@/components/research/research-shell';
import { useMediaQuery } from '@/hooks/use-media-query';

jest.mock('next/navigation', () => ({ usePathname: () => '/view/index-levels' }));
// 链接只渲染成普通锚点，不牵动路由
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    require('react').createElement('a', { ...rest, href }, children),
}));
// 收起态的菜单项会挂提示气泡；这里只关心结构，直接透传
jest.mock('antd', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('@/hooks/use-media-query', () => ({ useMediaQuery: jest.fn() }));

const mockedUseMediaQuery = jest.mocked(useMediaQuery);
const NARROW_QUERY = '(max-width: 720px)';

describe('投研外壳的侧栏', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
  });

  /** 按给定的窗口宽度挂载（或重渲染）外壳。 */
  async function mount(narrow: boolean): Promise<void> {
    mockedUseMediaQuery.mockImplementation((query: string) => query === NARROW_QUERY && narrow);
    await act(async () => {
      root.render(createElement(ResearchShell, null, createElement('p', null, '内容')));
      for (let tick = 0; tick < 4; tick += 1) await Promise.resolve();
    });
  }

  const rail = () => container.querySelector<HTMLElement>('.research-rail');
  const toggle = () => container.querySelector<HTMLButtonElement>('.research-rail-toggle');
  const backdrop = () => container.querySelector<HTMLButtonElement>('.rail-backdrop');
  const click = async (node: HTMLElement | null) => {
    await act(async () => {
      node?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
  };

  it('宽屏默认展开，折叠按钮在展开与收起之间切换，没有遮罩', async () => {
    await mount(false);

    expect(rail()?.className).toBe('research-rail');
    expect(toggle()?.getAttribute('aria-expanded')).toBe('true');
    expect(toggle()?.getAttribute('aria-label')).toBe('收起菜单');
    expect(backdrop()).toBeNull();

    await click(toggle());

    expect(rail()?.className).toBe('research-rail is-collapsed');
    expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
    expect(toggle()?.getAttribute('aria-label')).toBe('展开菜单');

    await click(toggle());

    expect(rail()?.className).toBe('research-rail');
    expect(backdrop()).toBeNull();
  });

  it('窄屏默认收起：首帧就不带展开标记，也没有遮罩（收起的样子由样式兜底）', async () => {
    await mount(true);

    expect(rail()?.className).toBe('research-rail');
    expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
    expect(toggle()?.getAttribute('aria-label')).toBe('展开菜单');
    expect(backdrop()).toBeNull();
    // 用来判断「当前是不是收起态」的依据与样式一致：窄屏只看是否点开，不看宽屏的折叠标记
    expect(rail()?.classList.contains('is-collapsed')).toBe(false);
    expect(rail()?.classList.contains('is-mobile-open')).toBe(false);
  });

  it('窄屏点开后侧栏盖在内容上并带遮罩；点遮罩收起，焦点回到折叠按钮', async () => {
    await mount(true);
    await click(toggle());

    expect(rail()?.className).toBe('research-rail is-mobile-open');
    expect(toggle()?.getAttribute('aria-expanded')).toBe('true');
    expect(backdrop()?.getAttribute('aria-label')).toBe('关闭菜单');

    await click(backdrop());

    expect(rail()?.className).toBe('research-rail');
    expect(backdrop()).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it('窄屏点开后按 Esc 收起', async () => {
    await mount(true);
    await click(toggle());
    expect(backdrop()).not.toBeNull();

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(backdrop()).toBeNull();
    expect(rail()?.className).toBe('research-rail');
  });

  it('窄屏点了菜单项后收起；宽屏点菜单项不动侧栏', async () => {
    await mount(true);
    await click(toggle());
    const link = container.querySelector<HTMLAnchorElement>('a[href="/view/grid"]');

    await click(link);

    expect(rail()?.className).toBe('research-rail');
    expect(backdrop()).toBeNull();

    await mount(false);
    await click(container.querySelector<HTMLAnchorElement>('a[href="/view/grid"]'));

    expect(rail()?.className).toBe('research-rail');
    await click(toggle());
    await click(container.querySelector<HTMLAnchorElement>('a[href="/view/grid"]'));
    expect(rail()?.className).toBe('research-rail is-collapsed');
  });

  it('窗口跨过断点后回到那个宽度的默认状态，不把窄屏的点开状态带进宽屏', async () => {
    await mount(true);
    await click(toggle());
    expect(rail()?.className).toBe('research-rail is-mobile-open');

    await mount(false);
    expect(rail()?.className).toBe('research-rail');
    expect(backdrop()).toBeNull();

    await mount(true);
    expect(rail()?.className).toBe('research-rail');
    expect(backdrop()).toBeNull();
  });

  it('窄屏收起后菜单只剩图标，但三个入口都还在、各自带着给读屏用的名称', async () => {
    await mount(true);

    const links = Array.from(container.querySelectorAll<HTMLAnchorElement>('.research-rail nav a'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/view/sunburst',
      '/view/grid',
      '/view/index-levels',
    ]);
    links.forEach((link) => expect(link.getAttribute('aria-label')).not.toBeNull());
    expect(container.querySelector('a[aria-label="点位跟踪"]')?.getAttribute('aria-current')).toBe('page');
  });
});
