import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AUTH_ERROR_REASONS,
  readAuthErrorCode,
} from '@/components/home/auth-error-notice';

describe('readAuthErrorCode', () => {
  it('解析 OAuth 回调写入的失败码', () => {
    expect(readAuthErrorCode('?auth_error=exchange')).toBe('exchange');
    expect(readAuthErrorCode('?auth_error=missing_code')).toBe('missing_code');
    expect(readAuthErrorCode('?foo=1&auth_error=config')).toBe('config');
  });

  it('缺失或未知码返回 null（首页不展示提示）', () => {
    expect(readAuthErrorCode('')).toBeNull();
    expect(readAuthErrorCode('?other=1')).toBeNull();
    expect(readAuthErrorCode('?auth_error=unknown')).toBeNull();
    // 防回退：不得用对象 in 判定，避免原型链属性（如 toString）误判为合法码
    expect(readAuthErrorCode('?auth_error=toString')).toBeNull();
    expect(readAuthErrorCode('?auth_error=constructor')).toBeNull();
  });
});

describe('失败码文案', () => {
  it('每个码都有非空中文说明', () => {
    const codes = Object.keys(AUTH_ERROR_REASONS);
    expect(codes).toHaveLength(3);
    for (const code of codes) {
      expect(AUTH_ERROR_REASONS[code as keyof typeof AUTH_ERROR_REASONS].length)
        .toBeGreaterThan(4);
    }
  });

  it('回调写入的每个失败码都有对应首页文案（防两处漂移）', () => {
    const routeSource = readFileSync(
      join(process.cwd(), 'src/app/auth/callback/route.ts'),
      'utf8'
    );
    const emitted = Array.from(routeSource.matchAll(/auth_error=(\w+)/g)).map(
      match => match[1]
    );
    expect(emitted).toHaveLength(3);
    for (const code of emitted) {
      expect(Object.keys(AUTH_ERROR_REASONS)).toContain(code);
    }
  });
});

describe('首页 OAuth 失败提示接线契约', () => {
  const homeSource = readFileSync(
    join(process.cwd(), 'src/components/home/home-final-b.tsx'),
    'utf8'
  );
  const noticeSource = readFileSync(
    join(process.cwd(), 'src/components/home/auth-error-notice.tsx'),
    'utf8'
  );

  it('首页挂载一次性消费 auth_error 并渲染可重试提示', () => {
    expect(homeSource).toContain('useAuthErrorNotice');
    expect(homeSource).toContain('AuthFailureAlert');
    expect(noticeSource).toContain('登录未成功');
    // 展示后清掉 URL 参数，避免刷新重放
    expect(noticeSource).toContain('router.replace');
    // 只在 effect 里读 window.location，保持 SSR/静态渲染安全
    expect(noticeSource).toContain('window.location.search');
  });
});
