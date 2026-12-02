import { A500_ESSAYS, type IndexEssay } from '@/lib/index-levels/a500-essays';
import { quoteUrl } from '@/lib/index-levels/catalog';

export type { IndexEssay };

const INDEX_ESSAYS: Record<string, IndexEssay[]> = {
  '000510.SH': A500_ESSAYS,
};

/** 这只指数要放在右侧的发言。没有时返回空数组。 */
export function essaysForIndex(code: string): IndexEssay[] {
  return INDEX_ESSAYS[code] ?? [];
}

/** 随笔原文链接，复用且慢帖统一构造器。 */
export function essayHref(postId: number): string {
  return quoteUrl(postId);
}
