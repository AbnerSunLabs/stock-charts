import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import '@/components/glossary/glossary.css';

export const metadata: Metadata = {
  title: '术语扫盲',
  description: '把容易引发情绪误判的投研术语拆成直觉与实盘用法',
};

/**
 * 术语扫盲布局：挂接专属样式，由上层 ResearchShell 承接侧栏与顶栏。
 */
export default function GlossaryLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
