/**
 * 旭日图持仓草稿本地持久化。
 *
 * 总投资额与全部叶子金额防抖写入 localStorage（键见 POSITION_DRAFT_STORAGE_KEY），
 * 刷新或切走工具后回到页面时自动恢复，避免整棵分类树从头重填。
 * 读取带结构校验：坏数据（损坏 JSON、形状不对、非法金额）与隐私模式等
 * 存储不可用场景一律静默回退空表单，不阻断录入。
 */

/** 草稿在 localStorage 中的键 */
export const POSITION_DRAFT_STORAGE_KEY = 'sunburst:position-draft';

/** 草稿防抖写入间隔（毫秒） */
export const POSITION_DRAFT_DEBOUNCE_MS = 400;

/** 草稿结构：与页面表单状态一一对应 */
export interface PositionDraft {
  totalInvestment: number | null;
  leafAmounts: Record<string, number>;
}

/** 总投资额合法性：必须为正数（0 无法出图，恢复它只会得到注定不可用的状态） */
function isValidAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** 叶子金额合法性：必须为正数（页面录入时 0 会被删除，不会存入草稿） */
function isValidLeafAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** 是否普通对象（排除 null 与数组） */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 解析并校验草稿原文。
 * 结构或数值不合法时返回 null，由调用方回退空表单。
 */
function parseDraft(raw: string | null): PositionDraft | null {
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;

  const { totalInvestment, leafAmounts } = parsed;
  const total =
    totalInvestment == null
      ? null
      : isValidAmount(totalInvestment)
        ? totalInvestment
        : null;
  if (!isPlainObject(leafAmounts)) return null;
  for (const value of Object.values(leafAmounts)) {
    if (!isValidLeafAmount(value)) return null;
  }

  return { totalInvestment: total, leafAmounts: leafAmounts as Record<string, number> };
}

/** 草稿是否为空（无总投资额且无任何叶子金额）；空草稿不恢复、不落盘 */
export function isDraftEmpty(draft: PositionDraft): boolean {
  return draft.totalInvestment == null && Object.keys(draft.leafAmounts).length === 0;
}

/**
 * 读取本地草稿。
 * 不存在、为空或不合法时返回 null；存储不可用（隐私模式等）静默降级。
 */
export function loadPositionDraft(): PositionDraft | null {
  try {
    const draft = parseDraft(window.localStorage.getItem(POSITION_DRAFT_STORAGE_KEY));
    if (!draft || isDraftEmpty(draft)) return null;
    return draft;
  } catch {
    return null;
  }
}

/**
 * 写入本地草稿（调用方负责防抖）。
 * 空表单时移除键，避免残留空草稿；写失败静默降级。
 */
export function savePositionDraft(draft: PositionDraft): void {
  try {
    if (isDraftEmpty(draft)) {
      window.localStorage.removeItem(POSITION_DRAFT_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(
      POSITION_DRAFT_STORAGE_KEY,
      JSON.stringify(draft)
    );
  } catch {
    /* 存储不可用时草稿仅是兜底能力，不阻断录入 */
  }
}

/** 移除本地草稿（清空重填时调用）；失败静默降级 */
export function clearPositionDraft(): void {
  try {
    window.localStorage.removeItem(POSITION_DRAFT_STORAGE_KEY);
  } catch {
    /* 同上 */
  }
}

/** 恢复提示用条目数：叶子金额条数 + 已填总投资额计 1 条 */
export function countDraftItems(draft: PositionDraft): number {
  return (
    Object.keys(draft.leafAmounts).length +
    (draft.totalInvestment != null ? 1 : 0)
  );
}
