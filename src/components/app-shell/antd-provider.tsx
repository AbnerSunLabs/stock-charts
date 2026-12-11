'use client';

import '@/lib/antd-dayjs';
import { App, ConfigProvider } from 'antd';
// 走 es 路径，避开 optimizePackageImports 把 locale 编成 Client Component 顶层 await
import zhCN from 'antd/es/locale/zh_CN';

import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion';
import { getAntdMotionTokens } from '@/lib/motion-tokens';

/**
 * 应用级 Ant Design Provider，统一明亮主题的设计 token 与全站动效节奏。
 * 动效时长/曲线与 globals.css 的 --motion-* token 同源（见 docs/motion-system.md）。
 */
export function AntdProvider({ children }: { children: React.ReactNode }) {
  const reducedMotion = usePrefersReducedMotion();
  const motionTokens = getAntdMotionTokens(reducedMotion);

  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        token: {
          colorPrimary: '#6366f1',
          colorPrimaryHover: '#4f46e5',
          colorPrimaryActive: '#4338ca',
          colorBgContainer: '#ffffff',
          colorBgElevated: '#ffffff',
          colorBorder: '#e2e8f0',
          colorText: '#30334b',
          colorTextSecondary: '#4b526c',
          colorTextTertiary: '#5c647d',
          borderRadius: 6,
          fontFamily:
            "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif",
          ...motionTokens,
        },
        components: {
          Card: {
            colorBgContainer: '#ffffff',
            colorBorderSecondary: '#e2e8f0',
            borderRadiusLG: 12,
          },
          Button: {
            colorBgContainer: '#ffffff',
            colorBorder: '#e2e8f0',
            borderRadius: 6,
            primaryColor: '#ffffff',
          },
          Input: {
            borderRadius: 8,
          },
          InputNumber: {
            borderRadius: 8,
          },
          Select: {
            borderRadius: 8,
          },
        },
      }}
    >
      <App>{children}</App>
    </ConfigProvider>
  );
}
