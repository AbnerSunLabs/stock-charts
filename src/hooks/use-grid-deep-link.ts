'use client';

import { normalizeJournalStrategyId } from '@/lib/grid/grid-journal-filter';
import { isGridStrategyNotFoundError } from '@/lib/supabase/grid-strategy-repository';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';

/** 网格主页签 */
export type GridMainTab = 'calc' | 'board' | 'journal';

type JournalStrategyFilter = string | 'all';

export interface UseGridDeepLinkParams {
  /** 当前用户 id；null 表示未登录或鉴权未完成，calc 深链需等它翻转后才能消费。
   *  按 id 驱动：鉴权层每次返回新对象（同 id）不应重复触发消费 effect */
  userId: string | null;
  /** 深链打开策略；resolve false 表示未真正打开（未登录/防重入/被取消跳过） */
  openStrategy: (id: string) => Promise<boolean>;
  /** 深链打开失败的提示出口（隔离 antd message，便于单测） */
  onOpenStrategyError: (error: unknown) => void;
  /** 看板策略列表加载中 */
  boardLoading: boolean;
  /** 看板策略列表是否成功加载过；失败不算，防止把失败当空列表归一深链筛选 */
  boardFetched: boolean;
  /** 看板策略列表 */
  boardStrategies: { id: string }[];
}

export interface UseGridDeepLinkResult {
  mainTab: GridMainTab;
  switchMainTab: (tab: GridMainTab) => void;
  /** 最新页签跟踪：异步打开完成后若用户已手动切走，则不再强行切回 */
  mainTabRef: MutableRefObject<GridMainTab>;
  /** 流水页签的策略筛选；'all' 表示全部 */
  journalStrategyFilter: JournalStrategyFilter;
  setJournalStrategyFilter: (filter: JournalStrategyFilter) => void;
  /** 清掉 URL 中残留的深链 strategy 参数（保留其它 query 与 hash）。
   * 供用户主动另起新建等场景调用：深链已消费/作废，残留参数会让刷新复活旧策略 */
  clearStaleStrategyParam: () => void;
  /** 正在打开网址深链指定的策略（供计算器页展示加载态，避免先露空白表单） */
  openingDeepLink: boolean;
}

/** 挂载时读到的深链快照 */
interface InitialDeepLink {
  tab: string | null;
  strategy: string | null;
}

/** 用新的查询参数替换网址；路径与 hash 原样保留 */
function replaceSearch(params: URLSearchParams): void {
  const query = params.toString();
  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
  );
}

/** 从网址里拿掉 strategy 参数；其余 query 与 hash 原样保留。
 *  传入 expectedId 时，只在网址里还是这个策略的情况下才清：
 *  用户之后若已换了页签或筛选，不能把新的筛选条件误删 */
function removeStrategyParam(expectedId: string | null = null): void {
  const params = new URLSearchParams(window.location.search);
  if (!params.has('strategy')) return;
  if (expectedId !== null && params.get('strategy') !== expectedId) return;
  params.delete('strategy');
  replaceSearch(params);
}

/** 挂载时读取网址里的页签与流水筛选。直接写内部 state：深链初始化不是用户交互，
 *  不能解锁网址写回，否则 StrictMode 首帧重跑就会把 ?strategy= 抹掉 */
function useReadInitialDeepLink(
  mainTabRef: MutableRefObject<GridMainTab>,
  setMainTab: Dispatch<SetStateAction<GridMainTab>>,
  setJournalStrategyFilter: Dispatch<SetStateAction<JournalStrategyFilter>>,
  initialDeepLinkRef: MutableRefObject<InitialDeepLink>
): void {
  useLayoutEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab === 'board' || tab === 'journal' || tab === 'calc') {
      mainTabRef.current = tab;
      setMainTab(tab);
    }
    const strategyId = params.get('strategy');
    if (tab === 'journal' && strategyId) {
      setJournalStrategyFilter(strategyId);
    }
    initialDeepLinkRef.current = { tab, strategy: strategyId };
  }, [initialDeepLinkRef, mainTabRef, setJournalStrategyFilter, setMainTab]);
}

/** 登录就绪后打开网址里的策略（流水、看板页签上的 strategy 是筛选条件，不在这里打开）。
 *  确认策略不存在或无权访问时清掉网址里的失效参数，刷新不再反复提示；
 *  网络等临时失败则保留，刷新还能重试 */
function useOpenDeepLinkedStrategy(
  userId: string | null,
  openStrategy: (id: string) => Promise<boolean>,
  onOpenStrategyError: (error: unknown) => void
): boolean {
  // ref 防重入：StrictMode 重跑时网址里的深链还没消费完，需幂等跳过
  const openedStrategyQuery = useRef(false);
  const [openingDeepLink, setOpeningDeepLink] = useState(false);
  useEffect(() => {
    if (!userId || openedStrategyQuery.current) return;
    const search = new URLSearchParams(window.location.search);
    const id = search.get('strategy');
    const tab = search.get('tab');
    if (!id || tab === 'journal' || tab === 'board') return;
    openedStrategyQuery.current = true;
    setOpeningDeepLink(true);
    void openStrategy(id)
      .catch((error: unknown) => {
        if (isGridStrategyNotFoundError(error)) removeStrategyParam(id);
        onOpenStrategyError(error);
      })
      .finally(() => {
        setOpeningDeepLink(false);
      });
  }, [userId, openStrategy, onOpenStrategyError]);
  return openingDeepLink;
}

/** 流水筛选归一：列表成功加载后丢弃已不存在的策略筛选；失败与未加载不归一——
 *  加载失败返回的空列表不代表策略不存在，深链筛选需保留到列表确认。
 *  初始流水深链被确认不存在时，顺带清掉网址里失效的 strategy，刷新、分享不再带着它 */
