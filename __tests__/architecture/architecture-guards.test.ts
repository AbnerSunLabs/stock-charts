/** @jest-environment node */

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { parseFundNavScript } from '@/lib/index-levels/fund-nav';
import { DEFAULT_GRID_PARAMS } from '@/types/grid';

describe('Architecture Guard 自动化契约', () => {
  it('全仓通过 check-architecture 守卫（零环、零跨层、零幽灵依赖、零散落 env、零 src/utils）', () => {
    const script = join(process.cwd(), 'scripts/check-architecture.mjs');
    const output = execFileSync(process.execPath, [script], {
      cwd: process.cwd(),
      encoding: 'utf8',
    });
    expect(output).toContain('0 项违规');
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

  it('parseFundNavScript 遇到损坏 JSON 安全返回空数组', () => {
    expect(parseFundNavScript('var Data_netWorthTrend = [{broken}];')).toEqual(
      []
    );
  });

  it('fetchCsindexPe 对同标的并发请求执行 singleflight 去重', async () => {
    let callCount = 0;
    global.fetch = jest.fn(async () => {
      callCount += 1;
      return Response.json({ data: [{ tradeDate: '20260105', peg: 18 }] });
    });

    const { fetchCsindexPe } = await import('@/lib/index-levels/csindex-pe');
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
