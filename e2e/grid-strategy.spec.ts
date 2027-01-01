import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

import { runGridCalculation } from '@/lib/grid/grid-run-calculation';
import { validateGridParams } from '@/lib/grid/grid-validate-params';
import { DEFAULT_GRID_PARAMS } from '@/types/grid';

/** 等待网格页静态 SSR 与客户端水合就绪后再交互，避免点击落在未绑定事件的静态按钮上 */
async function openGridPage(page: Page, path = '/view/grid') {
  await page.goto(path, { waitUntil: 'networkidle' });
}

for (const scenario of [
  { width: 1440, colorScheme: 'light' },
  { width: 390, colorScheme: 'dark' },
] as const) {
  test(`组合看板的 ETF 名称打开对应指数（${scenario.width}px / ${scenario.colorScheme}）`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: scenario.width, height: 900 });
    await page.emulateMedia({ colorScheme: scenario.colorScheme });
    await setupJournalEditFixtures(page, context);
    const options = { dynamicGridEnabled: false, dynamicGridMode: 'stable' } as const;
    const config = { params: DEFAULT_GRID_PARAMS, ...options };
    const resultSnapshot = runGridCalculation(
      config.params,
      options,
      validateGridParams(config.params)
    );
    await page.route('**/rest/v1/grid_strategies*', route =>
      route.fulfill({
        json: [
          { ...buildMockJournalStrategy('media'), name: '传媒ETF', symbol: '512980.SH' },
          buildMockJournalStrategy('consumption'),
          { ...buildMockJournalStrategy('invalid'), name: '代码多一位', symbol: '5129801' },
        ].map(row => ({ ...row, config, result_snapshot: resultSnapshot })),
      })
    );
    await page.route('**/rest/v1/etf_pool*', route =>
      route.fulfill({
        json: [
          { etf_code: '512980', tracking_index_code: '399971.SZ' },
          { etf_code: '513970', tracking_index_code: 'HSCGSI.HI' },
        ],
      })
    );

    const etfPoolResponse = page.waitForResponse('**/rest/v1/etf_pool*');
    await page.goto('/view/grid?tab=board');
    const response = await etfPoolResponse;
    expect(response.ok()).toBe(true);
    expect(new URL(response.url()).searchParams.get('etf_code')).toBe('in.(512980,513970)');
    const link = page.getByRole('link', { name: '传媒ETF', exact: true });
    await expect(link).toHaveAttribute('href', '/view/index-levels?index=399971.SZ');
    await expect(page.locator('.grid-portfolio-card__title-text').filter({ hasText: '恒生消费ETF' })).toBeVisible();
    await expect(page.getByRole('link', { name: '恒生消费ETF' })).toHaveCount(0);
    await expect(page.locator('.grid-portfolio-card__title-text').filter({ hasText: '代码多一位' })).toBeVisible();
    await expect(page.getByRole('link', { name: '代码多一位' })).toHaveCount(0);

    await link.click();
    await expect(page).toHaveURL(/\/view\/index-levels\?index=399971\.SZ$/);
    await expect(page.locator('.index-select').filter({ hasText: '中证传媒' })).toBeVisible();
  });
}