function useNormalizeJournalFilter(
  journalStrategyFilter: JournalStrategyFilter,
  setJournalStrategyFilter: Dispatch<SetStateAction<JournalStrategyFilter>>,
  board: Pick<UseGridDeepLinkParams, 'boardLoading' | 'boardFetched' | 'boardStrategies'>,
  initialDeepLinkRef: MutableRefObject<InitialDeepLink>
): void {
  const { boardLoading, boardFetched, boardStrategies } = board;
  useEffect(() => {
    const pending = boardLoading || !boardFetched;
    const normalized = normalizeJournalStrategyId(
      journalStrategyFilter,
      boardStrategies.map(strategy => strategy.id),
      pending
    );
    if (normalized !== journalStrategyFilter) {
      setJournalStrategyFilter(normalized);
    }
    const initial = initialDeepLinkRef.current;
    // 失败与等待（pending）期间不清理
    if (
      !pending &&
      initial.tab === 'journal' &&
      initial.strategy !== null &&
      journalStrategyFilter === initial.strategy &&
      normalized === 'all'
    ) {
      removeStrategyParam(initial.strategy);
    }
  }, [
    boardLoading,
    boardFetched,
    boardStrategies,
    journalStrategyFilter,
    setJournalStrategyFilter,
    initialDeepLinkRef,
  ]);
}

/** 页签与流水筛选写回网址：刷新/分享后停在当前位置。
 *  仅在用户主动操作过后才写：深链消费前网址原样保留，其它 query 与 hash 一并保留 */
function useWriteBackUrl(
  mainTab: GridMainTab,
  journalStrategyFilter: JournalStrategyFilter,
  userInteractedRef: MutableRefObject<boolean>
): void {
  useEffect(() => {
    if (!userInteractedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    params.set('tab', mainTab);
    if (mainTab === 'journal' && journalStrategyFilter !== 'all') {
      params.set('strategy', journalStrategyFilter);
    } else {
      params.delete('strategy');
    }
    replaceSearch(params);
  }, [mainTab, journalStrategyFilter, userInteractedRef]);
}

/** 页签与筛选的写入口：页内切换、看板跳转都是用户主动行为，网址写回由此解锁 */
function useUserActions(
  userInteractedRef: MutableRefObject<boolean>,
  mainTabRef: MutableRefObject<GridMainTab>,
  setMainTab: Dispatch<SetStateAction<GridMainTab>>,
  setJournalStrategyFilterState: Dispatch<SetStateAction<JournalStrategyFilter>>
): Pick<UseGridDeepLinkResult, 'switchMainTab' | 'setJournalStrategyFilter'> {
  const switchMainTab = useCallback(
    (tab: GridMainTab) => {
      userInteractedRef.current = true;
      mainTabRef.current = tab;
      setMainTab(tab);
    },
    [mainTabRef, setMainTab, userInteractedRef]
  );
  const setJournalStrategyFilter = useCallback(
    (filter: JournalStrategyFilter) => {
      userInteractedRef.current = true;
      setJournalStrategyFilterState(filter);
    },
    [setJournalStrategyFilterState, userInteractedRef]
  );
  return { switchMainTab, setJournalStrategyFilter };
}

/**
 * 网格页深链（?tab=&strategy=）消费与 URL 同步。
 *
 * 深链的消费是异步的：calc 深链要等鉴权返回后才能打开策略，journal 深链要等
 * 策略列表成功加载后才能归一筛选。因此 URL 写回只响应「用户主动操作」——
 * StrictMode 重跑 effect、列表加载失败后的归一都不写回，避免在深链被
 * 消费前把它从 URL 抹掉；用户未操作时 URL 保持原样，深链在刷新/登录回跳后仍可用。
 */
export function useGridDeepLink({
  userId,
  openStrategy,
  onOpenStrategyError,
  boardLoading,
  boardFetched,
  boardStrategies,
}: UseGridDeepLinkParams): UseGridDeepLinkResult {
  const [mainTab, setMainTab] = useState<GridMainTab>('calc');
  const mainTabRef = useRef<GridMainTab>('calc');
  const [journalStrategyFilter, setJournalStrategyFilterState] =
    useState<JournalStrategyFilter>('all');
  // 用户是否主动操作过页签/筛选；未操作前一律不写网址
  const userInteractedRef = useRef(false);
  // 初始深链快照：流水深链被成功列表确认失效后用于清理网址残留
  const initialDeepLinkRef = useRef<InitialDeepLink>({ tab: null, strategy: null });

  /** 深链已被用户的新动作作废，清掉网址里的残留。流水页签上的 strategy 是筛选条件
   *  而不是待消费的深链，这时不能清 */
  const clearStaleStrategyParam = useCallback(() => {
    if (mainTabRef.current !== 'journal') removeStrategyParam();
  }, []);

  useReadInitialDeepLink(
    mainTabRef,
    setMainTab,
    setJournalStrategyFilterState,
    initialDeepLinkRef
  );
  const openingDeepLink = useOpenDeepLinkedStrategy(
    userId,
    openStrategy,
    onOpenStrategyError
  );
  useNormalizeJournalFilter(
    journalStrategyFilter,
    setJournalStrategyFilterState,
    { boardLoading, boardFetched, boardStrategies },
    initialDeepLinkRef
  );
  useWriteBackUrl(mainTab, journalStrategyFilter, userInteractedRef);

  const { switchMainTab, setJournalStrategyFilter } = useUserActions(
    userInteractedRef,
    mainTabRef,
    setMainTab,
    setJournalStrategyFilterState
  );

  return {
    mainTab,
    switchMainTab,
    mainTabRef,
    journalStrategyFilter,
    setJournalStrategyFilter,
    clearStaleStrategyParam,
    openingDeepLink,
  };
}
