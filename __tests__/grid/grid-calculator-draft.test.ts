/**
 * @jest-environment jsdom
 */
import { runGridCalculation } from '@/lib/grid-run-calculation';
import {
  GRID_CALCULATOR_DRAFT_KEY,
  clearGridCalculatorDraft,
  readGridCalculatorDraft,
  writeGridCalculatorDraft,
} from '@/lib/grid/grid-calculator-draft';
import { validateGridParams } from '@/lib/grid-validate-params';
import { DEFAULT_GRID_PARAMS } from '@/types/grid';
import type { GridRunResult } from '@/lib/grid-run-calculation';

function buildConfig() {
  return {
    params: { ...DEFAULT_GRID_PARAMS, basePrice: 3.5 },
    dynamicGridEnabled: false,
    dynamicGridMode: 'stable' as const,
  };
}

function buildResultSnapshot(): GridRunResult {
  const validation = validateGridParams(DEFAULT_GRID_PARAMS);
  return runGridCalculation(
    DEFAULT_GRID_PARAMS,
    { dynamicGridEnabled: false, dynamicGridMode: 'stable' },
    validation
  );
}

describe('grid-calculator-draft', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('参数 + 未保存结果可 round-trip，读取不自动删除', () => {
    const config = buildConfig();
    const snapshot = buildResultSnapshot();
    writeGridCalculatorDraft(config, snapshot, window.sessionStorage);
    const read = readGridCalculatorDraft(window.sessionStorage);
    expect(read).toEqual({
      config: { ...config, note: '' },
      resultSnapshot: snapshot,
    });
    expect(
      window.sessionStorage.getItem(GRID_CALCULATOR_DRAFT_KEY)
    ).not.toBeNull();
  });

  it('无结果时仅存参数也可恢复（调参未生成场景）', () => {
    const config = buildConfig();
    writeGridCalculatorDraft(config, null, window.sessionStorage);
    const read = readGridCalculatorDraft(window.sessionStorage);
    expect(read).toEqual({ config, resultSnapshot: null });
  });

  it('失败快照（含计算错误）降级为仅存参数', () => {
    const failed: GridRunResult = {
      ...buildResultSnapshot(),
      calculationErrors: ['边界无效'],
    };
    writeGridCalculatorDraft(
      buildConfig(),
      failed,
      window.sessionStorage
    );
    const read = readGridCalculatorDraft(window.sessionStorage);
    expect(read).not.toBeNull();
    expect(read!.resultSnapshot).toBeNull();
    expect(read!.config.params.basePrice).toBe(3.5);
  });

  it('过期返回 null 并清理键', () => {
    writeGridCalculatorDraft(
      buildConfig(),
      null,
      window.sessionStorage,
      new Date('2026-01-01T00:00:00.000Z')
    );
    expect(
      readGridCalculatorDraft(
        window.sessionStorage,
        new Date('2026-01-01T01:00:00.000Z')
      )
    ).toBeNull();
    expect(window.sessionStorage.getItem(GRID_CALCULATOR_DRAFT_KEY)).toBeNull();
  });

  it('损坏 JSON 与损坏结构返回 null 并清理键', () => {
    window.sessionStorage.setItem(GRID_CALCULATOR_DRAFT_KEY, '{not-json');
    expect(readGridCalculatorDraft(window.sessionStorage)).toBeNull();
    expect(window.sessionStorage.getItem(GRID_CALCULATOR_DRAFT_KEY)).toBeNull();

    window.sessionStorage.setItem(
      GRID_CALCULATOR_DRAFT_KEY,
      JSON.stringify({
        version: 1,
        savedAt: new Date().toISOString(),
        config: { params: { basePrice: '不是数字' } },
        resultSnapshot: null,
      })
    );
    expect(readGridCalculatorDraft(window.sessionStorage)).toBeNull();
    expect(window.sessionStorage.getItem(GRID_CALCULATOR_DRAFT_KEY)).toBeNull();
  });

  it('clearGridCalculatorDraft 清键', () => {
    writeGridCalculatorDraft(buildConfig(), null, window.sessionStorage);
    clearGridCalculatorDraft(window.sessionStorage);
    expect(
      readGridCalculatorDraft(window.sessionStorage)
    ).toBeNull();
    expect(window.sessionStorage.getItem(GRID_CALCULATOR_DRAFT_KEY)).toBeNull();
  });
});
