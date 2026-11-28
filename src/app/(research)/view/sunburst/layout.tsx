import type { Metadata } from 'next';
import { SUNBURST_TOOL_LABEL } from '@/components/research/research-catalog';

/** 页面标题：工具名与导航目录对齐，品牌后缀统一为站点品牌「长流」 */
const SUNBURST_PAGE_TITLE = `${SUNBURST_TOOL_LABEL} | 长流`;

export const metadata: Metadata = {
  title: SUNBURST_PAGE_TITLE,
  description: '投资仓位分布旭日图，按持仓占比与结构可视化展示。',
  openGraph: {
    title: SUNBURST_PAGE_TITLE,
    description: '投资仓位分布旭日图，按持仓占比与结构可视化展示。',
    type: 'website',
    locale: 'zh_CN',
  },
  twitter: {
    card: 'summary_large_image',
    title: SUNBURST_PAGE_TITLE,
    description: '投资仓位分布旭日图，按持仓占比与结构可视化展示。',
  },
};

export default function SunburstLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
