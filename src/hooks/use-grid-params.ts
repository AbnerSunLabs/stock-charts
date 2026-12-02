import type { GridParams } from '@/types/grid';
import { getPriceDecimals, validateGridParams } from '@/lib/grid/grid-validate-params';
import { useCallback, useMemo, useState } from 'react';

interface UseGridParamsReturn {
  params: GridParams;
  updateParam: (key: keyof GridParams, value: number | null) => void;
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
      if (value === null) return;
      setParams(prev => ({ ...prev, [key]: value }));
    },
    []
  );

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
    setAlignLastGridToStep,
    replaceParams,
    validateParams,
    errors,
    priceDecimals,
  };
}
