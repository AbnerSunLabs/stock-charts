import { GLOSSARY_TERMS, findGlossaryTerm } from '@/lib/glossary/catalog';
import {
  SECOND_DERIVATIVE_SCENARIOS,
  computePhasePlaneCoords,
  computeTrajectoryPoints,
  evaluateSecondDerivative,
  formatSignedPercent,
} from '@/lib/glossary/second-derivative-model';

describe('glossary catalog', () => {
  it('按 slug 查找已收录词条，未知 slug 返回 undefined', () => {
    expect(GLOSSARY_TERMS).toHaveLength(1);
    const term = findGlossaryTerm('second-derivative');
    expect(term?.title).toBe('周/月环比与环比二阶导');
    expect(findGlossaryTerm('non-existent')).toBeUndefined();
  });
});

describe('formatSignedPercent', () => {
  it('正数带加号、负数带排版减号、接近零归零', () => {
    expect(formatSignedPercent(5)).toBe('+5.0%');
    expect(formatSignedPercent(-3.5)).toBe('−3.5%');
    expect(formatSignedPercent(0)).toBe('0.0%');
    expect(formatSignedPercent(-0.01)).toBe('0.0%');
  });
});

describe('evaluateSecondDerivative', () => {
  it('场景 A（-8% -> -3%）归入跌幅收窄且二阶导为 +5%', () => {
    const result = evaluateSecondDerivative(-8, -3);
    expect(result.secondDerivative).toBe(5);
    expect(result.quadrant).toBe('down-dec');
    expect(result.score).toBeGreaterThanOrEqual(35);
    expect(result.score).toBeLessThanOrEqual(50);
  });

  it('场景 B（-3% -> -8%）归入加速下跌且二阶导为 -5%', () => {
    const result = evaluateSecondDerivative(-3, -8);
    expect(result.secondDerivative).toBe(-5);
    expect(result.quadrant).toBe('down-acc');
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(25);
  });

  it('加速上涨（+3% -> +6%）落在 80-100 高分区', () => {
    const result = evaluateSecondDerivative(3, 6);
    expect(result.secondDerivative).toBe(3);
    expect(result.quadrant).toBe('up-acc');
    expect(result.score).toBeGreaterThanOrEqual(80);
    expect(result.score).toBeLessThanOrEqual(100);
  });

  it('涨幅放缓（+6% -> +2%）落在 55-75 预警区', () => {
    const result = evaluateSecondDerivative(6, 2);
    expect(result.secondDerivative).toBe(-4);
    expect(result.quadrant).toBe('up-dec');
    expect(result.score).toBeGreaterThanOrEqual(55);
    expect(result.score).toBeLessThanOrEqual(75);
  });

  it('连续走平（0% -> 0%）返回中性 50 分', () => {
    const result = evaluateSecondDerivative(0, 0);
    expect(result.quadrant).toBe('flat');
    expect(result.score).toBe(50);
  });

  it('四个预设场景全部命中各自声明的象限', () => {
    for (const scenario of SECOND_DERIVATIVE_SCENARIOS) {
      const evaluated = evaluateSecondDerivative(
        scenario.prevMoM,
        scenario.currMoM
      );
      expect(evaluated.quadrant).toBe(scenario.id);
    }
  });
});

describe('computeTrajectoryPoints & computePhasePlaneCoords', () => {
  it('跌幅收窄时实际终点高于线性延续参考终点（y 更小）', () => {
    const pts = computeTrajectoryPoints(-8, -3);
    expect(pts.y2).toBeLessThan(pts.y2Linear);
  });

  it('跌幅加速时实际终点低于线性延续参考终点（y 更大）', () => {
    const pts = computeTrajectoryPoints(-3, -8);
    expect(pts.y2).toBeGreaterThan(pts.y2Linear);
  });

  it('极端输入下的相平面坐标仍收敛在安全绘图区内不遮挡四角标签', () => {
    const topRight = computePhasePlaneCoords(100, 100);
    const bottomLeft = computePhasePlaneCoords(-100, -100);
    expect(topRight).toEqual({ xPct: 82, yPct: 22 });
    expect(bottomLeft).toEqual({ xPct: 18, yPct: 78 });
  });
});
