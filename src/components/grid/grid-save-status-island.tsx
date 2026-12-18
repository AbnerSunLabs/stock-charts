'use client';

import { CheckIcon } from '@/components/icons/line-icon';
import { DsTooltip } from '@/components/shared/help-tooltip';
import { MOTION, isReducedMotion } from '@/lib/motion';
import { useGSAP } from '@gsap/react';
import { gsap } from 'gsap';
import { useEffect, useRef, useState } from 'react';

export interface GridSaveStatusIslandProps {
  label: '保存策略' | '更新策略' | '已保存';
  disabled: boolean;
  loading: boolean;
  reason: string | null;
  onSave: () => void;
}

/**
 * 摘要条保存状态岛：可保存 / 更新 / 进行中 / 已保存，含成功勾选反馈。
 */
export function GridSaveStatusIsland({
  label,
  disabled,
  loading,
  reason,
  onSave,
}: GridSaveStatusIslandProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const checkRef = useRef<HTMLSpanElement>(null);
  const [flashSaved, setFlashSaved] = useState(false);
  const prevLoading = useRef(loading);

  useEffect(() => {
    const wasLoading = prevLoading.current;
    prevLoading.current = loading;
    if (wasLoading && !loading && label === '已保存') {
      setFlashSaved(true);
      const timer = window.setTimeout(() => setFlashSaved(false), 500);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [loading, label]);

  useGSAP(
    () => {
      if (!flashSaved || !checkRef.current) return;
      const reduce = isReducedMotion();
      /* 保存成功打勾：轻弹簧只在未开启减少动态效果时使用，严禁用于大卡片/弹窗 */
      gsap.fromTo(
        checkRef.current,
        { scale: reduce ? 1 : 0.6, autoAlpha: 0 },
        {
          scale: 1,
          autoAlpha: 1,
          duration: MOTION.duration.medium,
          ease: reduce ? MOTION.ease.out : MOTION.ease.spring,
        }
      );
    },
    { scope: rootRef, dependencies: [flashSaved] }
  );

  const isSaved = label === '已保存';
  const interactive = !disabled && !loading && !isSaved;
  const showCheck = isSaved || flashSaved;
  /* 进行中文案原位替换，交代「正在写入」而不仅靠扫光 */
  const displayLabel = loading
    ? label === '更新策略'
      ? '更新中…'
      : '保存中…'
    : label;

  const button = (
    <button
      type="button"
      className={[
        'grid-save-island',
        isSaved ? 'grid-save-island--saved' : '',
        loading ? 'grid-save-island--loading' : '',
        disabled && !isSaved ? 'grid-save-island--disabled' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      disabled={!interactive}
      aria-busy={loading}
      aria-label={displayLabel}
      onClick={() => {
        if (!interactive) return;
        onSave();
      }}
    >
      <span className="grid-save-island__pulse" aria-hidden />
      {showCheck ? (
        <span ref={checkRef} className="grid-save-island__check" aria-hidden>
          <CheckIcon />
        </span>
      ) : null}
      <span className="grid-save-island__label">{displayLabel}</span>
    </button>
  );

  return (
    <div ref={rootRef} className="grid-save-island-wrap">
      {reason && disabled ? (
        <DsTooltip title={reason}>
          <span className="inline-flex">{button}</span>
        </DsTooltip>
      ) : (
        button
      )}
      {reason ? (
        <span className="grid-summary-bar__reason">{reason}</span>
      ) : null}
    </div>
  );
}
