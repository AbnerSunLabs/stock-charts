import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getSupabasePublicConfig } from '@/lib/config/env';
import { normalizeOAuthRedirectPath } from '@/lib/supabase/auth';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

function redirectNoStore(target: string, origin: string): NextResponse {
  const res = NextResponse.redirect(new URL(target, origin));
  res.headers.set('Cache-Control', NO_STORE_HEADERS['Cache-Control']);
  return res;
}

/**
 * OAuth 回调：用 code 换 session，再跳回经站内白名单校验的 next 路径。
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const nextRaw = url.searchParams.get('next');
  const candidate = normalizeOAuthRedirectPath(nextRaw ?? undefined);
  const resolved = new URL(candidate, url.origin);
  const next = resolved.origin === url.origin ? candidate : '/view/family';

  if (!code) {
    return redirectNoStore('/?auth_error=missing_code', url.origin);
  }

  const supabaseConfig = getSupabasePublicConfig();
  if (!supabaseConfig) {
    return redirectNoStore('/?auth_error=config', url.origin);
  }

  const cookieStore = cookies();
  const response = redirectNoStore(next, url.origin);

  const supabase = createServerClient(
    supabaseConfig.url,
    supabaseConfig.anonKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return redirectNoStore('/?auth_error=exchange', url.origin);
  }

  return response;
}
