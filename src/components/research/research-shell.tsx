'use client';

import {
  BookOpenIcon,
  ChartLineIcon,
  ChartPieIcon,
  ChevronDownIcon,
  GlobeIcon,
  HomeIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  TableIcon,
} from '@/components/icons/line-icon';
import { Tooltip } from 'antd';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

import { UserMenu } from '@/components/auth/user-menu';
import { SiteTitle } from '@/components/brand/site-title';
import {
  RESEARCH_TOOLS,
  resolveResearchMenuKey,
} from '@/components/research/research-catalog';
import { useBrowserAuthUser } from '@/hooks/use-browser-auth-user';
import { useMediaQuery } from '@/hooks/use-media-query';
import { trapTabKey } from '@/lib/focus-trap';

import './research-shell.css';

/** 与 research-shell.css 的窄屏断点保持一致：这个宽度以下侧栏默认收起，点开后盖在内容上。 */
const NARROW_RAIL_QUERY = '(max-width: 720px)';

const TOOL_ICONS: Record<string, ReactNode> = {
  '/view/sunburst': <ChartPieIcon />,
  '/view/grid': <TableIcon />,
  '/view/index-levels': <ChartLineIcon />,
  '/view/glossary': <BookOpenIcon />,
  '/view/real-estate': <HomeIcon />,
  '/view/economy': <GlobeIcon />,
};

interface RailItem {
  href: string;
  label: string;
}

const RAIL_ITEMS: RailItem[] = RESEARCH_TOOLS.map((tool) => ({
  href: tool.href,
  label: tool.label,
}));

const EQUITY_GROUP_HREFS = new Set(['/view/sunburst', '/view/grid', '/view/index-levels']);

const EQUITY_RAIL_ITEMS: RailItem[] = RAIL_ITEMS.filter((item) =>
  EQUITY_GROUP_HREFS.has(item.href)
);

const STANDALONE_RAIL_ITEMS: RailItem[] = RAIL_ITEMS.filter(
  (item) => !EQUITY_GROUP_HREFS.has(item.href)
);

