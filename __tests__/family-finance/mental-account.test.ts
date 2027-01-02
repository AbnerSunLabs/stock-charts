import type { FamilyLedgerItem, FamilyMember, FamilyMentalAccount } from '@/types/family-finance';
import {
  aggregateMentalGoalsByPriority,
  assertMentalAccountDateRange,
  buildMentalGoalOverview,
  compareMentalAccountPace,
  computeMentalAccountProgress,
  computeMentalAccountTimeProgress,
  formatMentalLedgerOptionLabel,
  groupMentalAccountsByPriority,
  listSelectableMentalLedgerItems,
} from '@/lib/family-finance/mental-account';

function ledger(
  partial: Partial<FamilyLedgerItem> & Pick<FamilyLedgerItem, 'id' | 'amount' | 'fourPot'>
): FamilyLedgerItem {
  return {
    userId: 'u1',
    memberId: 'm1',
    side: 'asset',
    category: 'cash',
    name: '账目',
    currency: 'CNY',
    note: null,
    createdAt: '',
    updatedAt: '',
    ...partial,
  };
}

function account(
  partial: Partial<FamilyMentalAccount> & Pick<FamilyMentalAccount, 'id' | 'ledgerItemIds'>
): FamilyMentalAccount {
  return {
    userId: 'u1',
    name: '应急金',
    targetAmount: 10000,
    priority: 'P1',
    startDate: '2026-01-01',
    targetDate: '2026-12-31',
    showLinkedAccounts: true,
    createdAt: '',
    updatedAt: '',
    ...partial,
  };
}

describe('computeMentalAccountProgress', () => {
  it('按关联的活钱/稳钱/长钱合计计算进度与超额', () => {
    const items = [
      ledger({ id: 'a', amount: 3000, fourPot: 'liquid', name: '活期' }),
      ledger({ id: 'b', amount: 4000, fourPot: 'stable', name: '国债' }),
      ledger({ id: 'c', amount: 4000, fourPot: 'long_term', name: '股票' }),
      ledger({ id: 'd', amount: 9999, fourPot: 'insurance', name: '保险金' }),
    ];
    const result = computeMentalAccountProgress(
      account({ id: 'ma1', targetAmount: 10000, ledgerItemIds: ['a', 'b', 'c', 'd'] }),
      items
    );
    expect(result.current).toBe(11000);
    expect(result.percent).toBeCloseTo(1.1);
    expect(result.chartPercent).toBe(1);
    expect(result.overflow).toBe(1000);
  });

  it('忽略已删除、insurance 或未标注四笔钱的关联', () => {
    const result = computeMentalAccountProgress(
      account({ id: 'ma1', targetAmount: 10000, ledgerItemIds: ['gone', 'x', 'y'] }),
      [
        ledger({ id: 'x', amount: 3000, fourPot: 'insurance' }),
        ledger({ id: 'y', amount: 2000, fourPot: null }),
      ]
    );
    expect(result.current).toBe(0);
    expect(result.percent).toBe(0);
    expect(result.chartPercent).toBe(0);
    expect(result.overflow).toBe(0);
  });

  it('目标非法时进度为 0', () => {
    const result = computeMentalAccountProgress(
      account({ id: 'ma1', targetAmount: 0, ledgerItemIds: ['a'] }),
      [ledger({ id: 'a', amount: 100, fourPot: 'liquid' })]
    );
    expect(result.percent).toBe(0);
    expect(result.chartPercent).toBe(0);
  });
});

describe('assertMentalAccountDateRange', () => {
  it('开始等于达成时通过', () => {
    expect(() => assertMentalAccountDateRange('2026-07-24', '2026-07-24')).not.toThrow();
  });

  it('开始晚于达成时抛错', () => {
    expect(() => assertMentalAccountDateRange('2026-08-01', '2026-07-24')).toThrow(
      '开始日期不能晚于预期达成日期'
    );
  });
});

describe('groupMentalAccountsByPriority', () => {
  it('按 P0→P1→P2 分组，空组省略，组内按 targetDate 升序', () => {
    const groups = groupMentalAccountsByPriority([
      account({ id: 'p2a', priority: 'P2', targetDate: '2027-01-01', ledgerItemIds: [] }),
      account({ id: 'p0b', priority: 'P0', targetDate: '2026-12-01', ledgerItemIds: [] }),
      account({ id: 'p0a', priority: 'P0', targetDate: '2026-06-01', ledgerItemIds: [] }),
      account({ id: 'p1a', priority: 'P1', targetDate: '2026-09-01', ledgerItemIds: [] }),
    ]);
    expect(groups.map(g => g.priority)).toEqual(['P0', 'P1', 'P2']);
    expect(groups[0].accounts.map(a => a.id)).toEqual(['p0a', 'p0b']);
    expect(groups[1].accounts.map(a => a.id)).toEqual(['p1a']);
    expect(groups[2].accounts.map(a => a.id)).toEqual(['p2a']);
  });

  it('无账户时返回空数组', () => {
    expect(groupMentalAccountsByPriority([])).toEqual([]);
  });
});

