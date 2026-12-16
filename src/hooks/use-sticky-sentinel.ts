'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';

/** 向上查找最近的纵向滚动容器；未命中时退回文档视口（null） */
function findVerticalScrollRoot(node: HTMLElement): HTMLElement | null {
  let parent = node.parentElement;
  while (
    parent &&
    parent !== document.body &&
    parent !== document.documentElement
  ) {
    const { overflowY } = window.getComputedStyle(parent);
    if (
      overflowY === 'auto' ||
      overflowY === 'scroll' ||
      overflowY === 'overlay'
    ) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

/** 读取滚动容器的上内边距（即 position: sticky; top: 0 的实际生效线偏移） */
function readPaddingTop(scrollRoot: HTMLElement | null): number {
  if (!scrollRoot) return 0;
  return parseFloat(window.getComputedStyle(scrollRoot).paddingTop) || 0;
}

/** 按当前滚动偏移与哨兵几何坐标判定是否已越过吸顶生效线 */
function computeStuckFromGeometry(
  sentinel: HTMLElement,
  scrollRoot: HTMLElement | null,
  paddingTop: number
): boolean {
  const scrolled = scrollRoot ? scrollRoot.scrollTop > 0 : window.scrollY > 0;
  if (!scrolled) return false;
  const rootTop = scrollRoot
    ? scrollRoot.getBoundingClientRect().top + paddingTop
    : 0;
  return sentinel.getBoundingClientRect().top < rootTop - 0.5;
}

/** 建立对齐吸顶生效线的交叉观察器，捕获上方内容展开/收起导致的非滚动位移 */
function observeStickyLine(
  sentinel: HTMLElement,
  scrollRoot: HTMLElement | null,
  paddingTop: number,
  onChange: (stuck: boolean) => void
): IntersectionObserver | null {
  if (typeof IntersectionObserver === 'undefined') return null;
  const observer = new IntersectionObserver(
    entries => {
      const entry = entries[0];
      if (!entry) return;
      const fallbackTop = scrollRoot
        ? scrollRoot.getBoundingClientRect().top + paddingTop
        : 0;
      const rootTop = entry.rootBounds?.top ?? fallbackTop;
      const scrolled = scrollRoot ? scrollRoot.scrollTop > 0 : window.scrollY > 0;
      onChange(
        scrolled &&
          !entry.isIntersecting &&
          entry.boundingClientRect.top < rootTop - 0.5
      );
    },
    {
      root: scrollRoot,
      rootMargin: `${-Math.round(paddingTop)}px 0px 0px 0px`,
      threshold: 0,
    }
  );
  observer.observe(sentinel);
  return observer;
}

/**
 * 通过粘性元素前的 1px 零占位哨兵检测吸顶态（isStuck）。
 * 结合 passive 滚动同步与 IntersectionObserver：滚动越线即时响应（仅在布尔值翻转时更新状态），
 * 且不受吸顶条自身视觉形变或后台标签帧节流影响。
 */
export function useStickySentinel(): [RefObject<HTMLDivElement>, boolean] {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const scrollRoot = findVerticalScrollRoot(sentinel);
    let paddingTop = readPaddingTop(scrollRoot);
    const update = (next: boolean) =>
      setIsStuck(prev => (prev === next ? prev : next));

    const syncFromGeometry = () =>
      update(computeStuckFromGeometry(sentinel, scrollRoot, paddingTop));

    let observer = observeStickyLine(sentinel, scrollRoot, paddingTop, update);
    const target: EventTarget = scrollRoot ?? window;
    target.addEventListener('scroll', syncFromGeometry, { passive: true });
    syncFromGeometry();

    const resizeObserver =
      scrollRoot && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            paddingTop = readPaddingTop(scrollRoot);
            observer?.disconnect();
            observer = observeStickyLine(sentinel, scrollRoot, paddingTop, update);
            syncFromGeometry();
          })
        : null;
    if (scrollRoot && resizeObserver) resizeObserver.observe(scrollRoot);

    return () => {
      target.removeEventListener('scroll', syncFromGeometry);
      observer?.disconnect();
      resizeObserver?.disconnect();
    };
  }, []);

  return [sentinelRef, isStuck];
}
