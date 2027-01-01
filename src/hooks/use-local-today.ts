'use client';

import { useEffect, useState } from 'react';
import {
  msUntilNextLocalMidnight,
  todayISO,
} from '@/lib/family-finance/mortgage-date';

/**
 * 本地日历今日 YYYY-MM-DD，覆盖不关页跨天、休眠唤醒与切回标签页。
 */
export function useLocalToday(): string {
  const [todayDate, setTodayDate] = useState<string>(() => todayISO());

  useEffect(() => {
    let timer: number | null = null;
    const syncToday = () => {
      const next = todayISO();
      setTodayDate(prev => (prev === next ? prev : next));
    };
    const scheduleMidnight = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        syncToday();
        scheduleMidnight();
      }, msUntilNextLocalMidnight());
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncToday();
        scheduleMidnight();
      }
    };
    scheduleMidnight();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', syncToday);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', syncToday);
    };
  }, []);

  return todayDate;
}
