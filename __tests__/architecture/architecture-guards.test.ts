/** @jest-environment node */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fetchWithBodyTimeout } from '@/lib/api/fetch-with-timeout';
import { parseFundNavScript } from '@/lib/index-levels/fund-nav';
import { GET as fundNavGet } from '@/app/api/index-levels/fund-nav/route';
import { DEFAULT_GRID_PARAMS } from '@/types/grid';

describe('Architecture Guard 自动化契约', () => {
  const script = path.join(process.cwd(), 'scripts/check-architecture.mjs');

  it('全仓通过 check-architecture 守卫（零环、零跨层、零幽灵依赖、零散落 env、零 src/utils）', () => {
    const output = execFileSync(process.execPath, [script], {
      cwd: process.cwd(),
      encoding: 'utf8',
    });
    expect(output).toContain('0 项违规');
  });

  it('反例验证：拦截 import 类型跨层、process["env"]、无插值模板动态导入与 JS 源文件违规', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-guard-neg-'));
    try {
      fs.writeFileSync(
        path.join(tmpDir, 'package.json'),
        JSON.stringify({ dependencies: {}, devDependencies: {} })
      );
      fs.mkdirSync(path.join(tmpDir, 'src/app'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'src/lib'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, 'src/app/page.ts'),
        'export type AppPageState = { ok: boolean };\n'
      );
      fs.writeFileSync(
        path.join(tmpDir, 'src/lib/bad.ts'),
        [
          "export type Leak = import('@/app/page').AppPageState;",
          "export const secret = process['env'].SECRET;",
          'export const dyn = () => import(`undeclared-template-pkg`);',
        ].join('\n')
      );
      fs.writeFileSync(
        path.join(tmpDir, 'src/lib/legacy.js'),
        "console.log('leftover');\nexport const x = require(`undeclared-cjs-pkg`);\n"
      );

      const res = spawnSync(process.execPath, [script, '--root', tmpDir], {
        encoding: 'utf8',
      });
      expect(res.status).toBe(1);
      const stderr = res.stderr ?? '';
      expect(stderr).toContain('[layer-boundary]');
      expect(stderr).toContain('src/lib/bad.ts -> src/app/page.ts');
      expect(stderr).toContain('[env-ssot]');
      expect(stderr).toContain('undeclared-template-pkg');
      expect(stderr).toContain('[no-console-log]');
      expect(stderr).toContain('undeclared-cjs-pkg');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('DEFAULT_GRID_PARAMS 默认总预算基线未被意外漂移', () => {
    expect(DEFAULT_GRID_PARAMS.totalBudget).toBe(500000);
    expect(DEFAULT_GRID_PARAMS.amountPerGrid).toBe(10000);
  });
});

describe('API 代理健壮性契约', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.resetModules();
  });

  it('parseFundNavScript 遇到损坏 JSON 抛错，且缺失/截断/HTML 响应返回 502 禁缓存并支持立即恢复', async () => {
    expect(() =>
      parseFundNavScript('var Data_netWorthTrend = [{broken}];')
    ).toThrow(/malformed JSON/);

    const observedInits: Array<RequestInit | undefined> = [];
    const responses = [
      new Response('var Data_netWorthTrend = [{broken}];', { status: 200 }),
      new Response('<html>503 gateway</html>', { status: 200 }),
      new Response('var Data_netWorthTrend = [{"x":1514822400000', { status: 200 }),
      new Response(
        'var Data_netWorthTrend = [{"x":1514822400000,"y":1.234}];',
        { status: 200 }
      ),
    ];
    let idx = 0;
    global.fetch = jest.fn(async (_url, init) => {
      observedInits.push(init);
      return responses[idx++]!;
    });

    // 1) 损坏 JSON -> 502 + no-store
    const r1 = await fundNavGet(
      new Request('http://localhost/api/index-levels/fund-nav?code=004752')
    );
    expect(r1.status).toBe(502);
    expect(r1.headers.get('Cache-Control')).toBe('no-store');

    // 2) HTML 错误页 -> 502 + no-store
    const r2 = await fundNavGet(
      new Request('http://localhost/api/index-levels/fund-nav?code=004752')
    );
    expect(r2.status).toBe(502);
    expect(r2.headers.get('Cache-Control')).toBe('no-store');

    // 3) 截断脚本 -> 502 + no-store
    const r3 = await fundNavGet(
      new Request('http://localhost/api/index-levels/fund-nav?code=004752')
    );
    expect(r3.status).toBe(502);
    expect(r3.headers.get('Cache-Control')).toBe('no-store');

    // 4) 上游恢复后立即返回 200 + 正常缓存头，且上游请求均采用 cache: 'no-store' 防污染
    const r4 = await fundNavGet(
      new Request('http://localhost/api/index-levels/fund-nav?code=004752')
    );
    expect(r4.status).toBe(200);
    expect(r4.headers.get('Cache-Control')).toBe('public, max-age=3600');
    expect(await r4.json()).toEqual({
      points: [{ tradeDate: '2018-01-02', close: 1.234 }],
    });
    expect(observedInits.every(init => init?.cache === 'no-store')).toBe(true);
  });

  it('fetchWithBodyTimeout 超时覆盖正文读取阶段，且支持组合调用方 AbortSignal', async () => {
    let observedSignal: AbortSignal | undefined;
    global.fetch = jest.fn(async (_url, init) => {
      observedSignal = init?.signal ?? undefined;
      return {
        ok: true,
        text: () =>
          new Promise<string>((resolve, reject) => {
            const t = setTimeout(() => resolve('too-late'), 500);
            init?.signal?.addEventListener('abort', () => {
              clearTimeout(t);
              reject(new Error('aborted'));
            });
          }),
      } as unknown as Response;
    });

    await expect(
      fetchWithBodyTimeout(
        'https://example.test/slow-body',
        {},
        res => res.text(),
        40
      )
    ).rejects.toThrow(/timed out|aborted/i);
    expect(observedSignal?.aborted).toBe(true);

    // 组合调用方主动取消
    const caller = new AbortController();
    const pending = fetchWithBodyTimeout(
      'https://example.test/cancel',
      { signal: caller.signal },
      res => res.text(),
      5_000
    );
    caller.abort(new Error('caller cancelled'));
    await expect(pending).rejects.toThrow(/caller cancelled|aborted/i);
  });

  it('fetchCsindexPe 并发 singleflight 去重，且失败后同标的可立即重试成功', async () => {
    let callCount = 0;
    let shouldFail = true;
    global.fetch = jest.fn(async () => {
      callCount += 1;
      if (shouldFail) {
        return new Response('upstream error', { status: 503 });
      }
      return Response.json({ data: [{ tradeDate: '20260105', peg: 18 }] });
    });

    const { fetchCsindexPe } = await import('@/lib/index-levels/csindex-pe');
    // 第一次失败，inflight 必须释放
    await expect(fetchCsindexPe('399971.SZ')).rejects.toThrow();

    // 重试恢复正常，并验证同标的并发只发一轮请求
    shouldFail = false;
    callCount = 0;
    const [first, second] = await Promise.all([
      fetchCsindexPe('399971.SZ'),
      fetchCsindexPe('399971.SZ'),
    ]);

    expect(first).toEqual([{ tradeDate: '2026-01-05', peTtm: 18 }]);
    expect(second).toEqual(first);
    const expectedYears = new Date().getFullYear() - 2005 + 1;
    expect(callCount).toBe(expectedYears);
  });
});
