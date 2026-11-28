/**
 * 投研壳侧栏折叠偏好：localStorage 持久化 + 首次访问窄屏默认收起。
 * 读写均包 try/catch，隐私模式等存储不可用时静默降级为会话内状态。
 */

/** 折叠偏好的存储键；值约定 '1'（收起）/ '0'（展开），其余视为无记忆 */
export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'research:sidebar-collapsed';

/** 窄屏判定媒体查询（<768px，与仓内既有 matchMedia 先例一致） */
export const SIDEBAR_NARROW_QUERY = '(max-width: 767px)';

/**
 * 由存储值与视口宽度解析初始折叠态。
 * @param stored localStorage 中的偏好（'1' / '0'），null 表示无记忆
 * @param isNarrowViewport 当前是否窄屏
 * @returns 初始折叠态：用户手动切换的记忆优先，无记忆时窄屏默认收起
 */
export function resolveSidebarCollapsed(
  stored: string | null,
  isNarrowViewport: boolean
): boolean {
  if (stored === '1') return true;
  if (stored === '0') return false;
  return isNarrowViewport;
}

/**
 * 读取折叠偏好；存储不可用（隐私模式等）时返回 null 静默降级。
 */
export function readSidebarCollapsedPreference(): string | null {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * 持久化用户手动切换的折叠偏好；失败时静默降级（仅当前会话生效）。
 */
export function persistSidebarCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(
      SIDEBAR_COLLAPSED_STORAGE_KEY,
      collapsed ? '1' : '0'
    );
  } catch {
    /* 隐私模式等存储不可用时静默降级 */
  }
}
