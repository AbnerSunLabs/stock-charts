'use client';

import '@/lib/antd-dayjs';
import { App, ConfigProvider } from 'antd';

import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion';
import { getAntdMotionTokens } from '@/lib/motion-tokens';

interface GridAntdProviderProps {
  children: React.ReactNode;
}

/**
 * 网格页专用 Ant Design 配置（对齐 focus-colors 设计语言 · 方案 A）。
 * 动效 token 继承全站 --motion-* 体系，减少动态效果时置零（见 docs/motion-system.md）。
 */
export function GridAntdProvider({ children }: GridAntdProviderProps) {
  const reducedMotion = usePrefersReducedMotion();

  return (
    <ConfigProvider
      theme={{
        token: {
          ...getAntdMotionTokens(reducedMotion),
          borderRadius: 6,
          colorPrimary: '#6366f1',
          colorPrimaryHover: '#4f46e5',
          colorPrimaryActive: '#4338ca',
          colorText: '#30334b',
          colorTextSecondary: '#4b526c',
          colorBorder: '#e2e8f0',
          colorBgContainer: '#ffffff',
          zIndexPopupBase: 10000,
          colorBgSpotlight: '#ffffff',
          colorTextLightSolid: '#ffffff',
          fontFamily:
            "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif",
        },
        components: {
          Tooltip: {
            colorTextLightSolid: '#30334b',
          },
          Card: {
            borderRadiusLG: 12,
          },
          InputNumber: {
            controlHeight: 42,
            borderRadius: 8,
            fontSize: 15,
            fontWeightStrong: 600,
          },
          Button: {
            controlHeightLG: 40,
            borderRadius: 6,
            borderRadiusLG: 6,
            fontWeight: 500,
            primaryColor: '#ffffff',
          },
          Drawer: {
            paddingLG: 24,
          },
        },
      }}
    >
      <App>{children}</App>
    </ConfigProvider>
  );
}
