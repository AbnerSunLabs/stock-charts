import type { Metadata } from 'next';

import './index-levels.css';

export const metadata: Metadata = {
  title: '点位跟踪',
  description: '对照官方收盘价与关键点位，跟踪指数估值与买卖节奏。',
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
