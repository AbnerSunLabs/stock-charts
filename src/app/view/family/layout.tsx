'use client';

import { usePathname } from 'next/navigation';
import { AuthGate } from '@/components/auth/auth-gate';

/**
 * 家庭财务子路由共享门禁布局：
 * 统一在 layout 层收口 /view/family、/view/family/ledger、/view/family/policies 的 AuthGate，
 * 避免各子页重复包裹；AuthGate 会监听路径与会话变化，在每次子路由切换前重新核验访问权限。
 */
export default function FamilyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '/view/family';
  return <AuthGate redirectPath={pathname}>{children}</AuthGate>;
}
