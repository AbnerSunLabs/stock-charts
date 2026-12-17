export type ResourcePhase = 'loading' | 'error' | 'empty' | 'ready';

export interface ResourceViewInput {
  /** 至少成功返回过一次。失败不算，避免把失败画成「还没有」。 */
  fetched: boolean;
  loading: boolean;
  error: string | null;
  /** 最近一次成功结果是否没有条目。尚未成功时忽略。 */
  isEmpty: boolean;
}

export interface ResourceView {
  phase: ResourcePhase;
  /** 已有成功结果（含空列表）之后的刷新失败。首次失败走 error。 */
  staleError: string | null;
}

/**
 * 一次读取的四种界面：加载、失败、空、有数据。
 * 未成功前不能进空态，否则网络失败和「还没有」会变成同一句话。
 * 成功过之后的失败只附在原结果上，不清成空列表。
 */
export function resolveResourceView(input: ResourceViewInput): ResourceView {
  if (!input.fetched) {
    if (input.error && !input.loading) {
      return { phase: 'error', staleError: null };
    }
    return { phase: 'loading', staleError: null };
  }
  return {
    phase: input.isEmpty ? 'empty' : 'ready',
    staleError: input.error,
  };
}
