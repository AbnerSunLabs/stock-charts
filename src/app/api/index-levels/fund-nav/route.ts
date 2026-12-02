import { fetchFundNavSeries, fundNavScriptUrl } from '@/lib/index-levels/fund-nav';

const CACHE_HEADERS = { 'Cache-Control': 'public, max-age=3600' };
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

/** 场外基金单位净值。只服务页面上点名的代码。 */
export async function GET(request: Request): Promise<Response> {
  const code = new URL(request.url).searchParams.get('code') ?? '';
  if (!fundNavScriptUrl(code)) {
    return Response.json(
      { points: [] },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }
  try {
    const points = await fetchFundNavSeries(code);
    return Response.json({ points }, { headers: CACHE_HEADERS });
  } catch {
    return Response.json(
      { points: [] },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
