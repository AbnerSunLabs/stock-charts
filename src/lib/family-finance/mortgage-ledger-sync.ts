/**
 * 以房贷计算实时剩余本金为真源，解析并覆写财务总览/资产记账中的关联负债。
 */

import type { FamilyLedgerItem } from '@/types/family-finance';
import type {
  FamilyMortgagePlanPayload,
  LoanTrackKind,
  MortgageTrackConfig,
  PortfolioSnapshot,
  TrackSnapshot,
} from '@/types/family-mortgage';
import {
  getPortfolioSnapshot,
  runMortgagePortfolio,
} from '@/lib/family-finance/mortgage-engine';
import { round2 } from '@/lib/family-finance/mortgage-date';

/** 单条已绑定负债与对应贷款轨道的同步结果。 */
export interface MortgageTrackLedgerBinding {
  ledgerItemId: string;
  ledgerItemName: string;
  track: LoanTrackKind;
  trackLabel: '商业贷款余额' | '公积金贷款余额';
  remainingPrincipal: number;
  rawLedgerAmount: number;
  isAutoMatched: boolean;
}

/** 房贷方案与账本负债的解析结果。 */
export interface MortgageLedgerSyncResult {
  items: FamilyLedgerItem[];
  bindingsByLedgerId: ReadonlyMap<string, MortgageTrackLedgerBinding>;
  commercialBinding: MortgageTrackLedgerBinding | null;
  providentBinding: MortgageTrackLedgerBinding | null;
  snapshot: PortfolioSnapshot;
}

const EMPTY_SNAPSHOT: PortfolioSnapshot = {
  comm: null,
  fund: null,
  totalRemaining: 0,
  totalMonthly: 0,
  totalMonthlyPrincipal: 0,
  totalMonthlyInterest: 0,
  paidPrincipal: 0,
  paidInterest: 0,
  remainingInterest: 0,
  totalInterest: 0,
  maxPayoffYM: null,
  anyDisbursed: false,
  isPaidOff: false,
};

const TRACK_LABEL: Record<
  LoanTrackKind,
  MortgageTrackLedgerBinding['trackLabel']
> = {
  commercial: '商业贷款余额',
  provident: '公积金贷款余额',
};

