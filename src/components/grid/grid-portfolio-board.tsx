'use client';

import { GridPortfolioCard, toPortfolioCardView } from '@/components/grid/grid-portfolio-card';
import { ResourceLoadNotice } from '@/components/shared/resource-load-notice';
import { useGridEtfIndexes } from '@/hooks/use-grid-etf-indexes';
import { useGridLatestCloses } from '@/hooks/use-grid-latest-close';
import { formatGridAmount, formatSignedGridAmount } from '@/lib/grid/format-grid-amount';
import { extractEtfCode } from '@/lib/market/market-primitives';
import { MOTION, isReducedMotion } from '@/lib/motion';
import { resolveResourceView, type ResourceView } from '@/lib/resource-view';
import type { GridStrategyTrade } from '@/types/grid-strategy-trade';
import type { SavedGridStrategyV1 } from '@/types/grid-strategy-storage';
import { Button, Card, Empty, Input, Select } from 'antd';
import type { ReactNode } from 'react';
import { Flip } from 'gsap/Flip';
import { gsap } from 'gsap';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

/** 搜索防抖节流（交互节流时长，非动效时长，不走 motion token） */
const SEARCH_DEBOUNCE_MS = 150;

export interface GridPortfolioBoardProps {
  strategies: SavedGridStrategyV1[];
  trades: GridStrategyTrade[];
  loading?: boolean;
  /** 是否已完成至少一次成功拉取。不传视为已确认，避免旧调用方被骨架挡住。 */
  fetched?: boolean;
  /** 策略列表加载失败。刷新失败时保留上次策略。 */
  loadError?: string | null;
  /** 成交流水加载失败。不把策略空列表伪装成看板失败。 */
  tradesError?: string | null;
  onRetry?: () => void;
  /** 空态快捷跳转计算器 */
  onGoCalculator?: () => void;
  /** 正在打开进计算器的策略 id，对应卡片按钮转 loading */
  openingStrategyId?: string | null;
  /** 页签被隐藏时不请求收盘价；重新露出再拉，避免保活期间空转 */
  active?: boolean;
  onOpenCalculator: (strategyId: string) => void;
  onOpenJournal: (strategyId: string) => void;
  onEdit?: (strategy: SavedGridStrategyV1) => void;
}

type BoardSort = 'maxLoss' | 'occupied' | 'realized';

/** Flip 前置状态：在触发重排的状态更新之前捕获（此时 DOM 仍是旧布局） */
type BoardFlipState = ReturnType<typeof Flip.getState>;

/** 看板 KPI 汇总值 */
interface BoardKpis {
  maxCapital: number;
  maxLoss: number;
  dd: number;
  realized: number;
  buyCost: number;
}

/**
 * 搜索防抖 + 应用前回调：连续敲键只应用最后一次，
 * onBeforeApply 用于在 setSearch 提交前捕获卡片旧位置（Flip 前置状态）。
 * 值未变化时跳过，避免残留过期的 Flip 前置状态。
 */
