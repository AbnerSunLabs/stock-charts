'use client';

import { usePathname } from 'next/navigation';
import { AuthGate } from '@/components/auth/auth-gate';

/**
 * 家庭财务子路由共享门禁布局：
 * 在 /view/family、/view/family/ledger、/view/family/policies 间切换时保持 AuthGate 常驻，
 * 避免重复触发 is_family_access_allowed RPC 与加载闪烁。
 */
export default function FamilyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '/view/family';
  return <AuthGate redirectPath={pathname}>{children}</AuthGate>;
}
