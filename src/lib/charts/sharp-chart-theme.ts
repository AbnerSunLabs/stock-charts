/**
 * 「锐利投研风 / Sharp Editorial Financial Terminal」统一图表视觉配置。
 *
 * 供「经济观察」与「楼市观察」全部 Recharts 图表复用：
 * - 折线默认使用线性直连（linear），保留真实拐点，杜绝贝塞尔平滑带来的柔和失真
 * - 去掉 Y 轴竖线与刻度须，仅保留细腻横向网格线与底部 X 轴基线及 4px 精密短刻度
 * - 统一 1px 虚线十字准星、精准 activeDot 锚点与微圆角（1px）柱体
 * - 使用高对比机构投研色板，同时保持浅色 / 深色主题与跨国别区分度
 */

export const SHARP_PALETTE = {
  /** 主色：深钴蓝（美国 10Y / 西安 / 居民杠杆中国 / 正向主柱） */
  cobalt: '#1d4ed8',
  /** 警示 / 重点红：深绯红（中国 10Y / 政府社融 / 地产开发投资 / 负向柱） */
  crimson: '#be123c',
  /** 建筑青绿：深松青（日本 10Y / M1-M2 剪刀差 / 居民社融） */
  teal: '#0f766e',
  /** 深紫罗兰（欧盟 / 社零消费 / 欧元区） */
  violet: '#6d28d9',
  /** 深琥珀（韩国 / 新兴市场） */
  amber: '#b45309',
  /** 深洋红（英国 / 美国 DSR） */
  magenta: '#be185d',
  /** 深天青（辅助对比色） */
  sky: '#0369a1',
  /** 炭灰（次级均值线 / 右轴占比线） */
  slate: '#475569',
  /** 钢蓝（网签 / 土拍成交面积柱体） */
  steelBlue: '#2563eb',
  /** 主题自适应主墨色（高对比右轴折线） */
  ink: 'var(--text-primary)',
  /** 主题自适应未选中柱体冷灰 */
  barMuted: 'var(--chart-bar-muted)',
} as const;

/** 结构拆解类图表专用配色（价格/主项效应蓝柱 + 结构/次项效应琥珀柱 + 总量墨黑折线）。 */
export const EDITORIAL_DECOMPOSITION_PALETTE = {
  price: '#4263eb',
  structure: '#e89f1c',
  totalLine: 'var(--editorial-ink, #1a1a1a)',
} as const;

/** 70 城多城市高亮色板（最多 8 城，前 6 默认城色相最大间距分离）。 */
export const SHARP_CITY_PALETTE: readonly string[] = [
  SHARP_PALETTE.cobalt,
  SHARP_PALETTE.crimson,
  SHARP_PALETTE.teal,
  SHARP_PALETTE.amber,
  SHARP_PALETTE.violet,
  SHARP_PALETTE.sky,
  SHARP_PALETTE.magenta,
  SHARP_PALETTE.slate,
];

/** 折线线宽层级（手术级克制）。 */
export const SHARP_STROKE = {
  /** 核心焦点折线（如中国、西安、单系列主线） */
  primary: 2,
  /** 常规对比折线 */
  secondary: 1.65,
  /** 基准线 / 均值参考线 / 面积边缘线 */
  reference: 1.35,
  /** 70 城背景群体细线 */
  background: 0.9,
} as const;

/** 柱状图顶部微倒角，彻底告别充气大圆角。 */
export const SHARP_BAR_RADIUS: [number, number, number, number] = [1, 1, 0, 0];

/** 网格线：仅保留极淡水平发丝参考线，去噪不抢戏（对齐刊物白纸风规范）。 */
export const SHARP_GRID_PROPS = {
  vertical: false,
  stroke: 'var(--editorial-hairline, #eceef2)',
  strokeOpacity: 1,
  strokeWidth: 1,
} as const;

/** X 轴：保留极轻 1px 底线与 4px 精密短刻度。 */
export const SHARP_X_AXIS_PROPS = {
  axisLine: { stroke: 'var(--editorial-border, #d9dde6)', strokeWidth: 1 },
  tickLine: { stroke: 'var(--editorial-border, #d9dde6)', strokeWidth: 1 },
  tickSize: 4,
  tickMargin: 6,
  tick: { fontSize: 11, fill: 'var(--editorial-ink-3, #858c99)' },
} as const;

/** Y 轴：去掉两侧竖框与刻度须，采用开放式刊物排版。 */
export const SHARP_Y_AXIS_PROPS = {
  axisLine: false,
  tickLine: false,
  tickMargin: 6,
  tick: { fontSize: 11, fill: 'var(--editorial-ink-3, #858c99)' },
} as const;

/** 0 轴 / 正负分界实线（干脆利落的 1px 深墨色实线）。 */
export const SHARP_ZERO_LINE_PROPS = {
  stroke: 'var(--editorial-zero, #333842)',
  strokeWidth: 1,
  strokeOpacity: 1,
} as const;

/** 基准参考虚线（如定基 100 线、周期起点 T=0 竖线）。 */
export const SHARP_BENCHMARK_LINE_PROPS = {
  stroke: 'var(--text-muted)',
  strokeWidth: 1,
  strokeDasharray: '3 3',
  strokeOpacity: 0.75,
} as const;

/** 悬浮 1px 精密纵向准星（适用于 LineChart / ComposedChart）。 */
export const SHARP_CROSSHAIR_CURSOR = {
  stroke: 'var(--text-primary)',
  strokeWidth: 1,
  strokeDasharray: '3 3',
  strokeOpacity: 0.45,
} as const;

/** 纯柱状图（BarChart）悬浮列微光底色，替代默认大灰块与虚线外框。 */
export const SHARP_BAR_CURSOR = {
  fill: 'var(--text-primary)',
  fillOpacity: 0.055,
} as const;

/** 散点图双向 1px 精密准星。 */
export const SHARP_SCATTER_CURSOR = {
  stroke: 'var(--text-primary)',
  strokeWidth: 1,
  strokeDasharray: '3 3',
  strokeOpacity: 0.4,
} as const;

/** 生成统一的悬浮高亮锚点样式（外圈用卡片底色切出利落边界）。 */
export function sharpActiveDot(color: string, radius = 3.5) {
  return {
    r: radius,
    fill: color,
    stroke: 'var(--bg-card)',
    strokeWidth: 1.5,
  };
}

/** 稀疏年度/季度右轴折线的精密空心锚点。 */
export function sharpHollowDot(color: string, radius = 2.4) {
  return {
    r: radius,
    fill: 'var(--bg-card)',
    stroke: color,
    strokeWidth: 1.5,
  };
}

/**
 * 计算正负双边面积图 0 轴在纵向渐变（top -> bottom）中的位置（0..1），
 * 使正负两侧面积均从极值边缘向 0 轴平滑衰减。
 */
export function computeZeroGradientOffset(values: readonly number[]): number {
  let max = 0;
  let min = 0;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (v > max) max = v;
    if (v < min) min = v;
  }
  if (max <= 0) return 0;
  if (min >= 0) return 1;
  return max / (max - min);
}
