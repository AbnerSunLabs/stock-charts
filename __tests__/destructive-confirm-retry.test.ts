/**
 * @jest-environment jsdom
 *
 * 确认弹窗内可失败操作的回归（删除流水 / 账目 / 保单 / 成员 / 心理账户，成员改名）：
 * modal.confirm 的 onOk 在请求失败后抛错以保留弹窗供重试，
 * 但 antd 5.29 的 ActionButton 对未消费的 confirm thenable 会把该错误
 * 冒泡成 unhandledrejection——修复后失败必须保留弹窗、可重试成功、
 * 且全程不产生 unhandled rejection；同一记录在途时重复确认只发一个请求；
 * 删除成功后即使刷新失败，已删记录也不得残留。
 */
import { FamilyLedgerPage } from '@/components/family/family-ledger-page';
import { FamilyMentalAccountsPanel } from '@/components/family/family-mental-accounts-panel';
import { FamilyOverviewPage } from '@/components/family/family-overview-page';
import { FamilyPoliciesPage } from '@/components/family/family-policies-page';
import { GridTradeJournal } from '@/components/grid/grid-trade-journal';
import { runGridCalculation } from '@/lib/grid/grid-run-calculation';
import { validateGridParams } from '@/lib/grid/grid-validate-params';
import { DEFAULT_GRID_PARAMS } from '@/types/grid';
import type { GridStrategyTrade } from '@/types/grid-strategy-trade';
import type { SavedGridStrategyV1 } from '@/types/grid-strategy-storage';
import type {
  FamilyLedgerItem,
  FamilyMember,
  FamilyMentalAccount,
  InsurancePolicy,
} from '@/types/family-finance';
import type { FamilyFinanceRepository } from '@/lib/supabase/family-finance-repository';
import { App } from 'antd';
import { act, createElement } from 'react';
import { deferred } from './grid/deferred';
import { createRoot, type Root } from 'react-dom/client';

/** 共享仓库 stub：组件内部 new FamilyFinanceRepository() 时返回它 */
let mockRepo: {
  ensureSelfMember: jest.Mock;
  listMembers: jest.Mock;
  listLedgerItems: jest.Mock;
  listAssetHistory: jest.Mock;
  deleteLedgerItem: jest.Mock;
  listPolicies: jest.Mock;
  deletePolicy: jest.Mock;
  listMentalAccounts: jest.Mock;
  listBalanceSnapshots: jest.Mock;
  getMortgagePlan: jest.Mock;
  deleteMember: jest.Mock;
  renameMember: jest.Mock;
  deleteMentalAccount: jest.Mock;
};

jest.mock('@/lib/supabase/client', () => ({
  createBrowserSupabaseClient: jest.fn(() => ({})),
}));

jest.mock('@/lib/supabase/family-finance-repository', () => ({
  // 构造函数返回共享 stub，测试内随时调整仓库行为
  FamilyFinanceRepository: function MockedRepository() {
    return mockRepo;
  },
}));

// jsdom 无法承载 @ant-design/charts 的 canvas 渲染，删除交互测试不依赖图表
jest.mock('@/components/family/family-asset-structure-pie', () => ({
  FamilyAssetStructurePie: () => null,
}));
jest.mock('@/components/family/family-asset-history-line', () => ({
  FamilyAssetHistoryLine: () => null,
}));
jest.mock('@/components/family/family-asset-sankey', () => ({
  FamilyAssetSankey: () => null,
}));
jest.mock('@/components/family/family-balance-trend-chart', () => ({
  FamilyBalanceTrendChart: () => null,
}));
jest.mock('@/components/family/family-mental-account-liquid', () => ({
  FamilyMentalAccountLiquid: () => null,
}));
jest.mock('@/components/family/family-mental-goals-rings-chart', () => ({
  FamilyMentalGoalsRingsChart: () => null,
}));

