import type { FamilyLedgerItem, FamilyMember, FourPot } from '@/types/family-finance';
import { roundMoney } from '@/lib/family-finance/aggregates';
import { formatCny } from '@/lib/family-finance/format';

/** 桑基边：source/target 即节点展示名（含金额）。 */
export interface FamilyAssetSankeyLink {
  source: string;
  target: string;
  value: number;
}

export interface BuildFamilyAssetSankeyLinksOptions {
  /** 为 false 时节点名中的金额显示为 ****；缺省视为显示 */
  amountsVisible?: boolean;
}

const POT_ORDER: FourPot[] = ['liquid', 'stable', 'long_term', 'insurance'];

/** 桑基中间层用更短的保险标签。 */
const SANK_POT_LABELS: Record<FourPot, string> = {
  liquid: '活钱',
  stable: '稳钱',
  long_term: '长钱',
  insurance: '保险',
};

function potNodeLabel(pot: FourPot, amount: number, amountsVisible: boolean): string {
  return `${SANK_POT_LABELS[pot]} · ${formatCny(amount, { visible: amountsVisible })}`;
}

function liabilityItemLabel(item: FamilyLedgerItem, amountsVisible: boolean): string {
  return `${item.name} · ${formatCny(item.amount, { visible: amountsVisible })}`;
}

function assetItemLabel(
  item: FamilyLedgerItem,
  memberNameById: Map<string, string>,
  amountsVisible: boolean
): string {
  const member =
    item.memberId != null ? (memberNameById.get(item.memberId) ?? '未知成员') : '家庭';
  return `${item.name} · ${member} · ${formatCny(item.amount, { visible: amountsVisible })}`;
}

/** 桑基汇总节点前缀（用于加宽柱与顶部标注）。 */
export const SANK_LIABILITY_HUB_PREFIX = '负债';
export const SANK_TOTAL_HUB_PREFIX = '总资产';

export function isSankeyHubNode(key: string): boolean {
  return key.startsWith(`${SANK_LIABILITY_HUB_PREFIX} ·`) || key.startsWith(`${SANK_TOTAL_HUB_PREFIX} ·`);
}

const SANKEY_ZWSP = '\u200B';

/**
 * 为重名节点（尤其是金额隐匿模式下同名同成员的账目）追加零宽空格去重，
 * 确保 G2 桑基图不把不同条目合并为同一个节点，同时肉眼展示文案保持不变。
 */
function createUniqueNodeKey(): (label: string) => string {
  const counts = new Map<string, number>();
  return (label: string): string => {
    const seen = counts.get(label) ?? 0;
    counts.set(label, seen + 1);
    return seen === 0 ? label : `${label}${SANKEY_ZWSP.repeat(seen)}`;
  };
}

/** 去除用于节点去重的尾部零宽空格，供 tooltip / 展示层使用。 */
export function stripSankeyDisambiguator(key: string): string {
  return key.replace(/\u200B+$/g, '');
}

/**
 * 将活账映射为桑基边：
 * 负债条目 → 负债 → 总资产 → 四笔钱 → 资产条目；
 * 净资产（>0）→ 总资产。
 */
export function buildFamilyAssetSankeyLinks(
  items: FamilyLedgerItem[],
  members: FamilyMember[],
  options?: BuildFamilyAssetSankeyLinksOptions
): FamilyAssetSankeyLink[] {
  const amountsVisible = options?.amountsVisible !== false;
  const memberNameById = new Map(members.map(m => [m.id, m.name]));
  const assets = items.filter(
    i => i.side === 'asset' && i.fourPot != null && i.amount > 0
  );
  if (assets.length === 0) return [];

  const liabilities = items.filter(i => i.side === 'liability' && i.amount > 0);
  const totalAssets = roundMoney(assets.reduce((s, i) => s + i.amount, 0));
  const totalLiabilities = roundMoney(liabilities.reduce((s, i) => s + i.amount, 0));
  const netWorth = roundMoney(totalAssets - totalLiabilities);

  const totalNode = `${SANK_TOTAL_HUB_PREFIX} · ${formatCny(totalAssets, { visible: amountsVisible })}`;
  const liabilityNode = `${SANK_LIABILITY_HUB_PREFIX} · ${formatCny(totalLiabilities, { visible: amountsVisible })}`;
  const uniqueLiabilityKey = createUniqueNodeKey();
  const uniqueAssetKey = createUniqueNodeKey();
  const links: FamilyAssetSankeyLink[] = [];

  for (const item of liabilities) {
    links.push({
      source: uniqueLiabilityKey(liabilityItemLabel(item, amountsVisible)),
      target: liabilityNode,
      value: roundMoney(item.amount),
    });
  }

  if (totalLiabilities > 0) {
    links.push({
      source: liabilityNode,
      target: totalNode,
      value: totalLiabilities,
    });
  }

  if (netWorth > 0) {
    links.push({
      source: `净资产 · ${formatCny(netWorth, { visible: amountsVisible })}`,
      target: totalNode,
      value: netWorth,
    });
  }

  const potSums = new Map<FourPot, number>();
  for (const pot of POT_ORDER) potSums.set(pot, 0);
  for (const item of assets) {
    const pot = item.fourPot as FourPot;
    potSums.set(pot, roundMoney((potSums.get(pot) ?? 0) + item.amount));
  }

  for (const pot of POT_ORDER) {
    const sum = potSums.get(pot) ?? 0;
    if (sum <= 0) continue;
    const potLabel = potNodeLabel(pot, sum, amountsVisible);
    links.push({
      source: totalNode,
      target: potLabel,
      value: sum,
    });

    for (const item of assets.filter(a => a.fourPot === pot)) {
      links.push({
        source: potLabel,
        target: uniqueAssetKey(assetItemLabel(item, memberNameById, amountsVisible)),
        value: roundMoney(item.amount),
      });
    }
  }

  return links;
}

/** 是否存在负债汇总柱（决定顶部「负债」标注）。 */
export function hasSankeyLiabilityHub(links: FamilyAssetSankeyLink[]): boolean {
  return links.some(
    l =>
      l.source.startsWith(`${SANK_LIABILITY_HUB_PREFIX} ·`) ||
      l.target.startsWith(`${SANK_LIABILITY_HUB_PREFIX} ·`)
  );
}
