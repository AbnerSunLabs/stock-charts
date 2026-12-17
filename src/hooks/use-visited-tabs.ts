'use client';

import { useState } from 'react';

/**
 * 第一次进入才记入。已经访问过则返回原数组，避免无意义的渲染。
 */
export function rememberVisitedTab<T extends string>(
  visited: readonly T[],
  active: T
): readonly T[] {
  if (visited.includes(active)) return visited;
  return [...visited, active];
}

/**
 * 页签懒挂载：到过的分区留在列表里，调用方据此保持挂载、只隐藏。
 * 在渲染期间写入，避免「先藏起旧页、新页还没挂上」空一帧。
 */
export function useVisitedTabs<T extends string>(active: T): readonly T[] {
  const [visited, setVisited] = useState<readonly T[]>(() => [active]);
  const next = rememberVisitedTab(visited, active);
  if (next !== visited) setVisited(next);
  return next;
}