const member: FamilyMember = {
  id: 'member-1',
  userId: 'user-1',
  name: '我',
  role: 'self',
  sortOrder: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

/** 非本人成员：只有这类成员才有「删除」入口 */
const spouse: FamilyMember = {
  ...member,
  id: 'member-2',
  name: '配偶',
  role: 'spouse',
  sortOrder: 1,
};

const mentalAccount: FamilyMentalAccount = {
  id: 'mental-1',
  userId: 'user-1',
  name: '旅行基金',
  targetAmount: 50000,
  priority: 'P1',
  startDate: '2026-01-01',
  targetDate: '2026-12-31',
  ledgerItemIds: ['ledger-1'],
  showLinkedAccounts: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const ledgerItem: FamilyLedgerItem = {
  id: 'ledger-1',
  userId: 'user-1',
  memberId: 'member-1',
  side: 'asset',
  category: 'cash',
  name: '测试现金',
  amount: 1000,
  currency: 'CNY',
  fourPot: 'liquid',
  note: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const policy: InsurancePolicy = {
  id: 'policy-1',
  userId: 'user-1',
  memberId: 'member-1',
  policyType: 'life',
  insurer: '测试保险',
  name: '测试保单',
  coverageAmount: 1000000,
  annualPremium: 1000,
  status: 'active',
  startDate: null,
  endDate: null,
  note: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const resultSnapshot = runGridCalculation(
  DEFAULT_GRID_PARAMS,
  { dynamicGridEnabled: false, dynamicGridMode: 'stable' },
  validateGridParams(DEFAULT_GRID_PARAMS)
);

const strategy: SavedGridStrategyV1 = {
  id: 'strategy-a',
  name: '策略 A',
  symbol: '',
  note: '',
  schemaVersion: 1,
  createdAt: '2026-09-28T08:00:00.000Z',
  updatedAt: '2026-09-28T08:00:00.000Z',
  config: {
    params: DEFAULT_GRID_PARAMS,
    dynamicGridEnabled: false,
    dynamicGridMode: 'stable',
  },
  resultSnapshot,
};

const trade: GridStrategyTrade = {
  id: 'trade-a',
  strategyId: 'strategy-a',
  levelKey: 'level-a',
  side: 'buy',
  price: 1,
  qty: 111,
  tradeDate: '2026-09-28',
  createdAt: '2026-09-28T08:00:00.000Z',
};

/** Node 侧收集的未处理 rejection；修复后必须始终为空 */
const unhandledRejections: unknown[] = [];
const recordUnhandled = (reason: unknown) => {
  unhandledRejections.push(reason);
};

/** antd 会给两字中文实心按钮插入空格（如「删 除」），比较时先归一化 */
function normalizeText(text: string | null | undefined): string {
  return text?.replace(/\s+/g, '') ?? '';
}

function findButton(text: string): HTMLButtonElement | undefined {
  return Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
    b => normalizeText(b.textContent) === text
  );
}

function findConfirmOkButton(): HTMLButtonElement | undefined {
  const btns = document.querySelectorAll<HTMLButtonElement>(
    '.ant-modal-confirm-btns button'
  );
  return Array.from(btns).find(b => normalizeText(b.textContent) === '删除');
}

/** 最上面一层确认弹窗里的按钮，按界面顺序排列：第一个是取消，最后一个是确定。
 *  测试环境没有中文语言包，按钮文案是 Cancel / OK，不能按文案找 */
function lastConfirmDialogButtons(): HTMLButtonElement[] {
  const dialogs = document.querySelectorAll('.ant-modal-confirm');
  const last = dialogs[dialogs.length - 1];
  return last ? Array.from(last.querySelectorAll<HTMLButtonElement>('button')) : [];
}

function findConfirmCancelButton(): HTMLButtonElement | undefined {
  return lastConfirmDialogButtons()[0];
}

/** 确认弹窗的确定按钮：按钮文案不一定是「删除」（默认是「确定」） */
function findConfirmOkButtonAny(): HTMLButtonElement | undefined {
  const btns = lastConfirmDialogButtons();
  return btns[btns.length - 1];
}

/** 在给定范围内按文案找按钮（页面里同名按钮可能来自多个区块） */
function findButtonIn(
  scope: ParentNode | null,
  text: string
): HTMLButtonElement | undefined {
  if (!scope) return undefined;
  return Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(
    b => normalizeText(b.textContent) === text
  );
}

/** 成员管理抽屉里的「删除」按钮（只有非本人成员才有） */
function findMemberDeleteButton(): HTMLButtonElement | undefined {
  return findButtonIn(document.querySelector('.ant-drawer-body'), '删除');
}

/** 心理账户卡片上的「更多」；删除在菜单最后一项 */
function findMentalAccountMoreButton(): HTMLButtonElement | undefined {
  return (
    (document.querySelector('button[aria-label="更多"]') as HTMLButtonElement | null) ??
    undefined
  );
}

/** 只点当前展开的菜单。收起后节点还在 DOM 里，点隐藏项不会打开确认框。 */
function findVisibleDeleteItem(): HTMLElement | undefined {
  const open = Array.from(document.querySelectorAll<HTMLElement>('.ant-dropdown')).filter(
    node => !node.classList.contains('ant-dropdown-hidden')
  );
  const item = open
    .flatMap(node => Array.from(node.querySelectorAll<HTMLElement>('[role="menuitem"]')))
    .find(el => normalizeText(el.textContent) === '删除');
  return item;
}

/** 打开「更多」再点「删除」。总览页每次刷新都很重，只补几次渲染，不空转几十轮。 */
async function clickMentalAccountDelete(): Promise<void> {
  if (!findVisibleDeleteItem()) {
    await act(async () => {
      findMentalAccountMoreButton()?.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });
    for (let i = 0; i < 5 && !findVisibleDeleteItem(); i += 1) {
      await flushOnce();
    }
  }
  const item = findVisibleDeleteItem();
  if (!item) {
    throw new Error('更多菜单里没有删除');
  }
  await act(async () => {
    item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function confirmDialogCount(): number {
  return document.querySelectorAll('.ant-modal-confirm').length;
}

function clickButton(button?: HTMLButtonElement): void {
  act(() => {
    button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

async function flushOnce(): Promise<void> {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

/** 轮询等待条件成立；超时直接失败，避免假通过。
 *  前几轮让出即可（弹窗开关）；之后每轮约 8ms，盖住减少动态效果下仍保留的 140ms 行淡出。 */
async function waitUntil(cond: () => boolean, rounds = 40): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    if (cond()) {
      return;
    }
    if (i < 8) {
      await flushOnce();
    } else {
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 8));
      });
    }
  }
  if (!cond()) {
    throw new Error('等待条件超时未满足');
  }
}

describe('删除确认失败：保留弹窗可重试且不冒泡 unhandledrejection', () => {
  // 总览页带图表，并行跑全量测试时单条会超过 Jest 默认 5 秒
  jest.setTimeout(20000);

  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      // 按「减少动态效果」处理：位移关掉，行淡出仍保留约 140ms 的透明度
      value: (query: string) => ({
        matches: /prefers-reduced-motion:\s*reduce/.test(query),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }),
    });
    process.on('unhandledRejection', recordUnhandled);
  });

  afterAll(() => {
    process.off('unhandledRejection', recordUnhandled);
  });

  beforeEach(() => {
    unhandledRejections.length = 0;
    mockRepo = {
      ensureSelfMember: jest.fn(async () => member),
      listMembers: jest.fn(async () => [member]),
      listLedgerItems: jest.fn(async () => [ledgerItem]),
      listAssetHistory: jest.fn(async () => []),
      deleteLedgerItem: jest.fn(async () => undefined),
      listPolicies: jest.fn(async () => [policy]),
      deletePolicy: jest.fn(async () => undefined),
      listMentalAccounts: jest.fn(async () => [mentalAccount]),
      listBalanceSnapshots: jest.fn(async () => []),
      getMortgagePlan: jest.fn(async () => null),
      deleteMember: jest.fn(async () => undefined),
      renameMember: jest.fn(async () => spouse),
      deleteMentalAccount: jest.fn(async () => undefined),
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('GridTradeJournal：删除失败保留弹窗且无 unhandled rejection，重试成功后关闭', async () => {
    const onDelete = jest
      .fn<Promise<void>, [string]>()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValue(undefined);
    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(GridTradeJournal, {
            strategies: [strategy],
            trades: [trade],
            strategyId: 'all',
            onStrategyChange: () => undefined,
            onDelete,
          })
        )
      );
    });
    await waitUntil(() => findButton('删除') != null);

    clickButton(findButton('删除'));
    expect(document.querySelector('.ant-modal-confirm')).not.toBeNull();

    clickButton(findConfirmOkButton());
    await flushOnce();

    expect(document.body.textContent).toContain('删除失败，请重试');
    expect(document.querySelector('.ant-modal-confirm')).not.toBeNull();
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);

    clickButton(findConfirmOkButton());
    await waitUntil(() => document.body.textContent?.includes('已删除该笔流水') ?? false);
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );
    expect(onDelete).toHaveBeenCalledTimes(2);
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyLedgerPage：删除失败保留弹窗且无 unhandled rejection，重试成功后关闭', async () => {
    mockRepo.deleteLedgerItem
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValue(undefined);
    mockRepo.listLedgerItems
      .mockResolvedValueOnce([ledgerItem])
      .mockResolvedValue([]);
    act(() => {
      root.render(
        createElement(App, null, createElement(FamilyLedgerPage))
      );
    });
    await waitUntil(() => document.body.textContent?.includes('测试现金') ?? false);

    clickButton(findButton('删除'));
    expect(document.querySelector('.ant-modal-confirm')).not.toBeNull();

    clickButton(findConfirmOkButton());
    await flushOnce();

    expect(document.body.textContent).toContain('删除失败，请重试');
    expect(document.querySelector('.ant-modal-confirm')).not.toBeNull();
    expect(mockRepo.deleteLedgerItem).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);

    clickButton(findConfirmOkButton());
    await waitUntil(() => document.body.textContent?.includes('已删除') ?? false);
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );
    expect(mockRepo.deleteLedgerItem).toHaveBeenCalledTimes(2);
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyPoliciesPage：删除失败保留弹窗且无 unhandled rejection，重试成功后关闭', async () => {
    mockRepo.deletePolicy
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValue(undefined);
    mockRepo.listPolicies
      .mockResolvedValueOnce([policy])
      .mockResolvedValue([]);
    act(() => {
      root.render(
        createElement(App, null, createElement(FamilyPoliciesPage))
      );
    });
    await waitUntil(() => document.body.textContent?.includes('测试保单') ?? false);

    clickButton(findButton('删除'));
    expect(document.querySelector('.ant-modal-confirm')).not.toBeNull();

    clickButton(findConfirmOkButton());
    await flushOnce();

    expect(document.body.textContent).toContain('删除失败，请重试');
    expect(document.querySelector('.ant-modal-confirm')).not.toBeNull();
    expect(mockRepo.deletePolicy).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);

    clickButton(findConfirmOkButton());
    await waitUntil(() => document.body.textContent?.includes('已删除') ?? false);
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );
    expect(mockRepo.deletePolicy).toHaveBeenCalledTimes(2);
    expect(unhandledRejections).toEqual([]);
  });

  it('点击取消不触发删除请求，弹窗直接关闭', async () => {
    const onDelete = jest.fn<Promise<void>, [string]>().mockResolvedValue(
      undefined
    );
    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(GridTradeJournal, {
            strategies: [strategy],
            trades: [trade],
            strategyId: 'all',
            onStrategyChange: () => undefined,
            onDelete,
          })
        )
      );
    });
    await waitUntil(() => findButton('删除') != null);

    clickButton(findButton('删除'));
    expect(document.querySelector('.ant-modal-confirm')).not.toBeNull();

    clickButton(findConfirmCancelButton());
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );
    expect(onDelete).not.toHaveBeenCalled();
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyLedgerPage：点击取消不触发删除请求，弹窗直接关闭', async () => {
    act(() => {
      root.render(createElement(App, null, createElement(FamilyLedgerPage)));
    });
    await waitUntil(
      () => document.body.textContent?.includes('测试现金') ?? false
    );

    clickButton(findButton('删除'));
    expect(document.querySelector('.ant-modal-confirm')).not.toBeNull();

    clickButton(findConfirmCancelButton());
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );
    expect(mockRepo.deleteLedgerItem).not.toHaveBeenCalled();
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyPoliciesPage：点击取消不触发删除请求，弹窗直接关闭', async () => {
    act(() => {
      root.render(createElement(App, null, createElement(FamilyPoliciesPage)));
    });
    await waitUntil(
      () => document.body.textContent?.includes('测试保单') ?? false
    );

    clickButton(findButton('删除'));
    expect(document.querySelector('.ant-modal-confirm')).not.toBeNull();

    clickButton(findConfirmCancelButton());
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );
    expect(mockRepo.deletePolicy).not.toHaveBeenCalled();
    expect(unhandledRejections).toEqual([]);
  });

  it('GridTradeJournal：删除在途时取消后再次确认同一条目，只发一个请求', async () => {
    const gate = deferred<void>();
    const onDelete = jest.fn(() => gate.promise);
    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(GridTradeJournal, {
            strategies: [strategy],
            trades: [trade],
            strategyId: 'all',
            onStrategyChange: () => undefined,
            onDelete,
          })
        )
      );
    });
    await waitUntil(() => findButton('删除') != null);

    clickButton(findButton('删除'));
    clickButton(findConfirmOkButton());
    await flushOnce();
    expect(onDelete).toHaveBeenCalledTimes(1);

    // 取消：弹窗关闭但请求继续在途
    clickButton(findConfirmCancelButton());
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );

    // 再次打开并确认同一条目：应复用在途请求而非并发第二个
    clickButton(findButton('删除'));
    expect(document.querySelector('.ant-modal-confirm')).not.toBeNull();
    clickButton(findConfirmOkButton());
    await flushOnce();
    expect(onDelete).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve();
    });
    await waitUntil(
      () => document.body.textContent?.includes('已删除该笔流水') ?? false
    );
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);
  });

  it('GridTradeJournal：在途时取消再确认后请求失败，只提示一次且弹窗保留', async () => {
    const onDelete = jest.fn<Promise<void>, [string]>();
    const gate = deferred<void>();
    onDelete.mockReturnValue(gate.promise);
    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(GridTradeJournal, {
            strategies: [strategy],
            trades: [trade],
            strategyId: 'all',
            onStrategyChange: () => undefined,
            onDelete,
          })
        )
      );
    });
    await waitUntil(() => findButton('删除') != null);

    clickButton(findButton('删除'));
    clickButton(findConfirmOkButton());
    await flushOnce();
    // 取消后再次确认同一笔：两个弹窗复用同一个在途请求
    clickButton(findConfirmCancelButton());
    await waitUntil(() => confirmDialogCount() === 0);
    clickButton(findButton('删除'));
    clickButton(findConfirmOkButton());
    await flushOnce();

    await act(async () => {
      gate.reject(new Error('network down'));
    });
    await flushOnce();
    const failureToasts = Array.from(
      document.querySelectorAll('.ant-message-notice-content')
    ).filter(node => node.textContent?.includes('删除失败'));
    expect(failureToasts.length).toBe(1);
    expect(confirmDialogCount()).toBe(1);
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);
  });

  it('GridTradeJournal：在途时组件卸载（切走页签），请求落地后不再提示', async () => {
    const onDelete = jest.fn<Promise<void>, [string]>();
    const gate = deferred<void>();
    onDelete.mockReturnValue(gate.promise);
    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(GridTradeJournal, {
            strategies: [strategy],
            trades: [trade],
            strategyId: 'all',
            onStrategyChange: () => undefined,
            onDelete,
          })
        )
      );
    });
    await waitUntil(() => findButton('删除') != null);
    clickButton(findButton('删除'));
    clickButton(findConfirmOkButton());
    await flushOnce();

    // 切走页签：组件卸载，请求还在路上
    act(() => root.unmount());
    await act(async () => {
      gate.resolve();
    });
    await flushOnce();
    expect(document.body.textContent ?? '').not.toContain('已删除该笔流水');
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyLedgerPage：删除在途时取消后再次确认同一条目，只发一个请求', async () => {
    const gate = deferred<void>();
    mockRepo.deleteLedgerItem.mockReturnValue(gate.promise);
    mockRepo.listLedgerItems
      .mockResolvedValueOnce([ledgerItem])
      .mockResolvedValue([]);
    act(() => {
      root.render(createElement(App, null, createElement(FamilyLedgerPage)));
    });
    await waitUntil(
      () => document.body.textContent?.includes('测试现金') ?? false
    );

    clickButton(findButton('删除'));
    clickButton(findConfirmOkButton());
    await flushOnce();
    expect(mockRepo.deleteLedgerItem).toHaveBeenCalledTimes(1);

    clickButton(findConfirmCancelButton());
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );

    clickButton(findButton('删除'));
    clickButton(findConfirmOkButton());
    await flushOnce();
    expect(mockRepo.deleteLedgerItem).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve();
    });
    await waitUntil(() => document.body.textContent?.includes('已删除') ?? false);
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );
    expect(mockRepo.deleteLedgerItem).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyPoliciesPage：删除在途时取消后再次确认同一条目，只发一个请求', async () => {
    const gate = deferred<void>();
    mockRepo.deletePolicy.mockReturnValue(gate.promise);
    mockRepo.listPolicies
      .mockResolvedValueOnce([policy])
      .mockResolvedValue([]);
    act(() => {
      root.render(createElement(App, null, createElement(FamilyPoliciesPage)));
    });
    await waitUntil(
      () => document.body.textContent?.includes('测试保单') ?? false
    );

    clickButton(findButton('删除'));
    clickButton(findConfirmOkButton());
    await flushOnce();
    expect(mockRepo.deletePolicy).toHaveBeenCalledTimes(1);

    clickButton(findConfirmCancelButton());
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );

    clickButton(findButton('删除'));
    clickButton(findConfirmOkButton());
    await flushOnce();
    expect(mockRepo.deletePolicy).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve();
    });
    await waitUntil(() => document.body.textContent?.includes('已删除') ?? false);
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );
    expect(mockRepo.deletePolicy).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyLedgerPage：删除成功但 reload 失败时，行已从界面移除且提示相互独立', async () => {
    mockRepo.deleteLedgerItem.mockResolvedValue(undefined);
    mockRepo.listLedgerItems
      .mockResolvedValueOnce([ledgerItem])
      .mockRejectedValueOnce(new Error('network down'));
    act(() => {
      root.render(createElement(App, null, createElement(FamilyLedgerPage)));
    });
    await waitUntil(
      () => document.body.textContent?.includes('测试现金') ?? false
    );

    clickButton(findButton('删除'));
    clickButton(findConfirmOkButton());
    await waitUntil(() => document.body.textContent?.includes('已删除') ?? false);
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );
    // reload 失败有独立提示，但已删条目不再残留，用户无法重复删除
    expect(document.body.textContent).toContain('账目加载失败，请重试');
    expect(document.body.textContent).not.toContain('测试现金');
    expect(mockRepo.deleteLedgerItem).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyPoliciesPage：删除成功但 reload 失败时，行已从界面移除且提示相互独立', async () => {
    mockRepo.deletePolicy.mockResolvedValue(undefined);
    mockRepo.listPolicies
      .mockResolvedValueOnce([policy])
      .mockRejectedValueOnce(new Error('network down'));
    act(() => {
      root.render(createElement(App, null, createElement(FamilyPoliciesPage)));
    });
    await waitUntil(
      () => document.body.textContent?.includes('测试保单') ?? false
    );

    clickButton(findButton('删除'));
    clickButton(findConfirmOkButton());
    await waitUntil(() => document.body.textContent?.includes('已删除') ?? false);
    await waitUntil(
      () => document.querySelector('.ant-modal-confirm') === null
    );
    expect(document.body.textContent).toContain('保单加载失败，请重试');
    expect(document.body.textContent).not.toContain('测试保单');
    expect(mockRepo.deletePolicy).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);
  });

  /** 渲染家庭财务总览并等到「成员管理」入口出现 */
  async function renderOverview(): Promise<void> {
    act(() => {
      root.render(createElement(App, null, createElement(FamilyOverviewPage)));
    });
    await waitUntil(() => findButton('成员管理') != null);
  }

  /** 打开成员管理抽屉，等到「配偶」这一行的删除入口出现 */
  async function openMemberDrawer(): Promise<void> {
    clickButton(findButton('成员管理'));
    await waitUntil(() => findMemberDeleteButton() != null);
  }

  /** 渲染总览并等到心理账户卡片出现（后续刷新返回空列表） */
  async function renderOverviewWithMentalAccount(): Promise<void> {
    mockRepo.listMentalAccounts
      .mockResolvedValueOnce([mentalAccount])
      .mockResolvedValue([]);
    await renderOverview();
    await waitUntil(() => document.body.textContent?.includes('旅行基金') ?? false);
  }

  it('FamilyOverviewPage：删除成员失败保留弹窗且无 unhandled rejection，重试成功后关闭', async () => {
    mockRepo.listMembers.mockResolvedValue([member, spouse]);
    mockRepo.deleteMember
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValue(undefined);
    await renderOverview();
    await openMemberDrawer();

    clickButton(findMemberDeleteButton());
    expect(confirmDialogCount()).toBe(1);

    clickButton(findConfirmOkButton());
    await flushOnce();

    expect(document.body.textContent).toContain('删除失败，请重试');
    expect(confirmDialogCount()).toBe(1);
    expect(mockRepo.deleteMember).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);

    clickButton(findConfirmOkButton());
    await waitUntil(() => document.body.textContent?.includes('已删除成员') ?? false);
    await waitUntil(() => confirmDialogCount() === 0);
    expect(mockRepo.deleteMember).toHaveBeenCalledTimes(2);
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyOverviewPage：删除成员在途时取消后再次确认同一成员，只发一个请求', async () => {
    mockRepo.listMembers
      .mockResolvedValueOnce([member, spouse])
      .mockResolvedValue([member]);
    const gate = deferred<void>();
    mockRepo.deleteMember.mockReturnValue(gate.promise);
    await renderOverview();
    await openMemberDrawer();

    clickButton(findMemberDeleteButton());
    clickButton(findConfirmOkButton());
    await flushOnce();
    expect(mockRepo.deleteMember).toHaveBeenCalledTimes(1);

    // 取消：弹窗关闭但请求继续在途
    clickButton(findConfirmCancelButton());
    await waitUntil(() => confirmDialogCount() === 0);

    // 再次打开并确认同一成员：复用在途请求，不并发第二个
    clickButton(findMemberDeleteButton());
    clickButton(findConfirmOkButton());
    await flushOnce();
    expect(mockRepo.deleteMember).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve();
    });
    await waitUntil(() => document.body.textContent?.includes('已删除成员') ?? false);
    await waitUntil(() => confirmDialogCount() === 0);
    expect(mockRepo.deleteMember).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyOverviewPage：删除成员成功但 reload 失败时，该成员已从列表移除', async () => {
    mockRepo.listMembers
      .mockResolvedValueOnce([member, spouse])
      .mockRejectedValue(new Error('network down'));
    mockRepo.deleteMember.mockResolvedValue(undefined);
    await renderOverview();
    await openMemberDrawer();
    // 只看成员表格：抽屉下方「添加成员」表单里的角色下拉默认也显示「配偶」，不能混进来
    const tableText = () =>
      document.querySelector('.ant-drawer-body .ant-table')?.textContent ?? '';
    expect(tableText()).toContain('配偶');

    clickButton(findMemberDeleteButton());
    clickButton(findConfirmOkButton());
    await waitUntil(() => confirmDialogCount() === 0);

    // 刷新失败的提示独立于删除结果；已删成员不残留，无法被重复删除
    expect(document.body.textContent).toContain('数据刷新失败');
    expect(tableText()).not.toContain('配偶');
    expect(findMemberDeleteButton()).toBeUndefined();
    expect(mockRepo.deleteMember).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyOverviewPage：成员改名为空时保留弹窗且无 unhandled rejection', async () => {
    mockRepo.listMembers.mockResolvedValue([member, spouse]);
    await renderOverview();
    await openMemberDrawer();

    clickButton(findButtonIn(document.querySelector('.ant-drawer-body'), '改名'));
    await waitUntil(() => document.getElementById('rename-member-input') != null);
    const input = document.getElementById('rename-member-input') as HTMLInputElement;
    input.value = '   ';
    clickButton(findConfirmOkButtonAny());
    await flushOnce();

    // 校验失败靠抛错保留弹窗：有提示，不得冒泡未处理的 rejection，也不发请求
    expect(document.body.textContent).toContain('姓名不能为空');
    expect(confirmDialogCount()).toBe(1);
    expect(mockRepo.renameMember).not.toHaveBeenCalled();
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyOverviewPage：成员改名时中文输入法组合中的回车不提交', async () => {
    mockRepo.listMembers.mockResolvedValue([member, spouse]);
    await renderOverview();
    await openMemberDrawer();

    clickButton(findButtonIn(document.querySelector('.ant-drawer-body'), '改名'));
    await waitUntil(() => document.getElementById('rename-member-input') != null);
    const input = document.getElementById('rename-member-input') as HTMLInputElement;
    input.value = 'zhang';
    // 输入法组合中按回车是「上屏」：不是提交
    await act(async () => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          keyCode: 229,
          isComposing: true,
          bubbles: true,
        })
      );
      input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13, bubbles: true }));
    });
    await flushOnce();
    expect(mockRepo.renameMember).not.toHaveBeenCalled();
    expect(confirmDialogCount()).toBe(1);
  });

  it('FamilyOverviewPage：成员改名失败时提示并保留弹窗，回车提交同样不冒泡', async () => {
    mockRepo.listMembers.mockResolvedValue([member, spouse]);
    mockRepo.renameMember
      .mockRejectedValueOnce(new Error('network down'))
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValue(spouse);
    await renderOverview();
    await openMemberDrawer();

    // 确认按钮路径：失败有提示，弹窗保留
    clickButton(findButtonIn(document.querySelector('.ant-drawer-body'), '改名'));
    await waitUntil(() => document.getElementById('rename-member-input') != null);
    const input = document.getElementById('rename-member-input') as HTMLInputElement;
    input.value = '新名字';
    clickButton(findConfirmOkButtonAny());
    await flushOnce();
    expect(document.body.textContent).toContain('改名失败，请重试');
    expect(confirmDialogCount()).toBe(1);
    expect(mockRepo.renameMember).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);

    // 回车路径：同样提示并保留弹窗，不产生未处理的 rejection
    input.value = '另一个名字';
    await act(async () => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true })
      );
        input.dispatchEvent(
          new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13, bubbles: true })
        );
    });
    await flushOnce();
    expect(mockRepo.renameMember).toHaveBeenCalledTimes(2);
    expect(confirmDialogCount()).toBe(1);
    expect(unhandledRejections).toEqual([]);

    // 恢复后回车提交成功：等同点确定，弹窗关闭，只发一次请求
    input.value = '最终名字';
    await act(async () => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true })
      );
        input.dispatchEvent(
          new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13, bubbles: true })
        );
    });
    await waitUntil(() => confirmDialogCount() === 0);
    expect(mockRepo.renameMember).toHaveBeenLastCalledWith('member-1', '最终名字');
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyMentalAccountsPanel：删除成功后带账户 ID 调用 onChanged，由父级本地移除', async () => {
    const onChanged = jest.fn(async () => undefined);
    act(() => {
      root.render(
        createElement(
          App,
          null,
          createElement(FamilyMentalAccountsPanel, {
            repo: mockRepo as unknown as FamilyFinanceRepository,
            loading: false,
            items: [ledgerItem],
            members: [member],
            accounts: [mentalAccount],
            onChanged,
          })
        )
      );
    });
    await waitUntil(() => findMentalAccountMoreButton() != null);

    await clickMentalAccountDelete();
    clickButton(findConfirmOkButtonAny());
    await waitUntil(() => confirmDialogCount() === 0);

    expect(mockRepo.deleteMentalAccount).toHaveBeenCalledWith('mental-1');
    expect(onChanged).toHaveBeenCalledWith('mental-1');
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyOverviewPage：删除心理账户失败保留弹窗且无 unhandled rejection，重试成功后提示并移除', async () => {
    mockRepo.deleteMentalAccount
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValue(undefined);
    await renderOverviewWithMentalAccount();

    await clickMentalAccountDelete();
    expect(confirmDialogCount()).toBe(1);

    clickButton(findConfirmOkButtonAny());
    await flushOnce();

    expect(document.body.textContent).toContain('删除失败，请重试');
    expect(confirmDialogCount()).toBe(1);
    expect(mockRepo.deleteMentalAccount).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);

    clickButton(findConfirmOkButtonAny());
    await waitUntil(() => document.body.textContent?.includes('已删除') ?? false);
    await waitUntil(() => confirmDialogCount() === 0);
    expect(document.body.textContent).not.toContain('旅行基金');
    expect(mockRepo.listMentalAccounts).toHaveBeenCalledTimes(2);
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyOverviewPage：删除心理账户在途时取消后再次确认同一账户，只发一个请求且仍会移除', async () => {
    const gate = deferred<void>();
    mockRepo.deleteMentalAccount.mockReturnValue(gate.promise);
    await renderOverviewWithMentalAccount();

    await clickMentalAccountDelete();
    clickButton(findConfirmOkButtonAny());
    await flushOnce();
    expect(mockRepo.deleteMentalAccount).toHaveBeenCalledTimes(1);

    clickButton(findConfirmCancelButton());
    await waitUntil(() => confirmDialogCount() === 0);

    // 再次确认：复用在途请求；成功后仍要提示并移除，不能因为换了弹窗就漏掉收尾
    await clickMentalAccountDelete();
    clickButton(findConfirmOkButtonAny());
    await flushOnce();
    expect(mockRepo.deleteMentalAccount).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve();
    });
    await waitUntil(() => document.body.textContent?.includes('已删除') ?? false);
    await waitUntil(() => confirmDialogCount() === 0);
    expect(document.body.textContent).not.toContain('旅行基金');
    expect(mockRepo.deleteMentalAccount).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyOverviewPage：取消后又打开弹窗但没点确定：请求落地就提示并移除', async () => {
    const gate = deferred<void>();
    mockRepo.deleteMentalAccount.mockReturnValue(gate.promise);
    await renderOverviewWithMentalAccount();

    await clickMentalAccountDelete();
    clickButton(findConfirmOkButtonAny());
    await flushOnce();
    clickButton(findConfirmCancelButton());
    await waitUntil(() => confirmDialogCount() === 0);
    // 只打开弹窗、不点确定
    await clickMentalAccountDelete();
    await waitUntil(() => confirmDialogCount() === 1);

    // 第一个请求这时才落地：不等第二个弹窗收场，直接提示并移除
    await act(async () => {
      gate.resolve();
    });
    await waitUntil(() => document.body.textContent?.includes('已删除') ?? false);
    // 第二个弹窗的标题里也带着账户名：先关掉它，再看卡片是否已移除
    clickButton(findConfirmCancelButton());
    await waitUntil(() => confirmDialogCount() === 0);
    expect(document.body.textContent).not.toContain('旅行基金');
    const successToasts = Array.from(
      document.querySelectorAll('.ant-message-notice-content')
    ).filter(node => node.textContent?.includes('已删除'));
    expect(successToasts.length).toBe(1);
    expect(mockRepo.deleteMentalAccount).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyOverviewPage：删除心理账户在途时取消且不再打开，请求成功后仍提示并移除', async () => {
    const gate = deferred<void>();
    mockRepo.deleteMentalAccount.mockReturnValue(gate.promise);
    await renderOverviewWithMentalAccount();

    await clickMentalAccountDelete();
    clickButton(findConfirmOkButtonAny());
    await flushOnce();
    clickButton(findConfirmCancelButton());
    await waitUntil(() => confirmDialogCount() === 0);

    // 请求在途时已取消：删除其实会成功，不能因为没有弹窗收场就既不提示也不刷新
    await act(async () => {
      gate.resolve();
    });
    await waitUntil(() => document.body.textContent?.includes('已删除') ?? false);
    expect(document.body.textContent).not.toContain('旅行基金');
    expect(mockRepo.listMentalAccounts).toHaveBeenCalledTimes(2);
    expect(unhandledRejections).toEqual([]);
  });

  it('FamilyOverviewPage：删除心理账户成功但刷新失败时，账户已从界面移除', async () => {
    mockRepo.listMentalAccounts
      .mockResolvedValueOnce([mentalAccount])
      .mockRejectedValue(new Error('network down'));
    mockRepo.deleteMentalAccount.mockResolvedValue(undefined);
    await renderOverview();
    await waitUntil(() => document.body.textContent?.includes('旅行基金') ?? false);

    await clickMentalAccountDelete();
    clickButton(findConfirmOkButtonAny());
    await waitUntil(() => confirmDialogCount() === 0);

    expect(document.body.textContent).toContain('数据刷新失败');
    expect(document.body.textContent).not.toContain('旅行基金');
    expect(findMentalAccountMoreButton()).toBeUndefined();
    expect(mockRepo.deleteMentalAccount).toHaveBeenCalledTimes(1);
    expect(unhandledRejections).toEqual([]);
  });
});