describe('aggregateMentalGoalsByPriority', () => {
  it('空列表返回三档 0', () => {
    expect(aggregateMentalGoalsByPriority([], [])).toEqual([
      { priority: 'P0', targetSum: 0, currentSum: 0 },
      { priority: 'P1', targetSum: 0, currentSum: 0 },
      { priority: 'P2', targetSum: 0, currentSum: 0 },
    ]);
  });

  it('按优先级合计目标与已达成（超额 current 仍计入）', () => {
    const items = [
      ledger({ id: 'a', amount: 6000, fourPot: 'liquid' }),
      ledger({ id: 'b', amount: 2000, fourPot: 'stable' }),
    ];
    const result = aggregateMentalGoalsByPriority(
      [
        account({
          id: 'ma0',
          priority: 'P0',
          targetAmount: 5000,
          ledgerItemIds: ['a'],
        }),
        account({
          id: 'ma1',
          priority: 'P1',
          targetAmount: 10000,
          ledgerItemIds: ['b'],
        }),
      ],
      items
    );
    expect(result).toEqual([
      { priority: 'P0', targetSum: 5000, currentSum: 6000 },
      { priority: 'P1', targetSum: 10000, currentSum: 2000 },
      { priority: 'P2', targetSum: 0, currentSum: 0 },
    ]);
  });
});

describe('listSelectableMentalLedgerItems', () => {
  const members: FamilyMember[] = [
    {
      id: 'm1',
      userId: 'u1',
      name: '我',
      role: 'self',
      sortOrder: 0,
      createdAt: '',
      updatedAt: '',
    },
  ];

  const items = [
    ledger({ id: 'l1', amount: 1000, fourPot: 'liquid', name: '招商活期', memberId: 'm1' }),
    ledger({ id: 'l2', amount: 2000, fourPot: 'stable', name: '国债', memberId: 'm1' }),
    ledger({ id: 'l3', amount: 3000, fourPot: 'long_term', name: '指数基金', memberId: 'm1' }),
    ledger({ id: 'l4', amount: 4000, fourPot: 'insurance', name: '保险金', memberId: 'm1' }),
  ];

  it('返回未被占用的活钱/稳钱/长钱，排除 insurance', () => {
    const accounts = [account({ id: 'ma1', ledgerItemIds: ['l1'] })];
    const selectable = listSelectableMentalLedgerItems({
      items,
      members,
      allAccounts: accounts,
      editingAccountId: null,
    });
    expect(selectable.map(s => s.id).sort()).toEqual(['l2', 'l3']);
  });

  it('编辑时保留本账户已关联条目', () => {
    const accounts = [account({ id: 'ma1', ledgerItemIds: ['l1'] })];
    const selectable = listSelectableMentalLedgerItems({
      items,
      members,
      allAccounts: accounts,
      editingAccountId: 'ma1',
    });
    expect(selectable.map(s => s.id).sort()).toEqual(['l1', 'l2', 'l3']);
  });
});

describe('formatMentalLedgerOptionLabel', () => {
  it('包含账目名、成员、四笔钱标签与金额', () => {
    const label = formatMentalLedgerOptionLabel(
      ledger({ id: 'l1', amount: 1234.5, fourPot: 'stable', name: '国债', memberId: 'm1' }),
      new Map([['m1', '我']])
    );
    expect(label).toContain('国债');
    expect(label).toContain('我');
    expect(label).toContain('稳钱');
    expect(label).toMatch(/¥|￥|1,234/);
  });

  it('amountsVisible=false 时选项文案遮蔽金额不泄密', () => {
    const label = formatMentalLedgerOptionLabel(
      ledger({ id: 'l1', amount: 1234.5, fourPot: 'stable', name: '国债', memberId: 'm1' }),
      new Map([['m1', '我']]),
      false
    );
    expect(label).toContain('国债');
    expect(label).toContain('****');
    expect(label).not.toMatch(/¥|￥|1,234/);
  });
});

