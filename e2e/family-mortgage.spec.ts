import { expect, test, type Page } from '@playwright/test';

const FAKE_USER = {
  id: '00000000-0000-4000-8000-000000000001',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'e2e@example.com',
  app_metadata: { provider: 'github' },
  user_metadata: { user_name: 'e2e-tester' },
};

const FAKE_SESSION = {
  access_token: 'fake-access-token',
  refresh_token: 'fake-refresh-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: FAKE_USER,
};

/**
 * 注入仅用于 E2E 的模拟登录态与 Supabase 路由拦截（不触碰任何真实家庭数据）。
 */
async function setupMockedMortgageAuth(
  page: Page,
  options?: { failNextSave?: boolean }
) {
  let savedRow: Record<string, unknown> | null = null;
  let shouldFailSave = Boolean(options?.failNextSave);

  const supabaseHost = new URL(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co'
  ).hostname.split('.')[0];

  // @supabase/ssr 默认从 cookie `sb-<ref>-auth-token` 读取会话
  const cookieValue = `base64-${Buffer.from(JSON.stringify(FAKE_SESSION)).toString('base64')}`;
  await page.context().addCookies([
    {
      name: `sb-${supabaseHost}-auth-token`,
      value: cookieValue,
      domain: '127.0.0.1',
      path: '/',
    },
  ]);

  await page.route('**/auth/v1/user**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(FAKE_USER),
    })
  );

  await page.route('**/auth/v1/token**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(FAKE_SESSION),
    })
  );

  await page.route('**/rest/v1/rpc/is_family_access_allowed**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: 'true',
    })
  );

  await page.route('**/rest/v1/family_mortgage_plans**', async route => {
    const method = route.request().method();
    if (method === 'GET') {
      if (!savedRow) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: 'null',
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(savedRow),
      });
      return;
    }

    if (method === 'POST' || method === 'PATCH') {
      if (shouldFailSave) {
        shouldFailSave = false;
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'mock save error' }),
        });
        return;
      }
      const body = route.request().postDataJSON() as Record<string, unknown>;
      savedRow = {
        id: 'mock-plan-1',
        created_at: new Date().toISOString(),
        ...body,
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(savedRow),
      });
      return;
    }

    await route.continue();
  });
}

test.describe('家庭财务 · 房贷计算器 E2E', () => {
  test('完整流程：组合贷三模式试算、采用撤销、金额脱敏与云端保存容错', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await setupMockedMortgageAuth(page, { failNextSave: true });
    await page.goto('/view/family/mortgage');

    // 1. 顶栏导航与主标题
    const activeNav = page.locator('.family-shell-subnav a[aria-current="page"]');
    await expect(activeNav).toHaveText('房贷计算');
    await expect(page.getByRole('heading', { name: '房贷计算器' })).toBeVisible();
    await expect(page.getByTestId('kpi-current-monthly')).toBeVisible();

    // 确认无快捷筹码按钮（5万/10万/20万）
    await expect(page.getByRole('button', { name: '5万', exact: true })).toHaveCount(0);

    // 2. 切到「降低月供」验证按每月少还金额输入与转场
    await page.getByTestId('simulator-mode-segmented').getByText('降低月供').click();
    await expect(page.getByTestId('sim-reduce-delta')).toBeVisible();
    await expect(page.getByTestId('reduce-target-preview')).toContainText('基准');
    await expect(page.getByTestId('reverse-reduce-exact-principal')).toBeVisible();
    await page.getByTestId('transfer-reduce-to-compare').click();
    await expect(page.getByTestId('compare-reduce-monthly')).toBeVisible();

    // 3. 切到「早点还清」并采用方案，验证产生未保存标记
    await page.getByTestId('simulator-mode-segmented').getByText('早点还清').click();
    await expect(page.getByTestId('reverse-payoff-exact-principal')).toBeVisible();
    await page.getByTestId('adopt-reverse-payoff').click();
    await expect(page.getByTestId('mortgage-unsaved-badge')).toBeVisible();

    // 4. 首次保存模拟失败 → 保留「未保存」草稿；二次重试成功 → 清除「未保存」
    await page.getByTestId('mortgage-save-btn').click();
    await expect(page.getByTestId('mortgage-unsaved-badge')).toBeVisible();
    await page.getByTestId('mortgage-save-btn').click();
    await expect(page.getByTestId('mortgage-unsaved-badge')).toHaveCount(0);

    // 5. 点击眼睛隐藏金额 → 输入框与 KPI 同步掩码，且重置草稿保留隐藏偏好
    await page.getByRole('button', { name: '隐藏金额' }).click();
    await expect(page.getByTestId('kpi-current-monthly')).toContainText('****');
    await expect(page.getByTestId('mortgage-commercial-principal')).toHaveValue('****');

    await page.getByTestId('mortgage-reset-btn').click();
    await page.getByRole('button', { name: '重置草稿' }).click();
    await expect(page.getByTestId('mortgage-commercial-principal')).toHaveValue('****');

    // 恢复明文后清空必填金额 → 原位报错并禁用保存按钮
    await page.getByRole('button', { name: '显示金额' }).click();
    await page.getByTestId('mortgage-commercial-principal').fill('');
    await expect(page.getByText('请输入 0–5,000 万元之间的贷款金额')).toBeVisible();
    await expect(page.getByTestId('mortgage-save-btn')).toBeDisabled();

    // 恢复合法值后展开合并明细并检查桌面无横向溢出
    await page.getByTestId('mortgage-commercial-principal').fill('150');
    await expect(page.getByTestId('mortgage-save-btn')).toBeEnabled();
    await page.getByRole('button', { name: '回到本月' }).click();
    const expandBtn = page.locator('.ant-table-row-expand-icon').first();
    await expandBtn.click();
    await expect(expandBtn).toHaveAttribute('aria-expanded', 'true');

    const overflowDesktop = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflowDesktop).toBe(false);
  });

  test('移动端 390px 视口无横向溢出且核心交互正常', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupMockedMortgageAuth(page);
    await page.goto('/view/family/mortgage');

    await expect(page.getByRole('heading', { name: '房贷计算器' })).toBeVisible();
    await expect(page.getByTestId('kpi-current-monthly')).toBeVisible();

    const overflowMobile = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflowMobile).toBe(false);
  });
});