test.describe('网格策略', () => {
  test('默认参数可生成策略结果', async ({ page }) => {
    await openGridPage(page);

    await page.getByRole('button', { name: '生成策略', exact: true }).click();

    await expect(page.getByText('网格计算结果')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/共 \d+ 个网格档位/)).toBeVisible();
    await expect(page.getByRole('button', { name: '修改参数' })).toBeVisible();
    await expect(page.locator('#grid-primary-kpis')).toBeVisible();
  });

  test('滑动计算器页面时参数摘要条切换吸顶柔化态，滚回顶部恢复常态', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openGridPage(page);

    await page.getByRole('button', { name: '生成策略', exact: true }).click();
    const stickyWrap = page.locator('.grid-summary-sticky-wrap');
    const summaryBar = page.locator('.grid-summary-bar');
    await expect(stickyWrap).toBeVisible({ timeout: 15_000 });

    await page.evaluate(() => {
      const scroller = document.querySelector('.research-content');
      if (scroller) scroller.scrollTop = 0;
    });
    await expect(stickyWrap).toHaveAttribute('data-stuck', 'false');
    await expect(summaryBar).toHaveCSS('border-radius', '8px');
    await expect
      .poll(() =>
        stickyWrap.evaluate(
          el => window.getComputedStyle(el, '::before').opacity
        )
      )
      .toBe('0');

    await page.evaluate(() => {
      const scroller = document.querySelector('.research-content');
      if (scroller) scroller.scrollTop = 640;
    });
    await expect(stickyWrap).toHaveAttribute('data-stuck', 'true');
    await expect(summaryBar).toHaveCSS('border-radius', '16px');
    await expect
      .poll(() =>
        stickyWrap.evaluate(
          el => window.getComputedStyle(el, '::before').opacity
        )
      )
      .toBe('1');
    await expect
      .poll(() =>
        summaryBar.evaluate(
          el => window.getComputedStyle(el, '::after').opacity
        )
      )
      .toBe('1');

    await page.evaluate(() => {
      const scroller = document.querySelector('.research-content');
      if (scroller) scroller.scrollTop = 0;
    });
    await expect(stickyWrap).toHaveAttribute('data-stuck', 'false');
    await expect(summaryBar).toHaveCSS('border-radius', '8px');
    await expect
      .poll(() =>
        stickyWrap.evaluate(
          el => window.getComputedStyle(el, '::before').opacity
        )
      )
      .toBe('0');
  });

  test('结果态可打开参数抽屉并重新生成', async ({ page }) => {
    await openGridPage(page);
    await page.getByRole('button', { name: '生成策略', exact: true }).click();
    await expect(page.getByRole('button', { name: '修改参数' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('当前结果')).toBeVisible();
    await expect(page.getByText('未保存')).toBeVisible();
    await expect(page.getByRole('heading', { name: '策略优势推演' })).toBeVisible();

    await page.getByRole('button', { name: '修改参数' }).click();
    await page.locator('#basePrice').fill('1.25');
    await page.keyboard.press('Escape');
    await expect(page.locator('.grid-summary-bar__dirty-chip')).toBeVisible();
    await expect(page.locator('.grid-summary-bar__regen')).toBeVisible();

    await page.locator('.grid-summary-bar__regen').click();
    await expect(
      page.locator('.grid-params-drawer').getByRole('button', { name: '重新生成', exact: true })
    ).toBeVisible();
    await page.locator('.grid-params-drawer').getByRole('button', { name: '重新生成', exact: true }).click();
    await expect(page.getByText('网格计算结果')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: '修改参数' })).toBeVisible();
  });

  test('滚动到底部后打开修改参数抽屉：抽屉固定在视口内，表单立即可见', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openGridPage(page);
    await page.getByRole('button', { name: '生成策略', exact: true }).click();
    await expect(page.getByText('网格计算结果')).toBeVisible({ timeout: 15_000 });

    const scrollTop = await page.evaluate(() => {
      const scroller = document.querySelector('.research-content');
      if (!scroller) return 0;
      scroller.scrollTop = scroller.scrollHeight;
      return scroller.scrollTop;
    });
    expect(scrollTop).toBeGreaterThan(400);

    await page.getByRole('button', { name: '修改参数' }).click();
    const drawer = page.locator('.grid-params-drawer');
    const header = drawer.locator('.ant-drawer-header');
    const basePriceInput = drawer.locator('#basePrice');
    await expect(header).toBeVisible();
    await expect(basePriceInput).toBeVisible();

    const shellTransform = await page.evaluate(() => {
      const shell = document.querySelector('.grid-shell');
      return shell ? getComputedStyle(shell).transform : null;
    });
    expect(shellTransform).toBe('none');

    const headerBox = await header.boundingBox();
    const inputBox = await basePriceInput.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(inputBox).not.toBeNull();
    expect(headerBox!.y).toBeGreaterThanOrEqual(0);
    expect(headerBox!.y).toBeLessThan(80);
    expect(inputBox!.y).toBeGreaterThan(0);
    expect(inputBox!.y + inputBox!.height).toBeLessThanOrEqual(800);
  });

  test('生成后表格处于全宽结果区', async ({ page }) => {
    await openGridPage(page);
    await page.getByRole('button', { name: '生成策略', exact: true }).click();
    await expect(page.getByText('网格计算结果')).toBeVisible({ timeout: 15_000 });

    const table = page.locator('.grid-result-table');
    const container = page.locator('.site-container--grid');
    const tableBox = await table.boundingBox();
    const containerBox = await container.boundingBox();
    expect(tableBox).not.toBeNull();
    expect(containerBox).not.toBeNull();
    // 全宽结果：表格宽度应接近内容容器（允许 padding）
    expect(tableBox!.width).toBeGreaterThan(containerBox!.width * 0.55);
  });

  test('生成后可下载网格表格 PNG', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await openGridPage(page);
    await page.getByRole('button', { name: '生成策略', exact: true }).click();
    await expect(page.getByText('网格计算结果')).toBeVisible({ timeout: 15_000 });

    const marketValue = page.getByText('市值', { exact: true });
    const downloadBtn = page.getByRole('button', { name: '导出表格图片' });
    const table = page.locator('.grid-result-table');

    await expect(marketValue).toBeVisible();
    await expect(page.getByText('持仓', { exact: true })).toBeVisible();
    await expect(page.getByText('成本价', { exact: true })).toBeVisible();
    await expect(
      page.getByText('同价位小/中/大网已合并为聚合组；展开后可对各档记账')
    ).toHaveCount(0);
    await expect(downloadBtn).toBeVisible();

    const quoteBox = await marketValue.boundingBox();
    const btnBox = await downloadBtn.boundingBox();
    const tableBox = await table.boundingBox();
    expect(quoteBox).not.toBeNull();
    expect(btnBox).not.toBeNull();
    expect(tableBox).not.toBeNull();
    expect(quoteBox!.x).toBeLessThan(btnBox!.x);
    expect(quoteBox!.y).toBeLessThan(tableBox!.y);
    expect(btnBox!.y).toBeLessThan(tableBox!.y);

    const visibleExpandableGroupCount = await page
      .locator(
        '[aria-label="网格结果表，可横向滚动"]:not([aria-hidden="true"]) .ant-table-row-expand-icon-collapsed'
      )
      .count();
    expect(visibleExpandableGroupCount).toBeGreaterThan(0);
    const downloadPromise = page.waitForEvent('download');

    await downloadBtn.click();
    await expect(
      page.locator(
        '[aria-hidden="true"] .grid-result-expanded-table'
      )
    ).toHaveCount(visibleExpandableGroupCount);
    const download = await downloadPromise;
    const downloadPath = await download.path();
    expect(downloadPath).not.toBeNull();
    const png = await readFile(downloadPath!);
    expect(Array.from(png.subarray(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect(png.byteLength).toBeGreaterThan(1000);
    expect(png.readUInt32BE(16)).toBeGreaterThan(0);
    expect(png.readUInt32BE(16)).toBeLessThanOrEqual(8192);
    expect(png.readUInt32BE(20)).toBeGreaterThan(0);
    await expect(page.getByText('已导出表格图片')).toBeVisible({
      timeout: 15_000,
    });
    expect(pageErrors).toEqual([]);
  });

  test('导出表格图片后保持用户手动展开的聚合组', async ({ page }) => {
    await openGridPage(page);
    await page.getByRole('button', { name: '生成策略', exact: true }).click();
    await expect(page.getByText('网格计算结果')).toBeVisible({ timeout: 15_000 });

    const expandBtn = page.getByRole('button', { name: '展开行' }).first();
    await expect(expandBtn).toBeVisible();
    await expandBtn.click();
    await expect(page.getByRole('button', { name: '关闭行' }).first()).toBeVisible();

    await page.getByRole('button', { name: '导出表格图片' }).click();
    await expect(page.getByText('已导出表格图片')).toBeVisible({
      timeout: 15_000,
    });

    await expect(page.getByRole('button', { name: '关闭行' }).first()).toBeVisible();
    await expect(page.locator('.grid-result-expanded-table tbody tr')).not.toHaveCount(
      0
    );
  });

  test('全部收起时导出表格图片不改变页面展开状态', async ({ page }) => {
    await openGridPage(page);
    await page.getByRole('button', { name: '生成策略', exact: true }).click();
    await expect(page.getByText('网格计算结果')).toBeVisible({ timeout: 15_000 });

    await expect(page.getByRole('button', { name: '关闭行' })).toHaveCount(0);

    await page.getByRole('button', { name: '导出表格图片' }).click();
    await expect(page.getByText('已导出表格图片')).toBeVisible({
      timeout: 15_000,
    });

    await expect(page.getByRole('button', { name: '关闭行' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '展开行' }).first()).toBeVisible();
  });

  test('最低价不低于基准价时禁用生成并展示错误', async ({ page }) => {
    await openGridPage(page);

    await page.locator('#minPrice').fill('1.5');
    await page.locator('#basePrice').fill('1');

    const errorAlert = page.getByRole('alert').filter({ hasText: '参数校验未通过' });
    await expect(errorAlert).toContainText('最低价必须小于基准价');
    await expect(page.getByRole('button', { name: '生成策略', exact: true })).toBeDisabled();
  });

  test('未登录保存与我的策略弹出网格登录弹窗', async ({ page }) => {
    await openGridPage(page);
    await expect(page.getByRole('button', { name: '我的策略' })).toBeVisible();

    await page.getByRole('button', { name: '我的策略' }).click();
    const libraryLogin = page.getByRole('dialog', { name: '登录以查看我的策略' });
    await expect(libraryLogin).toBeVisible();
    await expect(page.getByText(/家庭账号|已授权/)).toHaveCount(0);
    await libraryLogin.getByRole('button', { name: 'Close' }).click();
    await expect(libraryLogin).toBeHidden();

    await page.getByRole('button', { name: '生成策略', exact: true }).click();
    await expect(page.getByRole('button', { name: '保存策略' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: '保存策略' })).toBeEnabled();
    await page.getByRole('button', { name: '保存策略' }).click();
    const saveLogin = page.getByRole('dialog', { name: '登录以保存网格策略' });
    await expect(saveLogin).toBeVisible();
    await expect(page.getByText(/家庭账号|已授权/)).toHaveCount(0);
  });

  test('未登录打开带策略参数的流水链接：停在流水页签且网址参数保留', async ({ page }) => {
    await openGridPage(page, '/view/grid?tab=journal&strategy=deep-1');

    await expect(page.getByText('登录后查看成交流水')).toBeVisible();
    // 未登录时无法确认策略是否存在：参数原样保留，登录回跳后还能接着用
    await expect(page).toHaveURL(/\/view\/grid\?tab=journal&strategy=deep-1$/);
  });

  test('流水页支持编辑任意历史记录，且非末笔删除按钮呈禁用状态', async ({
    page,
    context,
  }) => {
    const patchPayloads = await setupJournalEditFixtures(page, context);
    const pageErrors: string[] = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await openGridPage(page, '/view/grid?tab=journal');

    const rows = page.locator('tbody tr.ant-table-row');
    await expect(rows).toHaveCount(2, { timeout: 15_000 });

    const sellRow = rows.nth(0);
    const buyRow = rows.nth(1);
    await expect(sellRow.getByRole('button', { name: '编辑' })).toBeEnabled();
    await expect(sellRow.getByRole('button', { name: '删除' })).toBeEnabled();
    await expect(buyRow.getByRole('button', { name: '编辑' })).toBeEnabled();
    await expect(buyRow.getByRole('button', { name: '删除' })).toBeDisabled();

    await buyRow.getByRole('button', { name: '编辑' }).click();
    const dialog = page.getByRole('dialog', { name: '编辑买入' });
    await expect(dialog).toBeVisible();

    const saveBtn = dialog.getByRole('button', { name: /保\s*存/ });
    await dialog.locator('#qty').fill('2500');
    await saveBtn.click();
    await expect(dialog.getByText('不能少于 2,800')).toBeVisible();
    expect(patchPayloads).toHaveLength(0);

    await dialog.locator('#price').fill('0.835');
    await dialog.locator('#qty').fill('5000');
    await saveBtn.click();
    await expect(page.getByText('已更新该笔流水')).toBeVisible();
    await expect(dialog).toBeHidden();
    expect(patchPayloads).toEqual([
      { price: 0.835, qty: 5000, trade_date: '2026-10-01' },
    ]);
    await expect(buyRow).toContainText('0.835');
    await expect(buyRow).toContainText('5,000');
    await expect(buyRow).toContainText('4,175.00');
    await expect(sellRow).toContainText('+238.00');

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(buyRow.getByRole('button', { name: '删除' })).toBeDisabled();
    await sellRow.getByRole('button', { name: '编辑' }).click();
    const sellDialog = page.getByRole('dialog', { name: '编辑卖出' });
    await expect(sellDialog).toBeVisible();
    await sellDialog.getByRole('button', { name: /取\s*消/ }).click();
    await expect(sellDialog).toBeHidden();
    expect(pageErrors).toEqual([]);
  });

  test('已登录时登录信息位于投研顶栏右侧，退出登录同步清理页面登录态', async ({
    page,
    context,
  }) => {
    await setupJournalEditFixtures(page, context);
    await page.route('**/auth/v1/logout*', route =>
      route.fulfill({ status: 204, body: '' })
    );

    await page.goto('/view/grid?tab=journal');
    const topbarMenu = page.locator('.research-head').getByRole('button', {
      name: '用户菜单',
    });
    const gridInnerMenu = page.locator('.grid-shell').getByRole('button', {
      name: '用户菜单',
    });

    await expect(topbarMenu).toBeVisible({ timeout: 15_000 });
    await expect(topbarMenu).toContainText('AbnerSunLabs');
    await expect(gridInnerMenu).toHaveCount(0);
    await expect(page.locator('tbody tr.ant-table-row')).toHaveCount(2, {
      timeout: 15_000,
    });

    // 窄屏同样只保留在顶栏右侧，不再落入网格卡片标题行
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(topbarMenu).toBeVisible();
    await expect(gridInnerMenu).toHaveCount(0);

    await page.setViewportSize({ width: 1280, height: 800 });
    await topbarMenu.click();
    await page.getByRole('menuitem', { name: '退出登录' }).click();
    await expect(topbarMenu).toHaveCount(0);
    await expect(page.getByText('登录后查看成交流水')).toBeVisible();
  });
});

