'use client';

import { useCallback, useEffect, useRef } from 'react';
import { isReducedMotion } from '@/lib/motion-tokens';
import {
  startProgrammaticScroll,
  stopProgrammaticScroll,
  type ProgrammaticScrollRequest,
} from '@/lib/programmatic-scroll';

export type { ProgrammaticScrollRequest };

/**
 * 程序发起的滚动。从调用到滚动结束前，用户滚动、打字或把焦点移进别的字段，这次滚动就放弃。
 * 新的一次调用会取消上一次还没结束的。
 */
export function useProgrammaticScroll(): (request: ProgrammaticScrollRequest) => void {
  const cancelRef = useRef<(() => void) | null>(null);

  const cancel = useCallback(() => {
    cancelRef.current?.();
    cancelRef.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  return useCallback(
    (request: ProgrammaticScrollRequest) => {
      cancel();
      cancelRef.current = startProgrammaticScroll(request, {
        setTimeout: (handler, timeout) => window.setTimeout(handler, timeout),
        clearTimeout: id => window.clearTimeout(id),
        reducedMotion: isReducedMotion,
        stopScroll: stopProgrammaticScroll,
      });
    },
    [cancel]
  );
}
