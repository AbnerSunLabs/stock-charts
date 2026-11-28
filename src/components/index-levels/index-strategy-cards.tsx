'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { GridPortfolioCard, toPortfolioCardView, type PortfolioCardView } from '@/components/grid/grid-portfolio-card';
import { extractEtfCode } from '@/lib/grid/grid-board-close-quote';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { fetchLatestEtfCloses } from '@/lib/supabase/etf-daily-repository';
import type { TrackingEtf } from '@/lib/supabase/etf-pool-repository';
import { GridStrategyRepository } from '@/lib/supabase/grid-strategy-repository';
import { GridStrategyTradeRepository } from '@/lib/supabase/grid-strategy-trade-repository';

import '@/app/(research)/view/grid/grid.css';

/**
 * 把组合里跟踪当前指数的策略卡原样放在点位页。未登录时不显示。
 */
export function IndexStrategyCards({ funds }: { funds: TrackingEtf[] }) {
  const router = useRouter();
  const [views, setViews] = useState<PortfolioCardView[]>([]);
  const [ready, setReady] = useState(false);
  const codes = funds.map(fund => fund.code).join(',');

  useEffect(() => {
    const watched = new Set(codes.split(',').filter(Boolean));
    if (watched.size === 0) {
      setViews([]);
      setReady(true);
      return undefined;
    }
    let cancelled = false;
    setReady(false);
    const client = createBrowserSupabaseClient();
    // catch 兜底：任何未预期异常都不能以未捕获 rejection 打断页面
    void loadStrategyCards(client, watched)
      .then(next => {
        if (!cancelled) {
          setViews(next);
          setReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setViews([]);
          setReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [codes]);

  const held = new Set(views.map(view => extractEtfCode(view.s.symbol)).filter(Boolean));
  const unmatched = ready ? funds.filter(fund => !held.has(fund.code)) : [];
  if (views.length === 0 && unmatched.length === 0) return null;

  return (
    // 状态变化：数据就绪整块插入 = 走全局统一入场（淡入 + 轻微上浮，token 见 globals.css）。
    <div className="index-strategy-cards motion-enter">
      {views.length > 0 ? (
        <div className="grid-shell">
          {views.map(view => (
            <GridPortfolioCard
              key={view.s.id}
              view={view}
              onOpenCalculator={id => router.push(`/view/grid?tab=calc&strategy=${id}`)}
              onOpenJournal={id => router.push(`/view/grid?tab=journal&strategy=${id}`)}
            />
          ))}
        </div>
      ) : null}
      {unmatched.length > 0 ? <TrackingFundCard funds={unmatched} /> : null}
    </div>
  );
}

function TrackingFundCard({ funds }: { funds: TrackingEtf[] }) {
  return (
    <section className="card funds-card" aria-label="跟踪这只指数的 ETF">
      <h2>跟踪这只指数的 ETF</h2>
      {funds.map(fund => (
        <div className="fund" key={fund.code}>
          <div>
            <b>{fund.name}</b>
            <span>{fund.code}</span>
          </div>
        </div>
      ))}
    </section>
  );
}

async function loadStrategyCards(
  client: ReturnType<typeof createBrowserSupabaseClient>,
  watched: Set<string>
): Promise<PortfolioCardView[]> {
  try {
    // getSession 也纳入兜底：网络故障时 auth-js 会 reject
    // （内部 response 为 undefined 读 result.ok 即崩），不接住会变成未捕获异常打断点位页
    const { data } = await client.auth.getSession();
    if (!data.session) return [];
    const strategies = await new GridStrategyRepository(client).listAll();
    const matched = strategies.filter(strategy => {
      const code = extractEtfCode(strategy.symbol);
      return code != null && watched.has(code);
    });
    if (matched.length === 0) return [];
    const trades = await new GridStrategyTradeRepository(client).list();
    // 行情拉取失败不整组降级：卡片照常渲染，收盘格标注「获取失败」
    // （与组合看板同一呈现，避免两处表面同输入不同果）
    const closes = await fetchLatestEtfCloses(
      client,
      matched.map(strategy => extractEtfCode(strategy.symbol)).filter((code): code is string => code != null)
    ).catch(() => null);
    return matched.map(strategy => {
      const code = extractEtfCode(strategy.symbol);
      return toPortfolioCardView(strategy, trades, code ? closes?.get(code) : undefined, {
        quoteFailed: closes == null && code != null,
      });
    });
  } catch {
    // 读不到会话或行情时按"无跟踪卡片"降级，不阻断点位页
    return [];
  }
}