interface MockTradeRow {
  id: string;
  user_id: string;
  strategy_id: string;
  level_key: string;
  side: 'buy' | 'sell';
  price: number;
  qty: number;
  trade_date: string;
  created_at: string;
}

function buildMockJournalStrategy(strategyId: string) {
  return {
    id: strategyId,
    user_id: 'e2e-user-1',
    name: '恒生消费ETF',
    symbol: '513970',
    schema_version: 1,
    created_at: '2026-10-01T08:00:00.000Z',
    updated_at: '2026-10-01T08:00:00.000Z',
    config: {
      params: {
        basePrice: 1,
        minPrice: 0.7,
        maxPrice: 1.3,
        priceUnit: 0.001,
        smallStep: 5,
        mediumStep: 10,
        largeStep: 20,
        smallStepPercent: 5,
        mediumStepPercent: 10,
        largeStepPercent: 20,
        amountPerGrid: 5000,
        totalBudget: 50000,
        budgetMode: 'manual',
        buyCommissionRate: 0.0001,
        sellCommissionRate: 0.0001,
        minCommission: 5,
        stampDutyRate: 0,
        transferFeeRate: 0,
        slippage: 0,
        profitRetentionRatio: 0,
        alignLastGridToStep: false,
      },
      dynamicGridEnabled: false,
      dynamicGridMode: 'stable',
    },
    result_snapshot: {
      rows: [],
      aggregatedRows: [],
      legs: [
        {
          id: '小网-0-0',
          gridType: '小网',
          indexInLayer: 0,
          positionRatio: 1,
          buyPrice: 0.85,
          sellPrice: 0.92,
          buyShares: 5800,
          sellShares: 5800,
          buyAmount: 4930,
          sellAmount: 5336,
          retainedShares: 0,
          isBottomGrid: false,
        },
      ],
      stressTest: {
        totalBuyAmount: 5000,
        totalBuyShares: 5800,
        totalSellAmount: 5336,
        totalSellShares: 5800,
        remainingShares: 0,
        profit: 406,
        profitRate: 8.12,
      },
    },
  };
}

