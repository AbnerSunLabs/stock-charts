import {
  SHARP_BAR_RADIUS,
  SHARP_CITY_PALETTE,
  SHARP_PALETTE,
  computeZeroGradientOffset,
  sharpActiveDot,
  sharpHollowDot,
} from '@/lib/charts/sharp-chart-theme';

describe('sharp-chart-theme', () => {
  it('computes accurate zero-line offset for diverging areas', () => {
    expect(computeZeroGradientOffset([4, 2, -2, -4])).toBeCloseTo(0.5, 6);
    expect(computeZeroGradientOffset([3, 1, -1])).toBeCloseTo(0.75, 6);
    expect(computeZeroGradientOffset([5, 2, 0])).toBe(1);
    expect(computeZeroGradientOffset([-1, -5, 0])).toBe(0);
    expect(computeZeroGradientOffset([])).toBe(0);
    expect(computeZeroGradientOffset([Number.NaN, 2, -2, Number.POSITIVE_INFINITY])).toBeCloseTo(
      0.5,
      6
    );
  });

  it('provides sharp bar geometry, distinct city palette, and active/hollow dot builders', () => {
    expect(SHARP_BAR_RADIUS).toEqual([1, 1, 0, 0]);
    expect(new Set(SHARP_CITY_PALETTE).size).toBe(SHARP_CITY_PALETTE.length);
    expect(sharpActiveDot(SHARP_PALETTE.cobalt)).toEqual({
      r: 3.5,
      fill: SHARP_PALETTE.cobalt,
      stroke: 'var(--bg-card)',
      strokeWidth: 1.5,
    });
    expect(sharpHollowDot(SHARP_PALETTE.slate)).toEqual({
      r: 2.4,
      fill: 'var(--bg-card)',
      stroke: SHARP_PALETTE.slate,
      strokeWidth: 1.5,
    });
  });
});
