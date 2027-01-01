import { resolveMortgageLedgerBindings } from '@/lib/family-finance/mortgage-ledger-sync';
import {
  getPortfolioSnapshot,
  runMortgagePortfolio,
} from '@/lib/family-finance/mortgage-engine';
import type { FamilyLedgerItem } from '@/types/family-finance';
import type { FamilyMortgagePlanPayload } from '@/types/family-mortgage';

function liability(
  partial: Partial<FamilyLedgerItem> &
    Pick<FamilyLedgerItem, 'id' | 'name' | 'amount'>
): FamilyLedgerItem {
  return {
    userId: 'u1',
    memberId: null,
    side: 'liability',
    category: 'mortgage',
    currency: 'CNY',
    fourPot: null,
    note: null,
    createdAt: '',
    updatedAt: '',
    ...partial,
  };
}

function makePlan(
  overrides?: Partial<FamilyMortgagePlanPayload>
): FamilyMortgagePlanPayload {
  return {
    schemaVersion: 1,
    name: '测试方案',
    loanMode: 'combo',
    commercialConfig: {
      principalWan: 100,
      years: 30,
      ratePct: 3.2,
      method: 'equal_payment',
      firstPaymentDate: '2026-02-15',
    },
    providentConfig: {
      principalWan: 40,
      years: 20,
      ratePct: 2.85,
      method: 'equal_payment',
      firstPaymentDate: '2026-02-20',
    },
    rateChanges: [],
    prepayments: [],
    includeHistoryPrepayments: true,
    ...overrides,
  };
}

describe('resolveMortgageLedgerBindings', () => {
  const items = [
    liability({ id: 'lia-comm', name: '中行商贷', amount: 900_000 }),
    liability({ id: 'lia-fund', name: '公积金贷款', amount: 300_000 }),
    liability({
      id: 'lia-card',
      name: '信用卡',
      amount: 8_000,
      category: 'credit_card',
    }),
  ];

  it('无云端方案时不改账本，也不返回绑定', () => {
    const res = resolveMortgageLedgerBindings(items, null, '2026-03-01');
    expect(res.items).toBe(items);
    expect(res.commercialBinding).toBeNull();
    expect(res.providentBinding).toBeNull();
    expect(res.bindingsByLedgerId.size).toBe(0);
    expect(res.items[0].amount).toBe(900_000);
  });

  it('显式绑定按负债 ID 占用，并用当日剩余本金覆写金额', () => {
    const plan = makePlan({
      commercialConfig: {
        ...makePlan().commercialConfig,
        linkedLedgerItemId: 'lia-comm',
      },
      providentConfig: {
        ...makePlan().providentConfig,
        linkedLedgerItemId: 'lia-fund',
      },
    });
    const today = '2026-03-01';
    const snap = getPortfolioSnapshot(runMortgagePortfolio(plan, [], today), today);
    const res = resolveMortgageLedgerBindings(items, plan, today);

    expect(res.commercialBinding?.ledgerItemId).toBe('lia-comm');
    expect(res.commercialBinding?.isAutoMatched).toBe(false);
    expect(res.providentBinding?.ledgerItemId).toBe('lia-fund');
    expect(res.items.find(i => i.id === 'lia-comm')?.amount).toBe(
      snap.comm?.remainingPrincipal
    );
    expect(res.items.find(i => i.id === 'lia-card')?.amount).toBe(8_000);
  });

  it('老存档按名称自动匹配中行商贷与公积金贷款', () => {
    const plan = makePlan();
    const res = resolveMortgageLedgerBindings(items, plan, '2026-03-01');
    expect(res.commercialBinding?.ledgerItemName).toBe('中行商贷');
    expect(res.commercialBinding?.isAutoMatched).toBe(true);
    expect(res.providentBinding?.ledgerItemName).toBe('公积金贷款');
    expect(res.providentBinding?.isAutoMatched).toBe(true);
  });

  it('显式 null 解绑后不再按名称自动匹配', () => {
    const plan = makePlan({
      commercialConfig: {
        ...makePlan().commercialConfig,
        linkedLedgerItemId: null,
      },
      providentConfig: {
        ...makePlan().providentConfig,
        linkedLedgerItemId: null,
      },
    });
    const res = resolveMortgageLedgerBindings(items, plan, '2026-03-01');
    expect(res.commercialBinding).toBeNull();
    expect(res.providentBinding).toBeNull();
    expect(res.items.find(i => i.id === 'lia-comm')?.amount).toBe(900_000);
  });

  it('双轨不能重复绑定同一条负债', () => {
    const plan = makePlan({
      commercialConfig: {
        ...makePlan().commercialConfig,
        linkedLedgerItemId: 'lia-fund',
      },
    });
    const res = resolveMortgageLedgerBindings(items, plan, '2026-03-01');
    expect(res.commercialBinding?.ledgerItemId).toBe('lia-fund');
    expect(res.providentBinding).toBeNull();
  });

  it('跨扣款日后已绑定负债余额随剩余本金自动递减', () => {
    const plan = makePlan({
      loanMode: 'commercial',
      commercialConfig: {
        ...makePlan().commercialConfig,
        linkedLedgerItemId: 'lia-comm',
      },
    });
    const before = resolveMortgageLedgerBindings(items, plan, '2026-02-14');
    const after = resolveMortgageLedgerBindings(items, plan, '2026-02-15');
    const beforeAmt = before.items.find(i => i.id === 'lia-comm')?.amount ?? 0;
    const afterAmt = after.items.find(i => i.id === 'lia-comm')?.amount ?? 0;
    expect(beforeAmt).toBeGreaterThan(afterAmt);
    expect(after.commercialBinding?.remainingPrincipal).toBe(afterAmt);
  });

  it('某轨或双轨本金为 0 时把已绑定负债余额同步为 0', () => {
    const boundItems = [
      liability({
        id: 'lia-comm',
        name: '中行商贷',
        amount: 900_000,
      }),
      liability({
        id: 'lia-fund',
        name: '公积金贷款',
        amount: 300_000,
      }),
    ];
    const oneZero = makePlan({
      commercialConfig: {
        ...makePlan().commercialConfig,
        principalWan: 0,
        firstPaymentDate: '2028-06-15',
        linkedLedgerItemId: 'lia-comm',
      },
      providentConfig: {
        ...makePlan().providentConfig,
        linkedLedgerItemId: 'lia-fund',
      },
    });
    const oneRes = resolveMortgageLedgerBindings(boundItems, oneZero, '2026-03-01');
    expect(oneRes.snapshot.comm?.notDisbursed).toBe(false);
    expect(oneRes.items.find(i => i.id === 'lia-comm')?.amount).toBe(0);
    expect(oneRes.commercialBinding?.remainingPrincipal).toBe(0);
    expect(oneRes.items.find(i => i.id === 'lia-fund')?.amount).toBeGreaterThan(0);

    const bothZero = makePlan({
      commercialConfig: {
        ...makePlan().commercialConfig,
        principalWan: 0,
        linkedLedgerItemId: 'lia-comm',
      },
      providentConfig: {
        ...makePlan().providentConfig,
        principalWan: 0,
        linkedLedgerItemId: 'lia-fund',
      },
    });
    const bothRes = resolveMortgageLedgerBindings(
      boundItems,
      bothZero,
      '2026-03-01'
    );
    expect(bothRes.items.find(i => i.id === 'lia-comm')?.amount).toBe(0);
    expect(bothRes.items.find(i => i.id === 'lia-fund')?.amount).toBe(0);
  });
});
