'use client';

import { useFocusTrap } from '@/hooks/use-focus-trap';
import { useEffect, useRef, useState } from 'react';

import { quoteSource } from '@/lib/index-levels/catalog';
import { essayHref, type IndexEssay } from '@/lib/index-levels/index-essays';

/** 与 --motion-duration-exit-large 同值的卸载延时：面板滑出动画放完再摘 DOM。 */
const RAIL_EXIT_MS = 240;

/** 点开后从右侧盖上来，不占指数图的位置。退场完整保留后再卸载。 */
export function EssayRail({
  essays,
  open,
  onClose,
}: {
  essays: IndexEssay[];
  open: boolean;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const railRef = useRef<HTMLElement>(null);
  // 状态变化：打开时先以 data-open="false" 挂载并绘出首帧，再经双帧翻为 true 触发滑入/淡入过渡；
  // 关闭时保持挂载至退场结束再卸载（禁止早卸载斩断退场）。
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => setVisible(true));
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }
    setVisible(false);
    const timer = window.setTimeout(() => setMounted(false), RAIL_EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  // 打开后立刻圈住 Tab（入场还不可见时也拦住，避免漏到背景）。
  // 侧栏把内容区标成 inert 时本层让出键盘，与 research-shell 的 foreignDialogOpen 不抢。
  useFocusTrap({
    active: open && mounted,
    focusReady: visible,
    containerRef: railRef,
    initialFocusRef: closeRef,
    onEscape: onClose,
  });

  if (!mounted) return null;

  return (
    <aside
      ref={railRef}
      className="essay-rail"
      data-open={visible ? 'true' : 'false'}
      role="dialog"
      aria-modal="true"
      aria-label="E大怎么说"
    >
      <button
        type="button"
        className="essay-backdrop"
        tabIndex={-1}
        aria-label="关闭发言"
        onClick={onClose}
      />
      <div className="essay-panel">
        <div className="essay-head">
          <div>
            <h2>E大怎么说</h2>
            <p>聚焦估值、仓位与买卖节奏，共 {essays.length} 篇（单句观点已归入点位下方）。</p>
          </div>
          <button type="button" className="essay-close" ref={closeRef} onClick={onClose}>关闭</button>
        </div>
        <section className="level-sheet" aria-label="发言列表">
          {essays.map(essay => {
            const href = essayHref(essay.postId);
            return (
              <article className="utter" key={essay.id}>
                <time dateTime={essay.date}>{essay.date.replaceAll('-', '/')}</time>
                <div className="words">
                  {essay.note ? <p className="essay-note">{essay.note}</p> : null}
                  {essay.paragraphs.map((text, index) => (
                    <p key={`${essay.id}-${index}`}>{text}</p>
                  ))}
                  <a href={href} data-source={quoteSource(href)} target="_blank" rel="noreferrer">查看原文</a>
                </div>
              </article>
            );
          })}
        </section>
      </div>
    </aside>
  );
}
