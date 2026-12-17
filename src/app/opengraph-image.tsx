import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

export const alt = '家禾';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** 分享图和页头共用同一份字形，不依赖服务器安装中文字体。 */
export default async function OpenGraphImage() {
  const font = await readFile(join(process.cwd(), 'public/jiahe.woff'));
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(145deg, #f8fafc 0%, #e2e8f0 100%)',
          fontFamily: 'Jiahe',
          fontSize: 156,
          fontWeight: 700,
          letterSpacing: '0.1em',
          color: '#1f2140',
        }}
      >
        {alt}
      </div>
    ),
    { ...size, fonts: [{ name: 'Jiahe', data: font, weight: 700 }] }
  );
}
