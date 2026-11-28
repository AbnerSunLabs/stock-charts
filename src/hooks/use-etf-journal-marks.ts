'use client';

import { useEffect, useRef, useState } from 'react';

import { App } from 'antd';

import {
  journalTradesToMarks,
  type EtfJournalMarks,
} from '@/lib/index-levels/etf-journal-marks';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { GridStrategyRepository } from '@/lib/supabase/grid-strategy-repository';
import { GridStrategyTradeRepository } from '@/lib/supabase/grid-strategy-trade-repository';

/** 页面还开着时，隔这段时间再对一次流水。 */
const JOURNAL_MARK_REFRESH_MS = 15_000;

/** 读取失败警示的退避窗口：轮询、聚焦、认证回调都会触发重读，失败风暴时不反复弹。 */
const JOURNAL_MARK_WARN_BACKOFF_MS = 60_000;

/** 警示文案常量：回退的是快照或空点位，说清「图上的买卖点」可能过期。 */
const JOURNAL_MARK_WARN_TEXT = '网格流水读取失败，图上买卖点可能不是最新';

/**
 * 已登录时读当前用户网格流水。
 * 回到标签页、窗口重新聚焦，或页面开着时每隔一段时间再读，流水变更会画到折线上。
 * 读取失败（断网、接口异常）回退快照的同时弹一次性警示，退避窗口内不重复弹，
 * 不再无声无息地把「失败」当成「未登录」。
 */
export function useEtfJournalMarks(etfCode?: string): EtfJournalMarks {
  const [state, setState] = useState<EtfJournalMarks>({ status: 'pending' });
  const { message } = App.useApp();
  const lastWarnedAtRef = useRef(0);

  useEffect(() => {
    if (!etfCode) {
      setState({ status: 'signed-out' });
      return undefined;
    }
    let cancelled = false;
    // 换标的后重置退避：新标的的首次失败仍应立刻提示
    lastWarnedAtRef.current = 0;
    const load = () => {
      void fetchJournalEtfMarks(etfCode)
        .then(next => {
          if (!cancelled) setState(next);
        })
        .catch(() => {
          if (!cancelled) {
            setState(current => (current.status === 'live' ? current : { status: 'signed-out' }));
            warnOncePerBackoff(message, lastWarnedAtRef, JOURNAL_MARK_WARN_BACKOFF_MS);
          }
        });
    };
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    load();
    document.addEventListener('visibilitychange', refreshIfVisible);
    window.addEventListener('focus', refreshIfVisible);
    const timer = window.setInterval(refreshIfVisible, JOURNAL_MARK_REFRESH_MS);
    const { data } = createBrowserSupabaseClient().auth.onAuthStateChange(() => load());
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', refreshIfVisible);
      window.removeEventListener('focus', refreshIfVisible);
      window.clearInterval(timer);
      data.subscription.unsubscribe();
    };
  }, [etfCode, message]);

  return state;
}

/**
 * 退避弹「网格流水读取失败」警示：backoffWindow 毫秒内最多弹一次。
 * ref 存上次弹出时间，0 表示本标的还没弹过。
 */
function warnOncePerBackoff(
  message: { warning: (content: string) => void },
  lastWarnedAtRef: { current: number },
  backoffWindow: number,
): void {
  const now = Date.now();
  if (now - lastWarnedAtRef.current < backoffWindow) return;
  lastWarnedAtRef.current = now;
  message.warning(JOURNAL_MARK_WARN_TEXT);
}

async function fetchJournalEtfMarks(etfCode: string): Promise<EtfJournalMarks> {
  const client = createBrowserSupabaseClient();
  const { data } = await client.auth.getSession();
  if (!data.session) return { status: 'signed-out' };
  const strategies = await new GridStrategyRepository(client).list();
  const trades = await new GridStrategyTradeRepository(client).list();
  return {
    status: 'live',
    marks: journalTradesToMarks(strategies, trades, etfCode),
  };
}
