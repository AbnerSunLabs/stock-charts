import { fetchCmbUsdQuotes } from '@/lib/index-levels/cmb-fx';

/** 招行牌价由 CDN 按响应头缓存 1 小时；502 错误响应强制 no-store，不走构建期静态缓存。 */
export const dynamic = 'force-dynamic';

const CACHE_HEADERS = { 'Cache-Control': 'public, max-age=3600' };
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

/** 招行美元汇买、汇卖。只读公开牌价，不写入共享行情表。 */
export async function GET(): Promise<Response> {
  try {
    return Response.json(await fetchCmbUsdQuotes(), { headers: CACHE_HEADERS });
  } catch {
    return Response.json(
      { bid: [], ask: [] },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
