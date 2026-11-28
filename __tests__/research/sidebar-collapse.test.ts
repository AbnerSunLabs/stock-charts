import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  persistSidebarCollapsed,
  readSidebarCollapsedPreference,
  resolveSidebarCollapsed,
  SIDEBAR_COLLAPSED_STORAGE_KEY,
} from '@/components/research/sidebar-collapse';

describe('resolveSidebarCollapsed', () => {
  it('用户记忆优先：存了收起/展开就按记忆来，不受视口影响', () => {
    expect(resolveSidebarCollapsed('1', false)).toBe(true);
    expect(resolveSidebarCollapsed('0', true)).toBe(false);
  });

  it('无记忆时窄屏默认收起、宽屏默认展开', () => {
    expect(resolveSidebarCollapsed(null, true)).toBe(true);
    expect(resolveSidebarCollapsed(null, false)).toBe(false);
  });

  it('存储值非法时视同无记忆，回落到视口默认', () => {
    expect(resolveSidebarCollapsed('yes', true)).toBe(true);
    expect(resolveSidebarCollapsed('yes', false)).toBe(false);
  });
});

describe('折叠偏好持久化', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('写入后可读回约定值', () => {
    persistSidebarCollapsed(true);
    expect(readSidebarCollapsedPreference()).toBe('1');
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY)).toBe('1');
    persistSidebarCollapsed(false);
    expect(readSidebarCollapsedPreference()).toBe('0');
  });

  it('存储不可用时读写静默降级、不抛错', () => {
    const getItemSpy = jest
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new Error('storage denied');
      });
    expect(readSidebarCollapsedPreference()).toBeNull();
    getItemSpy.mockRestore();

    const setItemSpy = jest
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('storage denied');
      });
    expect(() => persistSidebarCollapsed(true)).not.toThrow();
    setItemSpy.mockRestore();
  });
});

describe('ResearchShell 折叠偏好接线契约', () => {
  const source = readFileSync(
    join(process.cwd(), 'src/components/research/research-shell.tsx'),
    'utf8'
  );

  it('SSR 首帧固定展开，挂载后按记忆/窄屏恢复，手动切换会持久化', () => {
    // 首帧 useState(false) 与服务端输出一致，避免水合不一致
    expect(source).toContain('useState(false)');
    // 恢复与持久化都走收口的偏好模块
    expect(source).toContain('resolveSidebarCollapsed');
    expect(source).toContain('readSidebarCollapsedPreference');
    expect(source).toContain('persistSidebarCollapsed');
    // 窄屏判定在挂载 effect 内读 matchMedia，不在渲染期读浏览器环境
    expect(source).toContain('window.matchMedia');
  });
});
