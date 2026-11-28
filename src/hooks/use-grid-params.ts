import type { GridParams } from '@/types/grid';
import type { GridBudgetMode } from '@/types/grid-v2';
import { getPriceDecimals, validateGridParams } from '@/lib/grid-validate-params';
import { useCallback, useMemo, useState } from 'react';

interface UseGridParamsReturn {
  params: GridParams;
  /**
   * 更新单个数值参数。
   *
   * 清空行为（全字段统一契约）：InputNumber 清空时上游传 null，此处一律忽略并
   * 保留上一次的有效值——受控输入在失焦时如实回弹显示该值，不引入隐藏默认值兜底。
   */
  updateParam: (key: keyof GridParams, value: number | null) => void;
  updateBudgetMode: (mode: GridBudgetMode) => void;
  setAlignLastGridToStep: (enabled: boolean) => void;
  /** 整体替换参数（加载云端策略） */
  replaceParams: (next: GridParams) => void;
  validateParams: () => { isValid: boolean; errors: string[] };
  errors: string[];
  priceDecimals: number;
}

export function useGridParams(initialParams: GridParams): UseGridParamsReturn {
  const [params, setParams] = useState<GridParams>(initialParams);

  const validateParams = useCallback(() => validateGridParams(params), [params]);

  const errors = useMemo(() => validateParams().errors, [validateParams]);

  const priceDecimals = useMemo(
    () => getPriceDecimals(params.priceUnit),
    [params.priceUnit]
  );

  const updateParam = useCallback(
    (key: keyof GridParams, value: number | null) => {
      // 清空（null）：保留当前有效值，失焦回弹显示由受控组件完成（见接口注释）
      if (value === null) return;
      setParams(prev => ({ ...prev, [key]: value }));
    },
    []
  );

  const updateBudgetMode = useCallback((mode: GridBudgetMode) => {
    setParams(prev => ({ ...prev, budgetMode: mode }));
  }, []);

  const setAlignLastGridToStep = useCallback((enabled: boolean) => {
    setParams(prev => ({ ...prev, alignLastGridToStep: enabled }));
  }, []);

  const replaceParams = useCallback((next: GridParams) => {
    // UI 已取消自动反推：加载旧策略时强制 manual
    setParams({
      ...next,
      budgetMode: 'manual',
      alignLastGridToStep: next.alignLastGridToStep === true,
    });
  }, []);

  return {
    params,
    updateParam,
    updateBudgetMode,
    setAlignLastGridToStep,
    replaceParams,
    validateParams,
    errors,
    priceDecimals,
  };
}