function buildMockJournalTrades(strategyId: string): MockTradeRow[] {
  return [
    {
      id: 'e2e-sell-1',
      user_id: 'e2e-user-1',
      strategy_id: strategyId,
      level_key: '小网-0-0',
      side: 'sell',
      price: 0.92,
      qty: 2800,
      trade_date: '2026-10-10',
      created_at: '2026-10-10T08:00:00.000Z',
    },
    {
      id: 'e2e-buy-1',
      user_id: 'e2e-user-1',
      strategy_id: strategyId,
      level_key: '小网-0-0',
      side: 'buy',
      price: 0.85,
      qty: 3000,
      trade_date: '2026-10-01',
      created_at: '2026-10-01T08:00:00.000Z',
    },
  ];
}

async function seedMockSupabaseSession(context: BrowserContext) {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co';
  const ref = new URL(supabaseUrl).hostname.split('.')[0];
  const user = {
    id: 'e2e-user-1',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'e2e@example.com',
    user_metadata: {
      user_name: 'AbnerSunLabs',
    },
  };
  const session = {
    access_token: 'e2e-access-token',
    refresh_token: 'e2e-refresh-token',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: 'bearer',
    user,
  };
  const encoded = `base64-${Buffer.from(JSON.stringify(session), 'utf8').toString('base64url')}`;
  await context.addCookies([
    { name: `sb-${ref}-auth-token`, value: encoded, domain: '127.0.0.1', path: '/' },
  ]);
  return user;
}