function useDebouncedSearch(onBeforeApply: () => void) {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const appliedRef = useRef('');

  useEffect(() => {
    if (searchInput === appliedRef.current) return;
    const timer = window.setTimeout(() => {
      appliedRef.current = searchInput;
      onBeforeApply();
      setSearch(searchInput);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput, onBeforeApply]);

  return { searchInput, setSearchInput, search };
}

/** 加载骨架：与真实 KPI/卡片同构（复用看板栅格），扫光走全局 .motion-skeleton */
export function BoardSkeleton() {
  return (
    <div className="grid-portfolio-board" role="status" aria-busy="true">
      <p className="sr-only">正在读取组合看板…</p>
      <div className="grid-portfolio-board__summary">
        {[0, 1, 2, 3, 4].map(index => (
          <div key={index} className="grid-portfolio-board__sk-summary-item">
            <div className="motion-skeleton grid-portfolio-board__sk-bar grid-portfolio-board__sk-bar--label" />
            <div className="motion-skeleton grid-portfolio-board__sk-bar grid-portfolio-board__sk-bar--value" />
          </div>
        ))}
      </div>
      <div className="grid-portfolio-board__cards">
        {[0, 1, 2].map(index => (
          <div key={index} className="grid-portfolio-board__sk-card" aria-hidden>
            <div className="motion-skeleton grid-portfolio-board__sk-bar grid-portfolio-board__sk-bar--title" />
            <div className="grid-portfolio-board__sk-quotes">
              {[0, 1, 2].map(cell => (
                <div
                  key={cell}
                  className="motion-skeleton grid-portfolio-board__sk-quote"
                />
              ))}
            </div>
            <div className="motion-skeleton grid-portfolio-board__sk-bar grid-portfolio-board__sk-bar--line" />
            <div className="motion-skeleton grid-portfolio-board__sk-bar grid-portfolio-board__sk-bar--line" />
          </div>
        ))}
      </div>
    </div>
  );
}

function failureNotice(
  key: string,
  failedBefore: boolean,
  objectName: string,
  detail: string,
  loading: boolean | undefined,
  onRetry: (() => void) | undefined
): ReactNode {
  return (
    <ResourceLoadNotice
      key={key}
      message={failedBefore ? `${objectName}刷新失败` : `${objectName}加载失败`}
      description={detail}
      loading={loading}
      onReload={onRetry}
    />
  );
}

function BoardLoadNotices({
  view,
  loadError,
  tradesError,
  tradeCount,
  loading,
  onRetry,
}: {
  view: ResourceView;
  loadError?: string | null;
  tradesError?: string | null;
  tradeCount: number;
  loading?: boolean;
  onRetry?: () => void;
}): ReactNode {
  const notices: ReactNode[] = [];
  if (view.phase === 'error') {
    notices.push(
      failureNotice('board', false, '组合看板', loadError || '请稍后重新加载', loading, onRetry)
    );
  } else if (view.staleError) {
    notices.push(
      failureNotice('board-stale', true, '组合看板', '当前显示上次结果', loading, onRetry)
    );
  }
  if (view.phase !== 'error' && tradesError) {
    const kept = tradeCount > 0;
    notices.push(
      failureNotice(
        'trades',
        kept,
        '成交流水',
        kept ? '当前显示上次结果' : '请稍后重新加载',
        loading,
        onRetry
      )
    );
  }
  if (notices.length === 0) return null;
  return <div className="mb-3 flex flex-col gap-3">{notices}</div>;
}

/** 顶部 KPI 汇总行：数值变化（收盘价到达/记账）以 small 档微闪淡入 */
function BoardSummaryRow({ kpis }: { kpis: BoardKpis }) {
  const items = [
    { label: '预计最大投入', value: formatGridAmount(kpis.maxCapital) },
    {
      label: '预计最大亏损',
      value: formatGridAmount(kpis.maxLoss),
      color: 'var(--loss)',
    },
    {
      label: '最大亏损幅度',
      value: `${kpis.dd.toFixed(1)}%`,
      color: 'var(--loss)',
    },
    {
      label: '已实现收益',
      value: formatSignedGridAmount(kpis.realized),
      color:
        kpis.realized > 0
          ? 'var(--profit)'
          : kpis.realized < 0
            ? 'var(--loss)'
            : undefined,
    },
    { label: '买入成本价', value: formatGridAmount(kpis.buyCost) },
  ];

  return (
    <div className="grid-portfolio-board__summary">
      {items.map(item => (
        <div
          key={item.label}
          className="grid-portfolio-board__summary-item rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--ds-shadow-md)]"
        >
          <div className="mb-2 text-xs font-medium text-[var(--muted-foreground)]">
            {item.label}
          </div>
          <div
            key={item.value}
            className="grid-value-swap grid-portfolio-board__summary-value font-mono text-xl font-semibold tabular-nums tracking-tight"
            style={{ color: item.color ?? 'var(--foreground)' }}
          >
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * 组合看板：KPI + 策略卡片。搜索/排序重排用 GSAP Flip 平滑搬运。
 */
export function GridPortfolioBoard({
  strategies,
  trades,
  loading,
  fetched,
  loadError,
  tradesError,
  onRetry,
  onGoCalculator,
  openingStrategyId,
  onOpenCalculator,
  onOpenJournal,
  onEdit,
  active = true,
}: GridPortfolioBoardProps) {
  const [sort, setSort] = useState<BoardSort>('maxLoss');
  const strategySymbols = useMemo(
    () => strategies.map(s => s.symbol),
    [strategies]
  );
  const getEtfIndex = useGridEtfIndexes(strategySymbols, active);
  const closes = useGridLatestCloses(strategySymbols, strategies, active);
  const cardsRef = useRef<HTMLDivElement>(null);
  const flipStateRef = useRef<BoardFlipState | null>(null);

  const cards = useMemo(() => {
    return strategies.map(strategy => {
      const code = extractEtfCode(strategy.symbol);
      return toPortfolioCardView(strategy, trades, code ? closes.get(code) : undefined);
    });
  }, [strategies, trades, closes]);

  const kpis = useMemo<BoardKpis>(() => {
    let maxCapital = 0;
    let maxLoss = 0;
    let realized = 0;
    let buyCost = 0;
    for (const c of cards) {
      maxCapital += c.maxCapital;
      maxLoss += c.maxLoss;
      realized += c.latestProfit;
      buyCost += c.st.occupied;
    }
    const dd = maxCapital > 0 ? (maxLoss / maxCapital) * 100 : 0;
    return { maxCapital, maxLoss, dd, realized, buyCost };
  }, [cards]);

  /** 捕获卡片当前布局（必须在触发重排的 setState 之前调用） */
  const captureFlip = useCallback(() => {
    if (isReducedMotion() || !cardsRef.current) return;
    flipStateRef.current = Flip.getState(Array.from(cardsRef.current.children));
  }, []);

  const { searchInput, setSearchInput, search } = useDebouncedSearch(captureFlip);

  /** 排序切换：先捕获旧布局再改状态，提交后由 Flip.from 平滑搬运 */
  const handleSortChange = useCallback(
    (next: BoardSort) => {
      captureFlip();
      setSort(next);
    },
    [captureFlip]
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = cards.filter(({ s }) => {
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) || s.symbol.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sort === 'occupied') return b.st.occupied - a.st.occupied;
      if (sort === 'realized') return b.latestProfit - a.latestProfit;
      return b.maxLoss - a.maxLoss;
    });
  }, [cards, search, sort]);

  /* 搜索/排序重排：Flip 位移过渡；数据刷新等非用户触发的重排无前置状态，保持瞬时 */
  useLayoutEffect(() => {
    const state = flipStateRef.current;
    flipStateRef.current = null;
    if (!state || !cardsRef.current) return;
    Flip.from(state, {
      targets: Array.from(cardsRef.current.children),
      duration: MOTION.duration.medium,
      ease: MOTION.ease.standard,
      absolute: true,
      onEnter: elements =>
        gsap.fromTo(
          elements,
          { autoAlpha: 0 },
          {
            autoAlpha: 1,
            duration: MOTION.duration.small,
            ease: MOTION.ease.out,
          }
        ),
    });
  }, [visible]);

  const strategyView = resolveResourceView({
    fetched: fetched ?? !loading,
    loading: Boolean(loading),
    error: loadError ?? null,
    isEmpty: strategies.length === 0,
  });
  const loadNotices = (
    <BoardLoadNotices
      view={strategyView}
      loadError={loadError}
      tradesError={tradesError}
      tradeCount={trades.length}
      loading={loading}
      onRetry={onRetry}
    />
  );

  if (strategyView.phase === 'loading') {
    return <BoardSkeleton />;
  }

  if (strategyView.phase === 'error') {
    return <Card>{loadNotices}</Card>;
  }

  if (strategyView.phase === 'empty') {
    return (
      <Card>
        {loadNotices}
        <Empty description="还没有保存的策略，请先在计算器中生成并保存">
          {onGoCalculator ? (
            <Button type="primary" onClick={onGoCalculator}>
              去计算器创建
            </Button>
          ) : null}
        </Empty>
      </Card>
    );
  }

  return (
    <div className="grid-portfolio-board">
      {loadNotices}
      <BoardSummaryRow kpis={kpis} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-3 text-xs text-[var(--muted-foreground)]">
          <span>按策略平铺</span>
          <a
            className="grid-portfolio-board__ref"
            href="https://ashare.laoqianriritan.com/#panel-valuation"
            target="_blank"
            rel="noopener noreferrer"
          >
            宽基估值
          </a>
        </span>
        <div className="grid-portfolio-board__filters">
          <Select
            value={sort}
            onChange={handleSortChange}
            className="grid-portfolio-board__sort"
            options={[
              { value: 'maxLoss', label: '预计最大亏损' },
              { value: 'occupied', label: '已投入金额' },
              { value: 'realized', label: '已实现收益' },
            ]}
          />
          <Input.Search
            allowClear
            placeholder="搜索策略名或代码"
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            className="grid-portfolio-board__search"
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <Card>
          <Empty description="没有匹配的策略">
            <Button onClick={() => setSearchInput('')}>
              清除搜索
            </Button>
          </Empty>
        </Card>
      ) : (
        <div className="grid-portfolio-board__cards" ref={cardsRef}>
          {visible.map(view => (
            <GridPortfolioCard
              key={view.s.id}
              view={view}
              indexCode={getEtfIndex(view.s.symbol)}
              opening={openingStrategyId === view.s.id}
              onOpenCalculator={onOpenCalculator}
              onOpenJournal={onOpenJournal}
              onEdit={onEdit}
            />
          ))}
        </div>
      )}
    </div>
  );
}
