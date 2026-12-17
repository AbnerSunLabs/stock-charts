import type { ThemeConfig } from 'antd';

/**
 * 全站纯动效常量与减动检测（不依赖 GSAP 运行时）。
 *
 * 数值与 globals.css 的 --motion-* token 严格同源（见 docs/motion-system.md）。
 * 不需要 GSAP 的页面/组件应导入本模块，避免把 GSAP 打包进无关路由。
 */
export const MOTION = {
  duration: { micro: 0.12, small: 0.18, medium: 0.24, large: 0.32 },
  exit: { small: 0.14, medium: 0.18, large: 0.24 },
  ease: {
    out: 'power3.out',
    standard: 'power2.inOut',
    spring: 'back.out(1.25)',
    in: 'power2.in',
  },
  cubicBezier: {
    out: 'cubic-bezier(0.22, 1, 0.36, 1)',
    standard: 'cubic-bezier(0.25, 0.1, 0.25, 1)',
  },
  stagger: { item: 0.03, card: 0.04, maxTotal: 0.18 },
} as const;

/**
 * 生成 Ant Design ConfigProvider 动效 token（AntdProvider 与 GridAntdProvider 唯一共享来源）。
 * 减少动态效果时三个 duration 仍为 0s：Modal/Drawer 的动效是 zoom/slide，不能改成淡入，直接关掉。
 * 其余界面的淡入淡出走 CSS 时长 token，不走这里。
 */
export function getAntdMotionTokens(reducedMotion: boolean): ThemeConfig['token'] {
  return {
    motionDurationFast: reducedMotion ? '0s' : `${MOTION.duration.micro}s`,
    motionDurationMid: reducedMotion ? '0s' : `${MOTION.duration.small}s`,
    motionDurationSlow: reducedMotion ? '0s' : `${MOTION.duration.medium}s`,
    motionEaseOut: MOTION.cubicBezier.out,
    motionEaseInOut: MOTION.cubicBezier.standard,
  };
}

/**
 * 是否偏好减少动态效果。仅用于一次性判断（事件处理器、图表配置）；
 * 组件内响应式渲染请用 usePrefersReducedMotion。
 * @returns 系统开启「减少动态效果」时为 true；服务端渲染与无 matchMedia 的旧 jsdom 恒为 false
 */
export function isReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
