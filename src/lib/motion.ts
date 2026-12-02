import { useGSAP } from '@gsap/react';
import { gsap } from 'gsap';
import { Flip } from 'gsap/Flip';
import { MOTION } from '@/lib/motion-tokens';

/**
 * 全站 GSAP 动效运行时收口：统一注册插件与默认值。
 * 纯常量与减动检测由 src/lib/motion-tokens.ts 权威维护，此处透传导出以兼容现有 GSAP 调用方。
 */
gsap.registerPlugin(useGSAP, Flip);

gsap.defaults({
  duration: MOTION.duration.medium,
  ease: MOTION.ease.out,
  overwrite: 'auto',
});

export { MOTION, isReducedMotion } from '@/lib/motion-tokens';
