/** 环比二阶导所属象限。 */
export type SecondDerivativeQuadrant =
  | 'up-acc'
  | 'up-dec'
  | 'down-dec'
  | 'down-acc'
  | 'flat';

/** 视觉语义色调（沿用 A 股红涨绿跌与靛紫边际改善）。 */
export type QuadrantTone = 'up' | 'warn' | 'turn' | 'down' | 'neutral';

/** 典型场景预设。 */
export interface SecondDerivativeScenario {
  id: Exclude<SecondDerivativeQuadrant, 'flat'>;
  name: string;
  tabLabel: string;
  tabNums: string;
  prevMoM: number;
  currMoM: number;
  scoreRange: string;
  shortRange: string;
  condition: string;
  description: string;
  tone: Exclude<QuadrantTone, 'neutral'>;
}

/** 实时计算评估结果。 */
export interface SecondDerivativeEvaluation {
  prevMoM: number;
  currMoM: number;
  secondDerivative: number;
  quadrant: SecondDerivativeQuadrant;
  score: number;
  tone: QuadrantTone;
  strokeColor: string;
  curveHint: string;
  verdictTitle: string;
  verdictBody: string;
}

/** 三期走势 SVG 纵向坐标（对应 viewBox 高度 156）。 */
export interface TrajectoryPoints {
  y0: number;
  y1: number;
  y2: number;
  y2Linear: number;
}

/** 二维相平面百分比坐标（收敛在安全绘图区，不遮挡四角标题）。 */
export interface PhasePlaneCoords {
  xPct: number;
  yPct: number;
}

/** 四大典型实战场景预设，同时驱动顶部切换栏、二维相平面点击与底部解读条。 */
export const SECOND_DERIVATIVE_SCENARIOS: readonly SecondDerivativeScenario[] = [
  {
    id: 'down-dec',
    name: '跌幅收窄',
    tabLabel: '跌幅收窄（拐点观察）',
    tabNums: '−8% → −3% · 二阶导 +5%',
    prevMoM: -8,
    currMoM: -3,
    scoreRange: '35 – 50 分',
    shortRange: '35–50 分',
    condition: '环比 < 0 · 二阶导 > 0',
    description: '表面仍难看、鬼故事最多，但边际已在变好，接近左侧观察区。',
    tone: 'turn',
  },
  {
    id: 'down-acc',
    name: '加速下跌',
    tabLabel: '加速下跌（主跌危险）',
    tabNums: '−3% → −8% · 二阶导 −5%',
    prevMoM: -3,
    currMoM: -8,
    scoreRange: '0 – 25 分',
    shortRange: '0–25 分',
    condition: '环比 < 0 · 二阶导 < 0',
    description: '主跌浪或景气自由落体，恐慌扩散，客观上最危险。',
    tone: 'down',
  },
  {
    id: 'up-acc',
    name: '加速上涨',
    tabLabel: '加速上涨（主升扩张）',
    tabNums: '+3% → +6% · 二阶导 +3%',
    prevMoM: 3,
    currMoM: 6,
    scoreRange: '80 – 100 分',
    shortRange: '80–100 分',
    condition: '环比 > 0 · 二阶导 > 0',
    description: '主升浪或景气加速扩张，方向向上且推动力持续增强。',
    tone: 'up',
  },
  {
    id: 'up-dec',
    name: '涨幅放缓',
    tabLabel: '涨幅放缓（顶部预警）',
    tabNums: '+6% → +2% · 二阶导 −4%',
    prevMoM: 6,
    currMoM: 2,
    scoreRange: '55 – 75 分',
    shortRange: '55–75 分',
    condition: '环比 > 0 · 二阶导 < 0',
    description: '还在涨，但买盘动能已在衰减，警惕顶部背离。',
    tone: 'warn',
  },
];

