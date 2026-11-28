import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_LOGIN_MODAL_DESCRIPTION,
  DEFAULT_LOGIN_MODAL_TITLE,
} from '@/components/auth/login-modal';
import { checkFamilyAccess, normalizeOAuthRedirectPath } from '@/lib/supabase/auth';
import type { SupabaseClient } from '@supabase/supabase-js';

/** 构造可控的 Supabase 客户端替身：getSession 返回固定会话，rpc 返回注入结果 */
function makeFakeClient(rpcResult: { data: unknown; error: unknown } | Error): Pick<SupabaseClient, 'auth' | 'rpc'> {
  return {
    auth: {
      getSession: async () => ({
        data: { session: { access_token: 't', user: { id: 'u1' } } },
      }),
    } as never,
    rpc: async () => {
      if (rpcResult instanceof Error) throw rpcResult;
      return rpcResult;
    },
  } as never;
}

describe('normalizeOAuthRedirectPath', () => {
  it('未传 redirectTo 时保留当前站内路径、查询和 hash', () => {
    expect(
      normalizeOAuthRedirectPath(undefined, {
        pathname: '/view/family/policies',
        search: '?page=2',
        hash: '#active',
      })
    ).toBe('/view/family/policies?page=2#active');
  });

  it('拒绝站外或非法回跳地址', () => {
    expect(normalizeOAuthRedirectPath('https://evil.example')).toBe('/view/family');
    expect(normalizeOAuthRedirectPath('//evil.example')).toBe('/view/family');
    expect(normalizeOAuthRedirectPath('/\\evil.example')).toBe('/view/family');
  });
});

describe('LoginModal 默认文案', () => {
  it('未传 title/description 时保留家庭财务文案', () => {
    expect(DEFAULT_LOGIN_MODAL_TITLE).toBe('登录以使用家庭财务');
    expect(DEFAULT_LOGIN_MODAL_DESCRIPTION).toContain('家庭账号');
    expect(DEFAULT_LOGIN_MODAL_DESCRIPTION).toContain('已授权');
  });
});

describe('checkFamilyAccess 失败分流', () => {
  it('RPC 请求失败标记为 error：会话保留，调用方不得据此登出', async () => {
    const result = await checkFamilyAccess(
      makeFakeClient(new Error('network down')) as never
    );
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('error');
    expect(result.session).not.toBeNull();
  });

  it('RPC 明确拒绝标记为 denied', async () => {
    const result = await checkFamilyAccess(
      makeFakeClient({ data: false, error: null }) as never
    );
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('denied');
  });

  it('RPC 正常放行时 allowed 为 true', async () => {
    const result = await checkFamilyAccess(
      makeFakeClient({ data: true, error: null }) as never
    );
    expect(result.allowed).toBe(true);
    expect(result.reason).toBeUndefined();
  });
});

describe('AuthGate 登录弹窗触发契约', () => {
  const source = readFileSync(
    join(process.cwd(), 'src/components/auth/auth-gate.tsx'),
    'utf8'
  );

  it('未登录进入或刚登出都不自动弹登录窗，弹窗只由 Result 页按钮触发', () => {
    // 防回退：不再按门禁结果自动打开弹窗
    expect(source).not.toContain('setLoginOpen(outcome.kind');
    // 复核后统一收起弹窗，避免状态跨 refresh 残留
    expect(source).toContain('setLoginOpen(false)');
    // Result 提示页保留用户主动触发的登录入口
    expect(source).toContain('onLoginOpenChange(true)');
    expect(source).toContain('使用 GitHub 登录');
  });
});

describe('首页「打开家账」白名单拒绝呈现契约', () => {
  const source = readFileSync(
    join(process.cwd(), 'src/components/home/home-final-b.tsx'),
    'utf8'
  );

  it('拒绝时如实提示原因与指引，不静默登出、不弹通用登录窗', () => {
    // 防回退：denied 分支不得登出（保留会话，交由用户决定下一步）；
    // signOut 只允许出现在「换账号登录」的显式点击路径里（否则 GitHub 静默回调同一被拒账号）
    const deniedBranch = source.split("reason === 'denied'")[1]?.slice(0, 300) ?? '';
    expect(deniedBranch).not.toContain('signOut');
    expect(source).toContain('signOut().finally(() => setLoginOpen(true))');
    // denied 分支单独呈现，说明真实原因并给出联系管理员的指引
    expect(source).toContain("reason === 'denied'");
    expect(source).toContain('FamilyDeniedAlert');
    const alertSource = readFileSync(
      join(process.cwd(), 'src/components/home/family-denied-alert.tsx'),
      'utf8'
    );
    expect(alertSource).toContain('无家庭财务访问权限');
    expect(alertSource).toContain('白名单');
    expect(alertSource).toContain('换账号登录');
  });

  it('未登录仍走登录意图弹窗：点击「打开家账」是用户主动触发', () => {
    expect(source).toContain('setLoginOpen(true)');
  });
});
