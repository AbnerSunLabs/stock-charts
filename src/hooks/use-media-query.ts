'use client';

import { useEffect, useState } from 'react';

/**
 * 当前窗口是否匹配一条媒体查询，窗口变化时同步更新。
 * @returns 是否匹配（服务端渲染的首帧、以及不支持 matchMedia 的环境一律为 false，挂载后校正）
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mql = window.matchMedia(query);
    const sync = () => setMatches(mql.matches);
    sync();
    mql.addEventListener('change', sync);
    return () => mql.removeEventListener('change', sync);
  }, [query]);

  return matches;
}
