'use client';

import { useRef, useState, type ReactNode } from 'react';
import { App, Tooltip } from 'antd';
import { Download, Link2, Loader2 } from 'lucide-react';
import { domToPng } from 'modern-screenshot';

export interface EconomyChartCardProps {
  /** 标题锚点 ID（用于顶部快捷入口与分享链接定位） */
  anchorId: string;
  /** 图表主标题 */
  title: string;
  /** 图表副标题说明 */
  subtitle: string;
  /** 数据截止日期文案 */
  asOfDate: string;
  /** 筛选控件区（可选） */
  controls?: ReactNode;
  /** 可收缩的看板说明内容 */
  notes: ReactNode;
  /** 图表主体内容 */
  children: ReactNode;
}

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,iVBORw0KGgo';

async function copyAnchorUrl(anchorId: string): Promise<void> {
  const url = `${window.location.origin}${window.location.pathname}#${anchorId}`;
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = url;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

async function exportCardPng(
  element: HTMLElement,
  title: string,
  asOfDate: string
): Promise<void> {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const dataUrl = await domToPng(element, {
    backgroundColor: isDark ? '#141923' : '#ffffff',
    scale: 2,
    filter: (node) =>
      !(node instanceof HTMLElement && node.dataset.exportIgnore === 'true'),
  });
  if (!dataUrl.startsWith(PNG_DATA_URL_PREFIX)) {
    throw new Error('生成图片失败，请重试');
  }
  const safeDate = asOfDate.replace(/[^0-9A-Za-z-]/g, '') || 'latest';
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `${title}-${safeDate}.png`;
  link.click();
}

/**
 * 经济观察统一图表卡片：
 * 左上展示标题、副标题与数据截至日期，右上提供复制链接与导出 PNG，底部提供可收缩「看板说明」。
 */
export function EconomyChartCard({
  anchorId,
  title,
  subtitle,
  asOfDate,
  controls,
  notes,
  children,
}: EconomyChartCardProps) {
  const { message } = App.useApp();
  const cardRef = useRef<HTMLElement>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const handleShare = async (): Promise<void> => {
    try {
      await copyAnchorUrl(anchorId);
      message.success('已复制图表链接');
    } catch {
      message.error('复制链接失败，请手动复制地址栏链接');
    }
  };

  const handleDownload = async (): Promise<void> => {
    if (downloading || !cardRef.current) return;
    setDownloading(true);
    try {
      await exportCardPng(cardRef.current, title, asOfDate);
      message.success('图片已开始下载');
    } catch {
      message.error('导出图片失败，请稍后重试');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section ref={cardRef} className="eco-surface" aria-label={title}>
      <div className="eco-card-top">
        <div className="eco-card-heading">
          <h2 id={anchorId} className="eco-card-title eco-jump">
            {title}
          </h2>
          <p className="eco-card-subtitle">{subtitle}</p>
          <p className="eco-card-asof">数据截至 {asOfDate}</p>
        </div>

        <div className="eco-card-actions" data-export-ignore="true">
          <Tooltip title="复制图表链接">
            <button
              type="button"
              className="eco-icon-btn"
              aria-label={`分享${title}链接`}
              onClick={() => void handleShare()}
            >
              <Link2 size={16} strokeWidth={2} />
            </button>
          </Tooltip>
          <Tooltip title="下载图表 PNG">
            <button
              type="button"
              className="eco-icon-btn eco-icon-btn--dark"
              aria-label={`下载${title}图片`}
              disabled={downloading}
              onClick={() => void handleDownload()}
            >
              {downloading ? (
                <Loader2 size={16} strokeWidth={2} className="animate-spin" />
              ) : (
                <Download size={16} strokeWidth={2} />
              )}
            </button>
          </Tooltip>
        </div>
      </div>

      {controls ? (
        <div className="eco-card-toolbar" data-export-ignore="true">
          {controls}
        </div>
      ) : null}

      {children}

      <div className="eco-notes-footer">
        <button
          type="button"
          className="eco-notes-toggle"
          aria-expanded={notesOpen}
          onClick={() => setNotesOpen((prev) => !prev)}
        >
          <span
            className={`eco-notes-caret${notesOpen ? ' is-open' : ''}`}
            aria-hidden="true"
          >
            ▶
          </span>
          <span>看板说明</span>
        </button>
        {notesOpen ? <div className="eco-notes-body">{notes}</div> : null}
      </div>
    </section>
  );
}
