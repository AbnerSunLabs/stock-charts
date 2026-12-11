'use client';

import { trapTabKey } from '@/lib/focus-trap';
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
  const panelRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    // 依赖 visible：data-open="false" 时容器为 visibility: hidden，浏览器会静默忽略 focus()，
    // 必须等翻到 visible=true 后再把焦点移入关闭按钮并接管键盘。
    if (!open || !mounted || !visible) return undefined;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key === 'Tab' && panelRef.current) trapTabKey(panelRef.current, event);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, mounted, visible, onClose]);

  if (!mounted) return null;

  return (
    <aside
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
      <div className="essay-panel" ref={panelRef}>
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