function isExplicitBindingId(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function trackConfigOf(
  plan: FamilyMortgagePlanPayload,
  track: LoanTrackKind
): MortgageTrackConfig {
  return track === 'commercial' ? plan.commercialConfig : plan.providentConfig;
}

function isTrackActive(
  plan: FamilyMortgagePlanPayload,
  track: LoanTrackKind
): boolean {
  return track === 'commercial'
    ? plan.loanMode !== 'provident'
    : plan.loanMode !== 'commercial';
}

function snapshotOf(
  snapshot: PortfolioSnapshot,
  track: LoanTrackKind
): TrackSnapshot | null {
  return track === 'commercial' ? snapshot.comm : snapshot.fund;
}

function matchesTrackName(name: string, track: LoanTrackKind): boolean {
  if (track === 'commercial') {
    return name.includes('商贷') || name.includes('商业');
  }
  return name.includes('公积金');
}

function unusedLiabilities(
  items: readonly FamilyLedgerItem[],
  occupied: ReadonlySet<string>
): FamilyLedgerItem[] {
  return items.filter(
    item => item.side === 'liability' && !occupied.has(item.id)
  );
}

/** 优先在房贷分类中匹配；若没有房贷分类负债，再放宽到全部未占用负债。 */
function autoMatchPool(
  items: readonly FamilyLedgerItem[],
  occupied: ReadonlySet<string>
): FamilyLedgerItem[] {
  const unused = unusedLiabilities(items, occupied);
  const mortgages = unused.filter(item => item.category === 'mortgage');
  return mortgages.length > 0 ? mortgages : unused;
}

function findUniqueAutoMatch(
  items: readonly FamilyLedgerItem[],
  occupied: ReadonlySet<string>,
  track: LoanTrackKind
): FamilyLedgerItem | null {
  const hits = autoMatchPool(items, occupied).filter(item =>
    matchesTrackName(item.name, track)
  );
  return hits.length === 1 ? hits[0] : null;
}

function makeBinding(
  item: FamilyLedgerItem,
  track: LoanTrackKind,
  remainingPrincipal: number,
  isAutoMatched: boolean
): MortgageTrackLedgerBinding {
  return {
    ledgerItemId: item.id,
    ledgerItemName: item.name,
    track,
    trackLabel: TRACK_LABEL[track],
    remainingPrincipal: round2(remainingPrincipal),
    rawLedgerAmount: item.amount,
    isAutoMatched,
  };
}

function occupyExplicitBinding(
  items: readonly FamilyLedgerItem[],
  occupied: Set<string>,
  plan: FamilyMortgagePlanPayload,
  snapshot: PortfolioSnapshot,
  track: LoanTrackKind
): MortgageTrackLedgerBinding | null {
  if (!isTrackActive(plan, track)) return null;
  const linkedId = trackConfigOf(plan, track).linkedLedgerItemId;
  if (!isExplicitBindingId(linkedId)) return null;
  const item = items.find(
    candidate =>
      candidate.side === 'liability' &&
      candidate.id === linkedId &&
      !occupied.has(candidate.id)
  );
  if (!item) return null;
  occupied.add(item.id);
  const snap = snapshotOf(snapshot, track);
  return makeBinding(item, track, snap?.remainingPrincipal ?? 0, false);
}

function occupyAutoBinding(
  items: readonly FamilyLedgerItem[],
  occupied: Set<string>,
  plan: FamilyMortgagePlanPayload,
  snapshot: PortfolioSnapshot,
  track: LoanTrackKind
): MortgageTrackLedgerBinding | null {
  if (!isTrackActive(plan, track)) return null;
  if (trackConfigOf(plan, track).linkedLedgerItemId !== undefined) return null;
  const item = findUniqueAutoMatch(items, occupied, track);
  if (!item) return null;
  occupied.add(item.id);
  const snap = snapshotOf(snapshot, track);
  return makeBinding(item, track, snap?.remainingPrincipal ?? 0, true);
}

function applyBindingsToItems(
  items: readonly FamilyLedgerItem[],
  bindingsByLedgerId: ReadonlyMap<string, MortgageTrackLedgerBinding>,
  snapshot: PortfolioSnapshot
): FamilyLedgerItem[] {
  return items.map(item => {
    const binding = bindingsByLedgerId.get(item.id);
    if (!binding) return item;
    const snap = snapshotOf(snapshot, binding.track);
    if (!snap || snap.notDisbursed) return item;
    return { ...item, amount: round2(snap.remainingPrincipal) };
  });
}

/**
 * 解析房贷轨道与账本负债的绑定，并用当日实时剩余本金覆写已放款轨道对应负债金额。
 * 无云端方案时原样返回账本，绝不用演示方案覆写真实负债。
 */
export function resolveMortgageLedgerBindings(
  items: FamilyLedgerItem[],
  plan: FamilyMortgagePlanPayload | null,
  todayDate: string
): MortgageLedgerSyncResult {
  if (plan === null) {
    return {
      items,
      bindingsByLedgerId: new Map(),
      commercialBinding: null,
      providentBinding: null,
      snapshot: EMPTY_SNAPSHOT,
    };
  }

  const portfolio = runMortgagePortfolio(plan, [], todayDate);
  const snapshot = getPortfolioSnapshot(portfolio, todayDate);
  const occupied = new Set<string>();
  const commercialExplicit = occupyExplicitBinding(
    items,
    occupied,
    plan,
    snapshot,
    'commercial'
  );
  const providentExplicit = occupyExplicitBinding(
    items,
    occupied,
    plan,
    snapshot,
    'provident'
  );
  const commercialBinding =
    commercialExplicit ??
    occupyAutoBinding(items, occupied, plan, snapshot, 'commercial');
  const providentBinding =
    providentExplicit ??
    occupyAutoBinding(items, occupied, plan, snapshot, 'provident');

  const bindingsByLedgerId = new Map<string, MortgageTrackLedgerBinding>();
  if (commercialBinding) {
    bindingsByLedgerId.set(commercialBinding.ledgerItemId, commercialBinding);
  }
  if (providentBinding) {
    bindingsByLedgerId.set(providentBinding.ledgerItemId, providentBinding);
  }

  return {
    items: applyBindingsToItems(items, bindingsByLedgerId, snapshot),
    bindingsByLedgerId,
    commercialBinding,
    providentBinding,
    snapshot,
  };
}