async function setupJournalEditFixtures(
  page: Page,
  context: BrowserContext
): Promise<unknown[]> {
  const user = await seedMockSupabaseSession(context);
  const strategyId = 'e2e-strategy-1';
  const strategyRow = buildMockJournalStrategy(strategyId);
  const tradeRows = buildMockJournalTrades(strategyId);
  const patchPayloads: unknown[] = [];

  await page.route('**/auth/v1/user*', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) })
  );
  await page.route('**/rest/v1/grid_strategies*', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([strategyRow]),
    })
  );
  await page.route('**/rest/v1/etf_daily*', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  );
  await page.route('**/rest/v1/grid_strategy_trades*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const idParam = url.searchParams.get('id');
    const targetId = idParam?.startsWith('eq.') ? idParam.slice(3) : null;
    if (req.method() === 'GET') {
      const body = targetId
        ? (tradeRows.find(row => row.id === targetId) ?? null)
        : tradeRows;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      return;
    }
    if (req.method() === 'PATCH') {
      const patch = req.postDataJSON() as { price: number; qty: number; trade_date: string };
      patchPayloads.push(patch);
      const target = tradeRows.find(row => row.id === targetId);
      if (target) Object.assign(target, patch);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(target ?? null),
      });
      return;
    }
    await route.continue();
  });
  return patchPayloads;
}
