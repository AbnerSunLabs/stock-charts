/**
 * 旭日图导出与输入快照纯工具（从页面组件抽离，保持视图层简洁）。
 */

export const SUNBURST_EXPORT_FILE_PREFIX = '资产配置-';
export const SUNBURST_EXPORT_FILE_EXT = '.png';

/** 生成 YYYYMMDD 日期后缀，用于导出文件名 */
export function formatDateYYYYMMDD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/**
 * 导出 PNG：先铺白底再绘制 canvas。
 * canvas 中心孔与外圈留白为透明，直接导出会显示为黑底；白底与页面卡片预览一致。
 * 不再叠加额外中心圆，避免遮挡一级类目标签。
 */
export function buildSunburstExportUrl(canvas: HTMLCanvasElement): string {
  const cropSize = Math.min(canvas.width, canvas.height);
  const sourceX = Math.max(0, Math.floor((canvas.width - cropSize) / 2));
  const sourceY = Math.max(0, Math.floor((canvas.height - cropSize) / 2));
  const output = document.createElement('canvas');
  output.width = cropSize;
  output.height = cropSize;

  const ctx = output.getContext('2d');
  if (!ctx) {
    throw new Error('无法创建图片导出上下文');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cropSize, cropSize);

  ctx.drawImage(
    canvas,
    sourceX,
    sourceY,
    cropSize,
    cropSize,
    0,
    0,
    cropSize,
    cropSize
  );

  return output.toDataURL('image/png');
}

/**
 * 生成快照键：下载只在图表与当前输入一致时可用，避免拿到旧图。
 * 键按路径排序，避免"清空再填回"因录入顺序不同被误判为已过期。
 */
export function buildSunburstInputSnapshot(
  total: number,
  leaves: Record<string, number>
): string {
  return JSON.stringify({
    total,
    leaves: Object.keys(leaves)
      .sort()
      .map(k => [k, leaves[k]]),
  });
}
