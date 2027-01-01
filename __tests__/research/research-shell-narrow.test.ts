import { act, createElement, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { ResearchShell } from '@/components/research/research-shell';
import { useMediaQuery } from '@/hooks/use-media-query';

const mockPathname = { value: '/view/index-levels' };

jest.mock('next/navigation', () => ({ usePathname: () => mockPathname.value }));
// 链接只渲染成普通锚点，不牵动路由（拦下默认跳转，测试环境不支持导航）
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children, onClick, ...rest }: { href: string; children: ReactNode; onClick?: (event: MouseEvent) => void }) =>
    require('react').createElement(
      'a',
      {
        ...rest,
        href,
        onClick: (event: MouseEvent) => {
          event.preventDefault();
          onClick?.(event);
        },
      },
      children
    ),
}));
// 收起态的菜单项会挂提示气泡；这里只关心结构，直接透传
jest.mock('antd', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('@/hooks/use-media-query', () => ({ useMediaQuery: jest.fn() }));
jest.mock('@/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      getUser: () => Promise.resolve({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      }),
    },
  }),
}));

const mockedUseMediaQuery = jest.mocked(useMediaQuery);
const NARROW_QUERY = '(max-width: 720px)';

/** 挂在外壳内容区的探针：外壳第一次提交后立刻把整块 DOM 存下来，早于外壳里读真实窗口的副作用。 */
function FirstFrameProbe({ onFirstCommit }: { onFirstCommit: (shell: HTMLElement) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const shell = ref.current?.closest('.research-shell');
    if (shell) onFirstCommit(shell as HTMLElement);
    // 只看第一次提交
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createElement('div', { ref });
}

describe('投研外壳的侧栏', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockPathname.value = '/view/index-levels';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
  });

  /** 页面内容里的一个控件：被盖住的内容里本来就有拿得到焦点的东西。 */
  const contentControl = () =>
    container.querySelector<HTMLButtonElement>('.research-content button');

  /** 按给定的窗口宽度挂载（或按当前路由重渲染）外壳。 */
  async function mount(narrow: boolean): Promise<void> {
    mockedUseMediaQuery.mockImplementation((query: string) => query === NARROW_QUERY && narrow);
    await act(async () => {
      root.render(
        createElement(ResearchShell, null, createElement('button', { type: 'button' }, '内容'))
      );
      for (let tick = 0; tick < 4; tick += 1) await Promise.resolve();
    });
  }

  const rail = () => container.querySelector<HTMLElement>('.research-rail');
  const stage = () => container.querySelector<HTMLElement>('.research-stage');
  const toggle = () => container.querySelector<HTMLButtonElement>('.research-rail-toggle');
  const backdrop = () => container.querySelector<HTMLButtonElement>('.rail-backdrop');
  const closeButton = () => container.querySelector<HTMLButtonElement>('.research-rail-close');
  const links = () => Array.from(container.querySelectorAll<HTMLAnchorElement>('.research-rail nav a'));
  const click = async (node: HTMLElement | null, init: MouseEventInit = {}) => {
    await act(async () => {
      // cancelable：链接的默认跳转要拦得下来（测试环境不支持导航）
      node?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }));
    });
  };
  /** 按一个键，返回这次按键有没有被拦下（测试环境不会真的移动焦点）。 */
  const press = async (key: string, shiftKey = false): Promise<boolean> => {
    const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true });
    await act(async () => {
      document.dispatchEvent(event);
    });
    return event.defaultPrevented;
  };
  const openDrawer = async () => {
    await mount(true);
    await click(toggle());
  };

  it('宽屏默认展开，折叠按钮在展开与收起之间切换，没有遮罩和关闭按钮', async () => {
    await mount(false);

    expect(rail()?.className).toBe('research-rail');
    expect(toggle()?.getAttribute('aria-expanded')).toBe('true');
    expect(toggle()?.getAttribute('aria-label')).toBe('收起菜单');
    expect(backdrop()).toBeNull();
    expect(closeButton()).toBeNull();
    expect(stage()?.getAttribute('aria-hidden')).toBeNull();

    await click(toggle());

    expect(rail()?.className).toBe('research-rail is-collapsed');
    const home = rail()?.querySelector('a[href="/"]');
    expect(home?.textContent).toBe('家禾');
    expect(home?.getAttribute('aria-label')).toBe('家禾，返回首页');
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
    expect(closeButton()).toBeNull();
    // 窄屏只看是否点开，不看宽屏的折叠标记
    expect(rail()?.classList.contains('is-collapsed')).toBe(false);
    expect(rail()?.classList.contains('is-mobile-open')).toBe(false);
  });

  it('窄屏点开后：侧栏盖在内容上、带遮罩和关闭按钮，按对话框对待，被盖住的内容对读屏隐藏、拿不到焦点', async () => {
    await openDrawer();

    expect(rail()?.className).toBe('research-rail is-mobile-open');
    expect(rail()?.getAttribute('role')).toBe('dialog');
    expect(rail()?.getAttribute('aria-modal')).toBe('true');
    expect(toggle()?.getAttribute('aria-expanded')).toBe('true');
    expect(backdrop()?.getAttribute('aria-label')).toBe('关闭菜单');
    expect(closeButton()?.getAttribute('aria-label')).toBe('关闭菜单');
    expect(stage()?.getAttribute('aria-hidden')).toBe('true');
    // 整块内容设为 inert：页面里的代码把焦点移到它上面也不生效（浏览器来保证，这里只核对标记）
    expect(stage()?.hasAttribute('inert')).toBe(true);
  });

  it('点开后焦点移进侧栏：落在关闭按钮上，不会留在遮罩底下的折叠按钮上', async () => {
    await openDrawer();

    expect(document.activeElement).toBe(closeButton());
    expect(document.activeElement).not.toBe(toggle());
  });

  it('打开期间 Tab 只在侧栏里循环，到不了被盖住的页面内容', async () => {
    await openDrawer();
    expect(document.activeElement).toBe(closeButton());
    // 被盖住的内容整块 inert，是浏览器在挡；这里核对侧栏自己的首尾循环
    expect(stage()?.hasAttribute('inert')).toBe(true);

    // 在关闭按钮上往前走一步不该被拦：顺其自然，下一步就是侧栏里的「家禾首页」
    expect(await press('Tab')).toBe(false);

    const allLinks = links();
    const last = allLinks[allLinks.length - 1];
    await act(async () => {
      last.focus();
    });
    // 从最后一项再往后就被拦下、绕回第一项（关闭按钮）
    expect(await press('Tab')).toBe(true);
    expect(document.activeElement).toBe(closeButton());

    // 在第一项上往前同样绕到最后一项
    expect(await press('Tab', true)).toBe(true);
    expect(document.activeElement).toBe(last);

    await press('Escape');

    expect(backdrop()).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it('焦点被移到被盖住的内容里时按 Tab：拉回侧栏里，往后走回到第一项，往前走回到最后一项', async () => {
    await openDrawer();
    expect(stage()?.hasAttribute('inert')).toBe(true);
    // 真实浏览器里 inert 让内容拿不到焦点；这里模拟「页面里的代码把焦点挪了过去」
    await act(async () => {
      contentControl()?.focus();
    });
    expect(document.activeElement).toBe(contentControl());

    expect(await press('Tab')).toBe(true);
    expect(document.activeElement).toBe(closeButton());

    await act(async () => {
      contentControl()?.focus();
    });
    expect(await press('Tab', true)).toBe(true);
    const allLinks = links();
    expect(document.activeElement).toBe(allLinks[allLinks.length - 1]);
  });

  it('侧栏开着时页面又弹出一个挂在页面主体下的窗口（比如登录窗）：键盘归它，侧栏不抢 Tab 和 Esc', async () => {
    await openDrawer();
    expect(document.activeElement).toBe(closeButton());
    // 弹窗挂在外壳之外、盖在侧栏上面，焦点已经进了弹窗
    const overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.innerHTML = '<button type="button">使用 GitHub 登录</button>';
    document.body.appendChild(overlay);
    const overlayButton = overlay.querySelector('button');
    try {
      await act(async () => {
        overlayButton?.focus();
      });

      // 从弹窗里按 Tab：侧栏不拦，焦点不会被拉回关闭按钮
      const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      await act(async () => {
        overlayButton?.dispatchEvent(tab);
      });
      expect(tab.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(overlayButton);

      // 从弹窗里按 Esc：侧栏不动，留给弹窗自己处理
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      await act(async () => {
        overlayButton?.dispatchEvent(escape);
      });
      expect(escape.defaultPrevented).toBe(false);
      expect(backdrop()).not.toBeNull();
      expect(rail()?.className).toBe('research-rail is-mobile-open');
    } finally {
      overlay.remove();
    }
  });

  it('登录窗已经挂上、焦点还在关闭按钮上时，按 Esc 不关侧栏', async () => {
    await openDrawer();
    const overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.innerHTML = '<button type="button">使用 GitHub 登录</button>';
    document.body.appendChild(overlay);
    try {
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      await act(async () => {
        closeButton()?.dispatchEvent(escape);
      });
      expect(escape.defaultPrevented).toBe(false);
      expect(backdrop()).not.toBeNull();
      expect(rail()?.className).toBe('research-rail is-mobile-open');
    } finally {
      overlay.remove();
    }
  });

  it('焦点落在遮罩上时，按 Esc 仍然收起侧栏', async () => {
    await openDrawer();
    await act(async () => {
      backdrop()?.focus();
    });
    expect(document.activeElement).toBe(backdrop());

    await press('Escape');

    expect(backdrop()).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it('侧栏开着时按 Esc 只关侧栏：页面里别的浮层挂在 document 上的 Esc 处理不会跟着触发', async () => {
    // 页面里的浮层（比如指数选择器的下拉）把自己的 Esc 处理挂在 document 上，而且比侧栏先挂上：
    // 侧栏要是只在冒泡阶段处理，就算它先喊停也拦不住这个先注册的监听器
    const pageEsc = jest.fn();
    document.addEventListener('keydown', pageEsc);
    try {
      await openDrawer();
      await act(async () => {
        closeButton()?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
        );
      });

      expect(backdrop()).toBeNull();
      expect(pageEsc).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', pageEsc);
    }
  });

  it('点关闭按钮、点遮罩、按 Esc 都会收起，解除对内容的隔离，焦点回到折叠按钮', async () => {
    await openDrawer();
    await click(closeButton());
    expect(backdrop()).toBeNull();
    expect(closeButton()).toBeNull();
    expect(stage()?.getAttribute('aria-hidden')).toBeNull();
    expect(stage()?.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(toggle());

    await click(toggle());
    await click(backdrop(), { button: 0 });
    expect(backdrop()).toBeNull();
    expect(document.activeElement).toBe(toggle());

    await click(toggle());
    await press('Escape');
    expect(backdrop()).toBeNull();
    expect(rail()?.className).toBe('research-rail');
    expect(document.activeElement).toBe(toggle());
  });

  it('侧栏盖在内容上时点了菜单项：收起，焦点回到折叠按钮', async () => {
    await openDrawer();

    await click(links()[1]);

    expect(rail()?.className).toBe('research-rail');
    expect(backdrop()).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it('侧栏本来就收着时点菜单图标：只切页面，不把新页面的焦点抢到折叠按钮上', async () => {
    await mount(true);
    const link = links()[1];
    await act(async () => {
      link.focus();
    });

    await click(link);

    expect(rail()?.className).toBe('research-rail');
    expect(document.activeElement).not.toBe(toggle());
  });

  it('按住修饰键点菜单项是在新标签里打开：侧栏不动', async () => {
    await openDrawer();

    await click(links()[1], { metaKey: true });

    expect(rail()?.className).toBe('research-rail is-mobile-open');
    expect(backdrop()).not.toBeNull();
  });

  it('路由变了就收起（浏览器前进、后退）：遮罩不会留在目标页上，也不抢焦点', async () => {
    await openDrawer();
    expect(backdrop()).not.toBeNull();

    mockPathname.value = '/view/grid';
    await mount(true);

    expect(rail()?.className).toBe('research-rail');
    expect(backdrop()).toBeNull();
    expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).not.toBe(toggle());
  });

  it('窗口跨过断点后回到那个宽度的默认状态，不把窄屏的点开状态带进宽屏', async () => {
    await openDrawer();
    expect(rail()?.className).toBe('research-rail is-mobile-open');

    await mount(false);
    expect(rail()?.className).toBe('research-rail');
    expect(backdrop()).toBeNull();

    await mount(true);
    expect(rail()?.className).toBe('research-rail');
    expect(backdrop()).toBeNull();
  });

  it('侧栏开着时窗口变宽、跨过断点：侧栏收起、解除隔离，焦点从随之卸载的关闭按钮交还给折叠按钮', async () => {
    await openDrawer();
    expect(document.activeElement).toBe(closeButton());

    await mount(false);

    expect(closeButton()).toBeNull();
    expect(stage()?.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(toggle());
  });

  it('侧栏开着、焦点在菜单项上时窗口变宽：菜单项还在，焦点不挪走', async () => {
    await openDrawer();
    const link = links()[1];
    await act(async () => {
      link.focus();
    });

    await mount(false);

    expect(closeButton()).toBeNull();
    expect(links()[1]).toBe(link);
    expect(document.activeElement).toBe(link);
  });

  it('宽屏时焦点在菜单项上、窗口变窄：链接还是原来那个节点，焦点不丢', async () => {
    await mount(false);
    const link = links()[1];
    await act(async () => {
      link.focus();
    });

    await mount(true);

    expect(links()[1]).toBe(link);
    expect(document.activeElement).toBe(link);
  });

  it('宽屏收起侧栏时菜单项换成只带图标的写法：链接还是原来那个节点，焦点不丢', async () => {
    await mount(false);
    const link = links()[1];
    await act(async () => {
      link.focus();
    });

    await click(toggle());

    expect(rail()?.className).toBe('research-rail is-collapsed');
    expect(links()[1]).toBe(link);
    expect(document.activeElement).toBe(link);
  });

  it('窄屏收起后菜单只剩图标，但六个入口都还在、各自带着给读屏用的名称', async () => {
    await mount(true);

    expect(links().map((link) => link.getAttribute('href'))).toEqual([
      '/view/sunburst',
      '/view/grid',
      '/view/index-levels',
      '/view/real-estate',
      '/view/economy',
      '/view/glossary',
    ]);
    links().forEach((link) => expect(link.getAttribute('aria-label')).not.toBeNull());
    expect(container.querySelector('a[aria-label="点位跟踪"]')?.getAttribute('aria-current')).toBe('page');
  });

  it('首帧（脚本还没执行、读不到窗口宽度）：不报「展开还是收起」，不给读屏和样式兜底对不上的状态', async () => {
    // 窄屏的收起样子由样式兜底；首帧的按钮不能说「已展开」
    mockedUseMediaQuery.mockReturnValue(true);
    const firstFrames: string[] = [];

    await act(async () => {
      root.render(
        createElement(
          ResearchShell,
          null,
          createElement(FirstFrameProbe, { onFirstCommit: (shell) => firstFrames.push(shell.outerHTML) })
        )
      );
    });

    expect(firstFrames).toHaveLength(1);
    expect(firstFrames[0]).not.toContain('aria-expanded');
    expect(firstFrames[0]).toContain('aria-label="菜单"');
    expect(firstFrames[0]).not.toContain('is-mobile-open');
    expect(firstFrames[0]).not.toContain('rail-backdrop');
    // 挂载后校正为真实状态
    expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
    expect(toggle()?.getAttribute('aria-label')).toBe('展开菜单');
  });
});
