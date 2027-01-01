import type { Metadata, Viewport } from 'next';
import { AntdProvider } from '@/components/app-shell/antd-provider';
import { getAppBaseUrl } from '@/lib/config/env';
import './globals.css';

const baseUrl = getAppBaseUrl();
const siteTitle = '家禾 · 家账与投资手记';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: { default: siteTitle, template: '%s | 家禾' },
  description: '家庭财务记账与投研分析工具',
  openGraph: {
    title: siteTitle,
    description: '家庭财务记账与投研分析工具',
    type: 'website',
    locale: 'zh_CN',
  },
  twitter: {
    card: 'summary_large_image',
    title: siteTitle,
    description: '家庭财务记账与投研分析工具',
  },
};

/**
 * 应用根布局：挂载全局字体与 Ant Design Provider。
 */
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>
        <AntdProvider>{children}</AntdProvider>
      </body>
    </html>
  );
}
