import type { Metadata } from 'next';

import './index-levels.css';

export const metadata: Metadata = {
  title: '点位跟踪 | 投资图表',
  description: '用官方收盘对照跟踪指数的判断点位',
};

/**
 * 点位跟踪自有点位页样式：海拔仪表盘语言，暖白记录纸配绿墨与刻线。
 */
export default function IndexLevelsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="index-levels">{children}</div>;
}