describe('computeMentalAccountTimeProgress', () => {
  it('按日历日比例并夹到 [0,1]', () => {
    expect(computeMentalAccountTimeProgress('2026-01-01', '2026-01-11', '2025-12-31')).toBe(0);
    expect(computeMentalAccountTimeProgress('2026-01-01', '2026-01-11', '2026-01-06')).toBeCloseTo(0.5);
    expect(computeMentalAccountTimeProgress('2026-01-01', '2026-01-11', '2026-01-11')).toBe(1);
    expect(computeMentalAccountTimeProgress('2026-01-01', '2026-01-11', '2026-02-01')).toBe(1);
  });

  it('起止同日：今天起算为 100%', () => {
    expect(computeMentalAccountTimeProgress('2026-07-24', '2026-07-24', '2026-07-23')).toBe(0);
    expect(computeMentalAccountTimeProgress('2026-07-24', '2026-07-24', '2026-07-24')).toBe(1);
  });
});

describe('compareMentalAccountPace', () => {
  it('按百分号两位比较并返回对应文案', () => {
    expect(compareMentalAccountPace(0.6, 0.5).message).toBe('领先于计划');
    expect(compareMentalAccountPace(0.4, 0.5).message).toBe('落后于计划');
    expect(compareMentalAccountPace(0.5, 0.5).message).toBe('与计划同步');
    expect(compareMentalAccountPace(0.50004, 0.5).message).toBe('与计划同步');
  });
});

describe('buildMentalGoalOverview', () => {
  it('空列表时返回 0 汇总与固定三档空环', () => {
    const overview = buildMentalGoalOverview([], [], '2027-01-02');
    expect(overview.totalAccounts).toBe(0);
    expect(overview.totalTarget).toBe(0);
    expect(overview.totalCurrent).toBe(0);
    expect(overview.totalRemaining).toBe(0);
    expect(overview.totalDepositRatio).toBe(0);
    expect(overview.totalWeightedTimeRatio).toBe(0);
    expect(overview.paceCounts).toEqual({ ahead: 0, on_track: 0, behind: 0 });
    expect(overview.tiers.map(t => [t.priority, t.accountCount])).toEqual([
      ['P0', 0],
      ['P1', 0],
      ['P2', 0],
    ]);
  });

  it('按三档独立计算完成率、按目标金额加权的时间进度与节奏计数', () => {
    const items = [
      ledger({ id: 'l1', amount: 2000, fourPot: 'liquid' }),
      ledger({ id: 'l2', amount: 500000, fourPot: 'long_term' }),
    ];
    const overview = buildMentalGoalOverview(
      [
        account({
          id: 'p0-1',
          priority: 'P0',
          targetAmount: 10000,
          startDate: '2026-01-01',
          targetDate: '2026-12-31',
          ledgerItemIds: ['l1'],
        }),
        account({
          id: 'p2-1',
          priority: 'P2',
          targetAmount: 2000000,
          startDate: '2026-01-01',
          targetDate: '2036-01-01',
          ledgerItemIds: ['l2'],
        }),
      ],
      items,
      '2027-01-01'
    );

    expect(overview.totalAccounts).toBe(2);
    expect(overview.totalCurrent).toBe(502000);
    expect(overview.totalTarget).toBe(2010000);
    expect(overview.totalRemaining).toBe(1508000);
    expect(overview.totalDepositRatio).toBeCloseTo(502000 / 2010000, 5);
    expect(overview.paceCounts).toEqual({ ahead: 1, on_track: 0, behind: 1 });

    const [p0, p1, p2] = overview.tiers;
    expect(p0.accountCount).toBe(1);
    expect(p0.depositRatio).toBeCloseTo(0.2, 5);
    expect(p0.weightedTimeRatio).toBe(1);
    expect(p0.remainingSum).toBe(8000);
    expect(p0.paceStatus).toBe('behind');

    expect(p1.accountCount).toBe(0);
    expect(p1.depositRatio).toBe(0);
    expect(p1.weightedTimeRatio).toBe(0);

    expect(p2.accountCount).toBe(1);
    expect(p2.depositRatio).toBeCloseTo(0.25, 5);
    expect(p2.weightedTimeRatio).toBeCloseTo(0.1, 2);
    expect(p2.paceStatus).toBe('ahead');
  });

  it('超额达成时环弧完成率夹到 1、缺口归 0', () => {
    const overview = buildMentalGoalOverview(
      [
        account({
          id: 'p0-over',
          priority: 'P0',
          targetAmount: 5000,
          startDate: '2026-01-01',
          targetDate: '2026-12-31',
          ledgerItemIds: ['l1'],
        }),
      ],
      [ledger({ id: 'l1', amount: 8000, fourPot: 'liquid' })],
      '2026-06-01'
    );
    expect(overview.tiers[0].depositRatio).toBe(1);
    expect(overview.tiers[0].rawDepositRatio).toBeCloseTo(1.6, 5);
    expect(overview.tiers[0].remainingSum).toBe(0);
    expect(overview.totalRemaining).toBe(0);
  });
});