const TONE_STROKES: Record<QuadrantTone, string> = {
  up: '#c82333',
  warn: '#b45309',
  turn: '#4f46e5',
  down: '#04824d',
  neutral: '#474c68',
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * 格式化带正负号的百分比（负数使用排版减号 `−`）。
 */
export function formatSignedPercent(value: number): string {
  const normalized = Math.abs(value) < 0.05 ? 0 : value;
  const sign = normalized > 0 ? '+' : normalized < 0 ? '−' : '';
  return `${sign}${Math.abs(normalized).toFixed(1)}%`;
}

/**
 * 依据上期环比与本期环比，计算环比二阶导、象限归属与客观参考分。
 */
export function evaluateSecondDerivative(
  prevMoM: number,
  currMoM: number
): SecondDerivativeEvaluation {
  const second = roundTenth(currMoM - prevMoM);
  const absDelta = Math.abs(second).toFixed(1);

  if (currMoM === 0 && second === 0) {
    return buildEvaluation(
      prevMoM,
      currMoM,
      second,
      'flat',
      50,
      'neutral',
      '连续走平 · 暂无加速度',
      '横盘持平',
      '连续两期环比均为 0%，既没有趋势方向也没有边际变化，维持中性观察。'
    );
  }

  if (currMoM >= 0 && second >= 0) {
    return buildEvaluation(
      prevMoM,
      currMoM,
      second,
      'up-acc',
      Math.round(clamp(80 + currMoM * 1.3 + second * 1.1, 80, 98)),
      'up',
      '后段斜率更陡 · 踩油门加速',
      '加速上涨（高分区）',
      `本期环比为正，且比上期多涨 ${absDelta} 个百分点，上涨动能还在继续放大。`
    );
  }

  if (currMoM >= 0 && second < 0) {
    return buildEvaluation(
      prevMoM,
      currMoM,
      second,
      'up-dec',
      Math.round(clamp(72 + second * 1.5, 55, 75)),
      'warn',
      '后段斜率放缓 · 上冲踩刹车',
      '涨幅放缓（高位预警）',
      `表面仍在上涨，但增速比上期回落 ${absDelta} 个百分点，警惕动能衰减。`
    );
  }

  if (currMoM < 0 && second >= 0) {
    return buildEvaluation(
      prevMoM,
      currMoM,
      second,
      'down-dec',
      Math.round(clamp(36 + second * 1.4, 35, 50)),
      'turn',
      '后段斜率变缓 · 下跌踩刹车',
      '跌幅收窄（边际改善）',
      `表面数据仍在下跌，但跌幅比上期收敛了 ${absDelta} 个百分点，进入左侧观察区。`
    );
  }

  return buildEvaluation(
    prevMoM,
    currMoM,
    second,
    'down-acc',
    Math.round(clamp(24 + currMoM * 1.0 + second * 1.2, 4, 25)),
    'down',
    '后段向下俯冲 · 倒车踩油门',
    '加速下跌（危险低分）',
    `不仅在跌，跌幅还比上期扩大了 ${absDelta} 个百分点，切勿盲目接飞刀。`
  );
}

function buildEvaluation(
  prevMoM: number,
  currMoM: number,
  secondDerivative: number,
  quadrant: SecondDerivativeQuadrant,
  score: number,
  tone: QuadrantTone,
  curveHint: string,
  verdictTitle: string,
  verdictBody: string
): SecondDerivativeEvaluation {
  return {
    prevMoM,
    currMoM,
    secondDerivative,
    quadrant,
    score,
    tone,
    strokeColor: TONE_STROKES[tone],
    curveHint,
    verdictTitle,
    verdictBody,
  };
}

/**
 * 计算连续三期（T-2 -> T-1 -> T）归一化走势曲线的纵坐标，
 * 并附带「假设二阶导为 0」时的线性参考终点，便于直观观察曲率弯折。
 */
export function computeTrajectoryPoints(
  prevMoM: number,
  currMoM: number
): TrajectoryPoints {
  const p0 = 100;
  const p1 = p0 * (1 + prevMoM / 100);
  const p2 = p1 * (1 + currMoM / 100);
  const p2Linear = p1 * (1 + prevMoM / 100);

  const values = [p0, p1, p2, p2Linear];
  const minVal = Math.min(...values) - 2.5;
  const maxVal = Math.max(...values) + 2.5;
  const span = Math.max(maxVal - minVal, 10);

  const toY = (v: number): number =>
    roundTenth(120 - ((v - minVal) / span) * 90);

  return {
    y0: toY(p0),
    y1: toY(p1),
    y2: toY(p2),
    y2Linear: toY(p2Linear),
  };
}

/**
 * 将（环比二阶导, 本期环比）映射为二维相平面的百分比位置，
 * 收敛在安全绘图区 `[18..82]% × [22..78]%`，确保圆点不遮挡四角标签与轴标。
 */
export function computePhasePlaneCoords(
  currMoM: number,
  secondDerivative: number
): PhasePlaneCoords {
  return {
    xPct: roundTenth(clamp(50 + (secondDerivative / 16) * 32, 18, 82)),
    yPct: roundTenth(clamp(50 - (currMoM / 12) * 28, 22, 78)),
  };
}
