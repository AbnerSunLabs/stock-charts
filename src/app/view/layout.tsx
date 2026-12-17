import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '家庭财务',
  robots: 'noindex, nofollow',
};

/**
 * 家庭财务视图根布局：外层仅提供全高浅灰背景，水平边距与单行顶栏由家庭壳层统一居中管理，
 * 避免与页面内容容器叠加双重内边距。
 */
export default function ViewLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-[var(--bg-main)]" id="view-layout-root">
      <main className="flex-1 w-full min-w-0 overflow-x-clip">
        {children}
      </main>
    </div>
  );
}
