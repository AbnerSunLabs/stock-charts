import type {
  GridStrategyConfigV1,
  GridStrategySnapshotV1,
} from '@/types/grid-strategy-storage';
import type { GridParams } from '@/types/grid';
import {
  assertSuccessfulGridSnapshot,
  parseSavedGridStrategy,
} from '@/lib/grid/grid-strategy-storage';

/** 计算器草稿 sessionStorage 键（版本化，与 grid:pending-save:v1 同惯例） */
export const GRID_CALCULATOR_DRAFT_KEY = 'grid:calculator-draft:v1';

/** 草稿 TTL：与待保存意图一致，30 分钟 */
const DRAFT_TTL_MS = 30 * 60 * 1000;

/** 计算器草稿：调参配置 + 未保存结果（null 表示当时尚无有效结果） */
export interface GridCalculatorDraft {
  config: GridStrategyConfigV1;
  resultSnapshot: GridStrategySnapshotV1 | null;
}

interface CalculatorDraftV1 {
  version: 1;
  savedAt: string;
  config: GridStrategyConfigV1;
  resultSnapshot: GridStrategySnapshotV1 | null;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** sessionStorage 安全访问（隐私模式等场景访问器可能抛异常）：统一兜底返回 null，调用方静默降级 */
export function getSessionStorageSafe(): StorageLike | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** 数值参数键清单：镜像 grid-strategy-storage 的 GRID_PARAM_NUMBER_KEYS，用于无快照草稿的结构校验 */
const GRID_PARAM_NUMBER_KEYS = [
  'minTradeUnit',
  'priceUnit',
  'basePrice',
  'minPrice',
  'totalBudget',
  'amountPerGrid',
  'smallGridStep',
  'mediumGridStep',
  'largeGridStep',
  'amountMultiplier',
  'profitReserveMultiplier',
  'buyCommissionRate',
  'sellCommissionRate',
  'minCommission',
  'stampDutyRate',
  'transferFeeRate',
  'slippageTicks',
] as const satisfies ReadonlyArray<keyof GridParams>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isExpired(iso: string, nowMs: number): boolean {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return true;
  return nowMs - ts > DRAFT_TTL_MS;
}

/**
 * 无结果快照时的配置结构校验（有快照时走 parseSavedGridStrategy 全量校验）。
 * 只放行结构与类型完好的配置，损坏数据交由调用方按无草稿处理。
 */
function isValidDraftConfig(value: unknown): value is GridStrategyConfigV1 {
  if (!isRecord(value) || !isRecord(value.params)) return false;
  if (typeof value.dynamicGridEnabled !== 'boolean') return false;
  if (
    value.dynamicGridMode !== 'stable' &&
    value.dynamicGridMode !== 'aggressive'
  ) {
    return false;
  }
  const budgetMode = value.params.budgetMode;
  if (budgetMode !== 'auto' && budgetMode !== 'manual') return false;
  for (const key of GRID_PARAM_NUMBER_KEYS) {
    const num: unknown = value.params[key];
    if (typeof num !== 'number' || !Number.isFinite(num)) return false;
  }
  return true;
}

function parseDraftPayload(
  parsed: Record<string, unknown>
): GridCalculatorDraft | null {
  const snapshot: unknown = parsed.resultSnapshot;
  if (snapshot != null) {
    try {
      // 借 parseSavedGridStrategy 一次性校验 config + snapshot 结构（与 pending-save 同惯例）
      const saved = parseSavedGridStrategy({
        id: 'draft',
        name: 'draft',
        schema_version: 1,
        config: parsed.config,
        result_snapshot: snapshot,
        created_at: parsed.savedAt,
        updated_at: parsed.savedAt,
      });
      return { config: saved.config, resultSnapshot: saved.resultSnapshot };
    } catch {
      return null;
    }
  }
  if (!isValidDraftConfig(parsed.config)) return null;
  return { config: parsed.config, resultSnapshot: null };
}

/**
 * 写入计算器草稿（调用方负责防抖）。结果快照校验失败时降级为仅存参数；
 * 序列化/写入异常（配额满、隐私模式）静默放弃，不影响页面主流程。
 */
export function writeGridCalculatorDraft(
  config: GridStrategyConfigV1,
  resultSnapshot: GridStrategySnapshotV1 | null,
  storage: StorageLike,
  now: Date = new Date()
): void {
  let storableSnapshot: GridStrategySnapshotV1 | null = null;
  if (resultSnapshot != null) {
    try {
      storableSnapshot = assertSuccessfulGridSnapshot(resultSnapshot);
    } catch {
      storableSnapshot = null;
    }
  }
  const wrapper: CalculatorDraftV1 = {
    version: 1,
    savedAt: now.toISOString(),
    config,
    resultSnapshot: storableSnapshot,
  };
  try {
    storage.setItem(GRID_CALCULATOR_DRAFT_KEY, JSON.stringify(wrapper));
  } catch {
    // 存储不可用/写满：草稿属尽力而为的防护，失败不打扰用户
  }
}

/**
 * 读取计算器草稿；过期/损坏返回 null 并清理键。
 */
export function readGridCalculatorDraft(
  storage: StorageLike,
  now: Date = new Date()
): GridCalculatorDraft | null {
  let raw: string | null = null;
  try {
    raw = storage.getItem(GRID_CALCULATOR_DRAFT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    storage.removeItem(GRID_CALCULATOR_DRAFT_KEY);
    return null;
  }
  if (
    !isRecord(parsed) ||
    parsed.version !== 1 ||
    typeof parsed.savedAt !== 'string'
  ) {
    storage.removeItem(GRID_CALCULATOR_DRAFT_KEY);
    return null;
  }
  if (isExpired(parsed.savedAt, now.getTime())) {
    storage.removeItem(GRID_CALCULATOR_DRAFT_KEY);
    return null;
  }
  const draft = parseDraftPayload(parsed);
  if (!draft) {
    storage.removeItem(GRID_CALCULATOR_DRAFT_KEY);
    return null;
  }
  return draft;
}

/** 清理计算器草稿键 */
export function clearGridCalculatorDraft(storage: StorageLike): void {
  storage.removeItem(GRID_CALCULATOR_DRAFT_KEY);
}
