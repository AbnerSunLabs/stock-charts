'use client';

import { useRef, useState, type ReactNode } from 'react';
import { App, Tooltip } from 'antd';
import { domToPng } from 'modern-screenshot';

import {
  DownloadIcon,
  LinkIcon,
  LoaderIcon,
} from '@/components/icons/line-icon';

export interface RealEstateChartCardProps {
  /** 标题锚点 ID（用于顶部快捷入口与分享链接定位） */
  anchorId: string;
  /** 图表主标题 */
  title: string;
  /** 图表副标题说明 */
  subtitle: string;
  /** 数据截止日期文案（如 2026-11 或 2026-12-08） */
  asOfDate: string;
  /** 筛选控件区（可选，导出 PNG 时排除） */
  controls?: ReactNode;
  /** 图例区（可选，导出 PNG 时保留） */
  legend?: ReactNode;
  /** 可收缩的看板说明内容 */
  notes: ReactNode;
  /** 禁用下载（例如未登录蒙层态） */
  disableDownload?: boolean;
  /** 图表主体内容 */
  children: ReactNode;
}

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,iVBORw0KGgo';

async function copyShareUrl(anchorId: string): Promise<void> {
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

async function downloadCardPng(
  element: HTMLElement,
  title: string,
  asOfDate: string
): Promise<void> {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const dataUrl = await domToPng(element, {
    backgroundColor: isDark ? '#141923' : '#ffffff',
    scale: 2,
    filter: (node) => {
      if (node instanceof HTMLElement && node.dataset.exportIgnore === 'true') {
        return false;
      }
      return true;
    },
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
 * 西安楼市统一图表卡片：
 * 左上展示主标题、说明与数据截止日期，右上提供分享链接与 PNG 下载，底部提供可收缩「看板说明」。
 */
export function RealEstateChartCard({
  anchorId,
  title,
  subtitle,
  asOfDate,
  controls,
  legend,
  notes,
  disableDownload = false,
  children,
}: RealEstateChartCardProps) {
  const { message } = App.useApp();
  const cardRef = useRef<HTMLElement>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const handleShare = async () => {
    try {
      await copyShareUrl(anchorId);
      message.success('已复制图表链接');
    } catch {
      message.error('复制链接失败，请手动复制地址栏链接');
    }
  };

  const handleDownload = async () => {
    if (disableDownload || downloading || !cardRef.current) return;
    setDownloading(true);
    try {
      await downloadCardPng(cardRef.current, title, asOfDate);
      message.success('图片已开始下载');
    } catch {
      message.error('导出图片失败，请稍后重试');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section ref={cardRef} className="re-surface" aria-label={title}>
      <div className="re-card-top">
        <div className="re-card-heading">
          <h2 id={anchorId} className="re-card-title re-jump">
            {title}
          </h2>
          <p className="re-card-subtitle">{subtitle}</p>
          <p className="re-card-asof">数据截至 {asOfDate}</p>
        </div>

        <div className="re-card-actions" data-export-ignore="true">
          <Tooltip title="复制图表链接">
            <button
              type="button"
              className="re-icon-btn"
              aria-label={`分享${title}链接`}
              onClick={() => void handleShare()}
            >
              <LinkIcon style={{ fontSize: 16 }} />
            </button>
          </Tooltip>
          <Tooltip title={disableDownload ? '登录后可下载' : '下载图表 PNG'}>
            <button
              type="button"
              className="re-icon-btn re-icon-btn--dark"
              aria-label={`下载${title}图片`}
              disabled={disableDownload || downloading}
              onClick={() => void handleDownload()}
            >
              {downloading ? (
                <LoaderIcon style={{ fontSize: 16 }} spin />
              ) : (
                <DownloadIcon style={{ fontSize: 16 }} />
              )}
            </button>
          </Tooltip>
        </div>
      </div>

      {controls || legend ? (
        <div className="re-card-toolbar re-card-toolbar--split">
          {controls ? (
            <div className="re-card-controls" data-export-ignore="true">
              {controls}
            </div>
          ) : null}
          {legend ? <div className="re-card-legend">{legend}</div> : null}
        </div>
      ) : null}

      {children}

      <div className="re-notes-footer">
        <button
          type="button"
          className="re-notes-toggle"
          aria-expanded={notesOpen}
          onClick={() => setNotesOpen((prev) => !prev)}
        >
          <span
            className={`re-notes-caret${notesOpen ? ' is-open' : ''}`}
            aria-hidden="true"
          >
            ▶
          </span>
          <span>看板说明</span>
        </button>
        {notesOpen ? <div className="re-notes-body">{notes}</div> : null}
      </div>
    </section>
  );
}
