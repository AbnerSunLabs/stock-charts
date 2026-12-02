import { runGridCalculation } from '@/lib/grid/grid-run-calculation';
import { validateGridParams } from '@/lib/grid/grid-validate-params';
import { DEFAULT_GRID_PARAMS, type GridParams } from '@/types/grid';

describe('医疗 ETF 5000 档位反推回归', () => {
  it('动态稳健模式下生成预期 6 档且全部按一手取整、买入价递减', () => {
    const params: GridParams = {
      ...DEFAULT_GRID_PARAMS,
      basePrice: 0.35,
      minPrice: 0.291,
      amountPerGrid: 5000,
      smallGridStep: 5,
      mediumGridStep: 15,
      largeGridStep: 30,
    };
    const { gridData } = runGridCalculation(
      params,
      { dynamicGridEnabled: true, dynamicGridMode: 'stable' },
      validateGridParams(params)
    );

    expect(gridData).toHaveLength(6);
    expect(gridData[0]).toMatchObject({
      gridType: '小网',
      buyPrice: 0.35,
      buyShares: 14000,
    });
    expect(gridData[gridData.length - 1]?.buyPrice).toBeCloseTo(0.291, 3);
    for (let i = 1; i < gridData.length; i++) {
      expect(gridData[i - 1].buyPrice).toBeGreaterThanOrEqual(
        gridData[i].buyPrice
      );
      expect(gridData[i].buyShares % params.minTradeUnit).toBe(0);
    }
  });
});
