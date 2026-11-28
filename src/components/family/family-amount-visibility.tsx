'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

const FamilyAmountVisibilityContext = createContext<boolean | null>(null);

/** localStorage 持久化键：家庭财务三页（总览/记账/保单）共享的金额显隐状态。 */
const AMOUNTS_VISIBLE_STORAGE_KEY = 'family-finance:amounts-visible';

/** 跨挂载实例的订阅者：任一处切换，同会话内所有实例同步。 */
const sharedListeners = new Set<(visible: boolean) => void>();

/**
 * 读取持久化的显隐状态（localStorage 是唯一事实源）；
 * 读取失败（SSR / 隐私模式 / storage 被禁用）按默认隐藏处理。
 */
function readSharedAmountsVisible(): boolean {
  try {
    return window.localStorage.getItem(AMOUNTS_VISIBLE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * 写入共享状态并广播订阅者；写入失败时仅广播（storage 故障下本次会话仍保持一致）。
 */
function writeSharedAmountsVisible(visible: boolean): void {
  try {
    window.localStorage.setItem(AMOUNTS_VISIBLE_STORAGE_KEY, visible ? '1' : '0');
  } catch {
    // localStorage 不可用：忽略，退化为会话内共享
  }
  // forEach 而非 for...of：tsconfig target 下 Set 迭代需要 downlevelIteration
  sharedListeners.forEach(listener => listener(visible));
}

/**
 * 家庭财务金额可见性 Provider。
 * value=true 显示真实金额；false 时展示层走 ****。
 */
export function FamilyAmountVisibilityProvider({
  value,
  children,
}: {
  value: boolean;
  children: ReactNode;
}) {
  return (
    <FamilyAmountVisibilityContext.Provider value={value}>
      {children}
    </FamilyAmountVisibilityContext.Provider>
  );
}

/**
 * 读取金额是否可见。
 * 无 Provider 时默认 true（未接入显隐的页面保持明文）。
 */
export function useFamilyAmountVisibility(): boolean {
  const ctx = useContext(FamilyAmountVisibilityContext);
  return ctx ?? true;
}

/**
 * 金额显隐共享状态：总览 / 记账 / 保单三页读写同一份。
 *
 * - localStorage 持久化（key：`family-finance:amounts-visible`），切换页面不再重置；
 * - 读写均 try/catch，storage 不可用时退化为会话内（内存广播）共享；
 * - 默认隐藏（false）：金额明文不落盘是既有隐私底线，仅显式打开才持久化；
 * - 初始渲染固定 false，挂载后再对齐持久化值——与 SSR 输出一致避免水合错位，
 *   且偏差方向是「先遮后显」，不会闪露金额。
 */
export function useFamilyAmountVisibilityState(): [
  boolean,
  (update: boolean | ((prev: boolean) => boolean)) => void,
] {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(readSharedAmountsVisible());
    const listener = (next: boolean) => setVisible(next);
    sharedListeners.add(listener);
    // 跨标签页同步：storage 事件只在其他标签页写入本键时触发本页刷新，
    // 避免一个标签页隐藏、另一个还停留在明文（隐私底线不因多开而击穿）
    const onStorage = (e: StorageEvent): void => {
      if (e.key === AMOUNTS_VISIBLE_STORAGE_KEY) {
        setVisible(readSharedAmountsVisible());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      sharedListeners.delete(listener);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setVisibleShared = useCallback(
    (update: boolean | ((prev: boolean) => boolean)) => {
      // 以内存态为基准计算下一个值：localStorage 写入失败（隐私模式/配额）时
      // 本次会话的切换仍然生效，不会卡死在单一状态
      const next = typeof update === 'function' ? update(visible) : update;
      setVisible(next);
      writeSharedAmountsVisible(next);
    },
    [visible]
  );

  return [visible, setVisibleShared];
}
