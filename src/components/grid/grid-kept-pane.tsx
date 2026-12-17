'use client';

import type { ReactNode } from 'react';

/** 与切页时原先挂在外层的淡入相同。类名卸掉再挂上，动画才会重播，不必靠重挂载。 */
const GRID_TAB_FADE_CLASS =
  'animate-[viewFadeIn_var(--motion-duration-medium)_var(--motion-ease-out)_both]';

/**
 * 访问过的主页签保持挂载，切走用 hidden 藏起来（不参与 Tab，也不占高度）。
 * 重新露出时再挂上淡入类，交代「切到了哪一页」。
 */
export function GridKeptPane({
  shown,
  mounted,
  children,
}: {
  shown: boolean;
  mounted: boolean;
  children: ReactNode;
}): ReactNode {
  if (!mounted) return null;
  return (
    <div hidden={!shown} className={shown ? GRID_TAB_FADE_CLASS : undefined}>
      <div className={shown ? 'grid-tab-panel' : undefined}>{children}</div>
    </div>
  );
}
