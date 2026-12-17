"use client";

import { QuestionCircleOutlined } from '@ant-design/icons';
import { Tooltip, type TooltipProps } from 'antd';
import type { ReactNode } from 'react';

import { TOOLTIP_Z_INDEX } from '@/lib/layer-z-index';

export { TOOLTIP_Z_INDEX };

type HelpTooltipSize = "sm" | "md";
type HelpTooltipVariant = "default" | "rich";

interface HelpTooltipProps {
  title: ReactNode;
  size?: HelpTooltipSize;
  variant?: HelpTooltipVariant;
  placement?: TooltipProps["placement"];
  maxWidth?: number | string;
  className?: string;
}

interface DsTooltipProps {
  title: ReactNode;
  children: ReactNode;
  placement?: TooltipProps["placement"];
  maxWidth?: number | string;
  variant?: HelpTooltipVariant;
  /** 长备注需要折行；问号说明保持默认单段排版 */
  wrapBody?: boolean;
  /** 受控显隐；不传则跟随 hover */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const SIZE_PX: Record<HelpTooltipSize, number> = {
  sm: 14,
  md: 16,
};

/**
 * 网格页白底深色字 Tooltip。
 * 主题 token `colorBgSpotlight` 与 `colorTextLightSolid` 均为白，裸用 antd Tooltip 会白字看不见。
 */
export function DsTooltip({
  title,
  children,
  placement = "top",
  maxWidth = "16rem",
  variant = "default",
  wrapBody = false,
  open,
  onOpenChange,
}: DsTooltipProps) {
  const rootClassName =
    variant === "rich"
      ? "ds-help-tooltip ds-help-tooltip--rich"
      : "ds-help-tooltip";

  return (
    <Tooltip
      title={title}
      placement={placement}
      trigger={["hover", "focus", "click"]}
      {...(open === undefined ? {} : { open })}
      onOpenChange={onOpenChange}
      color="#ffffff"
      getPopupContainer={() =>
        (document.querySelector(
          '.grid-shell, .index-levels, .family-finance-page'
        ) as HTMLElement) ?? document.body
      }
      classNames={{ root: rootClassName }}
      styles={{
        root: { zIndex: TOOLTIP_Z_INDEX },
        body: {
          maxWidth,
          backgroundColor: '#ffffff',
          color: 'var(--foreground, var(--text-primary, #0a0b0d))',
          ...(wrapBody
            ? { whiteSpace: 'pre-wrap' as const, wordBreak: 'break-word' as const }
            : {}),
        },
      }}
      zIndex={TOOLTIP_Z_INDEX}
    >
      {children}
    </Tooltip>
  );
}

export function HelpTooltip({
  title,
  size = "sm",
  variant = "default",
  placement = "top",
  maxWidth = "16rem",
  className = "",
}: HelpTooltipProps) {
  return (
    <DsTooltip
      title={title}
      placement={placement}
      maxWidth={maxWidth}
      variant={variant}
    >
      <span
        className="inline-flex shrink-0 cursor-help align-middle"
        tabIndex={0}
        aria-label="查看说明"
        onClick={(e) => {
          // 阻止嵌套在 <label htmlFor="..."> 内时误触发关联开关翻转或抢占输入框焦点；
          // 不调用 stopPropagation，保持 antd Tooltip 自身的点击开关生效。
          e.preventDefault();
        }}
      >
        {/* 状态变化：悬停/聚焦问号图标时颜色与透明度同步升高——color 与 opacity 一起过渡（micro token），避免颜色瞬跳闪变 */}
        <QuestionCircleOutlined
          className={`text-[var(--muted-foreground,var(--text-muted))] opacity-60 transition-[color,opacity] duration-[var(--motion-duration-micro)] ease-[var(--motion-ease-out)] hover:text-[var(--accent)] hover:opacity-100 ${className}`}
          style={{ fontSize: SIZE_PX[size] }}
        />
      </span>
    </DsTooltip>
  );
}
