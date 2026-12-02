/** @jest-environment node */

import {
  getAppBaseUrl,
  getSupabasePublicConfig,
  requireSupabasePublicConfig,
} from '@/lib/config/env';
import { getAntdMotionTokens, MOTION } from '@/lib/motion-tokens';

describe('env config SSOT', () => {
  const saved = { ...process.env };

  afterEach(() => {
    process.env = { ...saved };
  });

  it('缺少 Supabase 环境变量时 getSupabasePublicConfig 返回 null，require 抛明确错误', () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    expect(getSupabasePublicConfig()).toBeNull();
    expect(() => requireSupabasePublicConfig()).toThrow(
      'NEXT_PUBLIC_SUPABASE_URL'
    );
  });

  it('同时配置 URL 与 anonKey 时返回完整配置', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';

    expect(getSupabasePublicConfig()).toEqual({
      url: 'https://example.supabase.co',
      anonKey: 'anon-key',
    });
  });

  it('getAppBaseUrl 按 NEXT_PUBLIC_APP_URL > VERCEL_URL > localhost 优先级解析', () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.VERCEL_URL;
    expect(getAppBaseUrl()).toBe('http://localhost:3000');

    process.env.VERCEL_URL = 'stock-charts.vercel.app';
    expect(getAppBaseUrl()).toBe('https://stock-charts.vercel.app');

    process.env.NEXT_PUBLIC_APP_URL = 'https://custom.example.com';
    expect(getAppBaseUrl()).toBe('https://custom.example.com');
  });
});

describe('motion-tokens SSOT', () => {
  it('正常模式输出与 CSS token 一致的时长，reducedMotion 模式归零', () => {
    expect(getAntdMotionTokens(false)).toEqual({
      motionDurationFast: `${MOTION.duration.micro}s`,
      motionDurationMid: `${MOTION.duration.small}s`,
      motionDurationSlow: `${MOTION.duration.medium}s`,
      motionEaseOut: MOTION.cubicBezier.out,
      motionEaseInOut: MOTION.cubicBezier.standard,
    });
    expect(getAntdMotionTokens(true)).toMatchObject({
      motionDurationFast: '0s',
      motionDurationMid: '0s',
      motionDurationSlow: '0s',
    });
  });
});