/** 一条菜单。扩展态带文字，收缩态只留图标，名称改由提示出现。 */
function RailLink({
  item,
  active,
  collapsed,
  nested = false,
  onNavigate,
}: {
  item: RailItem;
  active: boolean;
  collapsed: boolean;
  nested?: boolean;
  /** 普通点击（不含新标签打开用的修饰键）之后要做的事 */
  onNavigate: () => void;
}) {
  const className = [
    'research-rail-item',
    nested ? 'is-nested' : '',
    active ? 'is-active' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const link = (
    <Link
      href={item.href}
      className={className}
      aria-label={item.label}
      aria-current={active ? 'page' : undefined}
      onClick={(event) => {
        // 按住修饰键点是在新标签里打开，当前页的侧栏不用动
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        onNavigate();
      }}
    >
      <span className="research-rail-icon">{TOOL_ICONS[item.href]}</span>
      <span className="research-rail-label">{item.label}</span>
    </Link>
  );
  // 两种状态都包着名称提示，收起时才有内容：包装结构始终不变，收起或展开时链接节点不会被换掉，
  // 焦点正停在链接上（比如窗口刚跨过断点）也不会丢
  return (
    <Tooltip title={collapsed ? item.label : null} placement="right">
      {link}
    </Tooltip>
  );
}

/**
 * 左侧菜单。扩展态为图标加文字，收缩态只留图标。
 * `railClass` 由外壳按宽屏、窄屏各自的规则给出；`iconOnly` 只决定菜单项要不要挂名称提示。
 * 盖在内容上时（`onClose` 有值）在右上角多一个关闭按钮，排在最前，是焦点进入侧栏的第一站。
 */
function ResearchRail({
  pathname,
  railClass,
  iconOnly,
  onNavigate,
  onClose,
  railRef,
  closeRef,
}: {
  pathname: string;
  railClass: string;
  iconOnly: boolean;
  onNavigate: () => void;
  onClose?: () => void;
  railRef: RefObject<HTMLElement>;
  closeRef: RefObject<HTMLButtonElement>;
}) {
  const current = resolveResearchMenuKey(pathname);
  const [equityOpen, setEquityOpen] = useState(true);
  const showEquityItems = iconOnly || equityOpen;

  return (
    <aside
      ref={railRef}
      className={railClass}
      role={onClose ? 'dialog' : undefined}
      aria-modal={onClose ? true : undefined}
      aria-label="投研工具导航"
    >
      {onClose ? (
        <button
          ref={closeRef}
          type="button"
          className="research-rail-close"
          aria-label="关闭菜单"
          onClick={onClose}
        >
          <PanelLeftCloseIcon />
        </button>
      ) : null}
      <Tooltip title={iconOnly ? '家禾 · 返回首页' : null} placement="right">
        <Link className="research-rail-home" href="/" aria-label="家禾，返回首页">
          <SiteTitle />
        </Link>
      </Tooltip>
      <nav aria-label="投研工具">
        <div className="research-rail-group">
          {!iconOnly ? (
            <button
              type="button"
              className="research-rail-group-btn"
              aria-expanded={equityOpen}
              onClick={() => setEquityOpen((open) => !open)}
            >
              <span className="research-rail-group-label">股票基金</span>
              <span
                className={`research-rail-group-arrow${equityOpen ? ' is-open' : ''}`}
                aria-hidden="true"
              >
                <ChevronDownIcon />
              </span>
            </button>
          ) : null}
          {showEquityItems ? (
            <div className="research-rail-group-items">
              {EQUITY_RAIL_ITEMS.map((item) => (
                <RailLink
                  key={item.href}
                  item={item}
                  active={item.href === current}
                  collapsed={iconOnly}
                  nested={!iconOnly}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          ) : null}
        </div>
        {STANDALONE_RAIL_ITEMS.map((item) => (
          <RailLink
            key={item.href}
            item={item}
            active={item.href === current}
            collapsed={iconOnly}
            onNavigate={onNavigate}
          />
        ))}
      </nav>
    </aside>
  );
}

/**
 * 折叠按钮的双图标叠层：两枚图标常驻不卸载，
 * 由 is-folded 驱动 crossfade + 轻旋转，交代收起/展开的方向。
 */
function RailToggleIcon({ folded }: { folded: boolean }) {
  const className = folded ? 'research-toggle-icon is-folded' : 'research-toggle-icon';
  return (
    <span className={className} aria-hidden="true">
      <span className="research-toggle-icon-in">
        <PanelLeftCloseIcon />
      </span>
      <span className="research-toggle-icon-in">
        <PanelLeftOpenIcon />
      </span>
    </span>
  );
}

/**
 * 投研工具壳：左侧菜单，右侧内容。内容区顶栏按钮在扩展与收缩之间切换。
 * 宽屏默认展开，可手动收起；窄屏默认收起（由样式兜底，页面首帧就是收着的），
 * 点开后侧栏盖在内容上并带一层遮罩，内容的宽度前后不变。
 * 换页淡入挂在 .research-content 的直接子级上：路由内容或加载骨架换入即重播。
 */

/** 顶栏右侧已登录用户信息：跨投研工具统一展示头像、用户名与退出登录菜单。 */
function ResearchHeadUserSlot() {
  const { user, clearUser } = useBrowserAuthUser();
  if (!user) return null;
  return (
    <div className="research-head-right">
      <UserMenu user={user} onSignedOut={clearUser} />
    </div>
  );
}

/** 侧栏和内容区以外已经挂上的对话框。登录窗进场时焦点还停在侧栏上，也要把键盘交给它。 */
function foreignDialogOpen(rail: HTMLElement | null, stage: HTMLElement | null): boolean {
  // 先转成数组再找：项目的类型检查按 ES5 算，直接用 for...of 走节点列表会让生产构建失败
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
  return dialogs.some((dialog) => !rail?.contains(dialog) && !stage?.contains(dialog));
}

export function ResearchShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const narrow = useMediaQuery(NARROW_RAIL_QUERY);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  // 服务端渲染不知道窗口宽度：挂载前不报「展开还是收起」，免得和样式兜底的收起样子对不上
  const [mounted, setMounted] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLButtonElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  // 这次收起之后要不要把焦点交还折叠按钮
  const returnFocusRef = useRef(false);
  const expanded = narrow ? mobileOpen : !collapsed;
  const drawer = narrow && mobileOpen;

  // 最新的窗口宽度，供侧栏收起的收尾逻辑对照：布局效果先于普通副作用的清理执行
  const narrowNowRef = useRef(narrow);
  useLayoutEffect(() => {
    narrowNowRef.current = narrow;
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  // 窗口跨过断点后回到该宽度的默认状态，不把窄屏的点开状态带进宽屏
  useEffect(() => {
    setMobileOpen(false);
  }, [narrow]);

  // 路由变了（点了菜单项，或浏览器前进、后退）就收起盖在内容上的侧栏
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggle = useCallback(() => {
    if (narrow) setMobileOpen((open) => !open);
    else setCollapsed((value) => !value);
  }, [narrow]);

  // 侧栏收起后，焦点交还给折叠按钮，不停留在只剩图标的菜单里
  const closeDrawer = useCallback(() => {
    returnFocusRef.current = true;
    setMobileOpen(false);
  }, []);

  // 盖在内容上的侧栏是一个对话框：
  // - 被盖住的内容整块设为 inert，点不到、也拿不到焦点，页面里的代码把焦点移过去也不生效；
  // - 打开时焦点移进侧栏，Tab 只在侧栏里循环；
  // - Esc 只由它处理（在捕获阶段拦下），页面里别的浮层不会跟着一起关。
  //   例外是侧栏打开之后页面又弹出来、盖在它上面的窗口（登录窗）：键盘归那个窗口。
  useEffect(() => {
    if (!drawer) return undefined;
    const rail = railRef.current;
    const stage = stageRef.current;
    // 折叠按钮常驻在页面上，收起后它还是同一个节点
    const toggle = toggleRef.current;
    stage?.setAttribute('inert', '');
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      // 登录窗一类的顶层对话框已经挂上时，进场动画还没把焦点挪进去，键盘也归它
      if (foreignDialogOpen(rail, stage)) return;
      // 遮罩属于这层侧栏。焦点在侧栏、遮罩、被盖住的内容之外时，才把键盘让给别的浮层
      const active = document.activeElement;
      const inDrawer =
        active == null ||
        active === document.body ||
        active === document.documentElement ||
        Boolean(rail?.contains(active)) ||
        Boolean(stage?.contains(active)) ||
        active === backdropRef.current;
      if (!inDrawer) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeDrawer();
      } else if (event.key === 'Tab' && rail) {
        trapTabKey(rail, event);
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      // 先解除隔离，再把焦点交还折叠按钮：隔离没解除时它拿不到焦点
      stage?.removeAttribute('inert');
      // 用户自己关的（关闭按钮、遮罩、Esc、点菜单项）：交还。
      // 窗口跨过断点引起的收起：关闭按钮跟着卸载、焦点丢了才交还；焦点在菜单项上（它还在）就不动它。
      // 路由变化引起的收起不抢焦点
      const crossedBreakpoint = narrowNowRef.current !== narrow;
      const focusLost = document.activeElement === document.body;
      if (returnFocusRef.current || (crossedBreakpoint && focusLost)) toggle?.focus();
      returnFocusRef.current = false;
    };
  }, [drawer, closeDrawer, narrow]);

  // 窄屏只看是否点开（收起的样子由样式兜底），宽屏只看手动折叠；两套标记互不混用
  const railClass = narrow
    ? mobileOpen
      ? 'research-rail is-mobile-open'
      : 'research-rail'
    : collapsed
      ? 'research-rail is-collapsed'
      : 'research-rail';

  const currentKey = resolveResearchMenuKey(pathname);
  const activeToolLabel = RAIL_ITEMS.find((item) => item.href === currentKey)?.label;

  return (
    <div className="research-shell">
      {drawer ? (
        <button
          ref={backdropRef}
          type="button"
          className="rail-backdrop"
          tabIndex={-1}
          aria-label="关闭菜单"
          onClick={closeDrawer}
        />
      ) : null}
      <ResearchRail
        pathname={pathname}
        railClass={railClass}
        iconOnly={!expanded}
        onNavigate={() => {
          // 菜单本来就收着（窄屏直接点图标）时只清状态，不把新页面的焦点抢到折叠按钮上；
          // 盖在内容上时才连同焦点一起收起
          if (narrow && mobileOpen) closeDrawer();
        }}
        onClose={drawer ? closeDrawer : undefined}
        railRef={railRef}
        closeRef={closeRef}
      />
      <div ref={stageRef} className="research-stage" aria-hidden={drawer ? true : undefined}>
        <div className="research-head">
          <button
            ref={toggleRef}
            type="button"
            className="research-rail-toggle"
            aria-label={mounted ? (expanded ? '收起菜单' : '展开菜单') : '菜单'}
            aria-expanded={mounted ? expanded : undefined}
            onClick={toggle}
          >
            <RailToggleIcon folded={!expanded} />
          </button>
          <span className="research-head-title" aria-hidden="true">
            {activeToolLabel ? `投研工具 / ${activeToolLabel}` : '投研工具'}
          </span>
          <ResearchHeadUserSlot />
        </div>
        <div className="research-content">{children}</div>
      </div>
    </div>
  );
}
