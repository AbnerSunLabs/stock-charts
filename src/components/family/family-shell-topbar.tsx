'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { SiteTitle } from '@/components/brand/site-title';

const FAMILY_SUBNAV_ITEMS: ReadonlyArray<{ href: string; label: string }> = [
  { href: '/view/family', label: '财务总览' },
  { href: '/view/family/ledger', label: '资产记账' },
  { href: '/view/family/policies', label: '保单管理' },
  { href: '/view/family/mortgage', label: '房贷计算' },
];

export interface FamilyShellTopbarProps {
  /** 当前路由路径，用于高亮对应子导航项 */
  currentPath: string;
  /** 右侧插槽（通常放置 UserMenu） */
  rightSlot?: ReactNode;
}

/**
 * 家庭财务单行居中顶栏：左侧品牌返回首页 + 领域标识，中部共享子导航，右侧用户菜单。
 * 与页面主体共享同一最大宽度与水平内边距，消除旧版双行错位和手机端双重留白。
 */
export function FamilyShellTopbar({
  currentPath,
  rightSlot,
}: FamilyShellTopbarProps) {
  return (
    <div className="family-shell-frame">
      <header className="family-shell-topbar">
        <div className="family-shell-topbar__left">
          <Link href="/" className="family-shell-brand" aria-label="家禾，返回首页">
            <SiteTitle />
          </Link>
          <span className="family-shell-sep" aria-hidden="true">
            /
          </span>
          <span className="family-shell-section-name">家庭财务</span>
        </div>

        <nav className="family-shell-subnav" aria-label="家庭财务页面切换">
          {FAMILY_SUBNAV_ITEMS.map(item => {
            const active = currentPath === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={
                  active
                    ? 'family-shell-subnav__link is-active'
                    : 'family-shell-subnav__link'
                }
                aria-current={active ? 'page' : undefined}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="family-shell-topbar__right">{rightSlot}</div>
      </header>
    </div>
  );
}
