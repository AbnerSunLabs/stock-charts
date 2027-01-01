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
  let saveAttempts = 0;

  const supabaseHost = new URL(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co'
  ).hostname.split('.')[0];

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

  await page.route('**/rest/v1/family_ledger_items**', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '[]',
    });
  });

  await page.route('**/rest/v1/family_mortgage_plans**', async route => {
    const method = route.request().method();
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: savedRow ? JSON.stringify(savedRow) : 'null',
      });
      return;
    }

    if (method === 'POST' || method === 'PATCH') {
      saveAttempts += 1;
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
      const nowIso = new Date().toISOString();
      savedRow = {
        id: 'mock-plan-1',
        created_at: savedRow?.created_at ?? nowIso,
        updated_at: nowIso,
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

  return {
    getSaveAttempts: () => saveAttempts,
  };
}

test.describe('家庭财务 · 房贷计算器 E2E', () => {
  test('完整流程：纯只读三模式试算、精确转场、删除撤销、金额脱敏防漏、保存失败留草稿与站内离开拦截', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    const mock = await setupMockedMortgageAuth(page, { failNextSave: true });
    await page.goto('/view/family/mortgage');

    // 1. 顶栏导航、主标题与纯测算定位（无快捷筹码，无「采用」写入按钮）
    const activeNav = page.locator('.family-shell-subnav a[aria-current="page"]');
    await expect(activeNav).toHaveText('房贷计算');
    await expect(page.getByRole('heading', { name: '房贷计算' })).toBeVisible();
    await expect(page.getByTestId('kpi-current-monthly')).toBeVisible();
    await expect(page.getByTestId('kpi-monthly-split')).toBeVisible();
    await expect(page.getByTestId('kpi-monthly-split')).toContainText('本金');
    await expect(page.getByTestId('kpi-monthly-split')).toContainText('利息');
    await expect(page.getByText('剩余贷款', { exact: true })).toBeVisible();
    await expect(page.getByText('当前剩余本金')).toHaveCount(0);
    await expect(page.locator('.mortgage-waffle-cell')).toHaveCount(100);
    await page.getByTestId('waffle-mode-segmented').getByText('仅看本金').click();
    await expect(page.locator('.mortgage-waffle-cell')).toHaveCount(100);
    await page.getByTestId('waffle-mode-segmented').getByText('本息全景').click();
    await expect(page.getByRole('button', { name: '5万', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /采用/ })).toHaveCount(0);

    await expect(page.getByText('提前还款测算')).toBeVisible();
    await expect(page.getByText('仅作测算参考，不会改动左侧提前还款记录')).toHaveCount(0);
    await expect(page.getByTestId('schedule-sim-badge')).toHaveCount(0);
    await expect(page.getByTestId('sim-clear-btn')).toBeDisabled();

    // 1.5 点击「开始测算」生成测算数据并同步到「逐期还款明细」，验证刊物年度柱线图切换与清空测算还原
    await page.getByTestId('sim-confirm-btn').click();
    await expect(page.getByTestId('compare-reduce-monthly')).toBeVisible();
    await expect(page.getByRole('button', { name: '年度还款额' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '年末剩余本金' }).click();
    await expect(page.getByRole('button', { name: '年末剩余本金' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '年度还款额' }).click();
    await expect(page.getByTestId('schedule-sim-badge')).toBeVisible();
    await expect(page.getByTestId('schedule-sim-bar')).toContainText('减少月供');
    await page.getByTestId('schedule-sim-strategy-segmented').getByText('缩短期限').click();
    await expect(page.getByTestId('schedule-sim-bar')).toContainText('缩短期限');
    await page.getByTestId('sim-clear-btn').click();
    await expect(page.getByTestId('compare-reduce-monthly')).toHaveCount(0);
    await expect(page.getByTestId('schedule-sim-badge')).toHaveCount(0);

    // 2. 「降低月供」按每月少还金额反推 → 点击「开始测算」生成结果并同步明细 → 转到比较方案核对精确金额无截断
    await page.getByTestId('simulator-mode-segmented').getByText('降低月供').click();
    await expect(page.getByTestId('sim-reduce-delta')).toBeVisible();
    await expect(page.getByTestId('reduce-target-preview')).toContainText('基准');
    await expect(page.getByRole('button', { name: /采用/ })).toHaveCount(0);
    await expect(page.getByText('银行万元起还建议')).toHaveCount(0);
    await page.getByTestId('sim-confirm-btn').click();
    await expect(page.getByTestId('schedule-sim-badge')).toBeVisible();
    const exactReduceText = (
      await page.getByTestId('reverse-reduce-exact-principal').innerText()
    ).trim();
    const expectedExactYuan = Number(exactReduceText.replace(/[^0-9.]/g, ''));
    expect(expectedExactYuan).toBeGreaterThan(10_000);

    await page.getByTestId('transfer-reduce-to-compare').click();
    await expect(page.getByTestId('compare-reduce-monthly')).toBeVisible();
    const transferredWan = Number(
      await page.getByTestId('sim-compare-amount').inputValue()
    );
    expect(Math.abs(transferredWan * 10000 - expectedExactYuan)).toBeLessThan(0.02);

    // 3. 隐藏金额 → 自定义拆分滑块卸载不泄露 aria-valuenow，且速查表掩码
    await page.getByRole('button', { name: '隐藏金额' }).click();
    await expect(page.getByTestId('kpi-current-monthly')).toContainText('****');
    await expect(page.getByTestId('kpi-monthly-split')).toContainText('****');
    await expect(page.getByTestId('mortgage-commercial-principal')).toHaveValue('****');
    await expect(page.getByTestId('custom-split-masked')).toBeVisible();
    await expect(page.locator('.ant-slider-handle')).toHaveCount(0);

    await page.getByTestId('simulator-mode-segmented').getByText('降低月供').click();
    await page.getByTestId('sim-confirm-btn').click();
    await expect(page.getByTestId('quick-tier-masked')).toBeVisible();
    await page.getByRole('button', { name: '显示金额' }).click();

    // 4. 「早点还清」点击「开始测算」展示精确测算结果与转到比较方案按钮，不修改左侧记录
    await page.getByTestId('simulator-mode-segmented').getByText('早点还清').click();
    await page.getByTestId('sim-confirm-btn').click();
    await expect(page.getByTestId('reverse-payoff-exact-principal')).toBeVisible();
    await expect(page.getByRole('button', { name: /采用/ })).toHaveCount(0);
    await expect(page.getByText('银行万元起还建议')).toHaveCount(0);
    await expect(page.getByTestId('transfer-payoff-to-compare')).toBeVisible();

    // 5. 左侧删除一条提前还款记录 → 5 秒撤销恢复原记录
    const prepayRows = page.getByTestId('prepay-row-history');
    const beforeCount = await prepayRows.count();
    expect(beforeCount).toBeGreaterThan(0);
    await prepayRows.first().getByRole('button', { name: '删除' }).click();
    await expect(prepayRows).toHaveCount(beforeCount - 1);
    await expect(page.getByTestId('mortgage-unsaved-badge')).toBeVisible();
    await page.locator('.ant-notification-notice').getByRole('button', { name: '撤销' }).click();
    await expect(prepayRows).toHaveCount(beforeCount);

    // 6. 修改参数后首次保存模拟 500 失败 → 出现错误提示且保留「未保存」；二次重试成功 → 清除「未保存」
    await page.getByTestId('mortgage-save-btn').click();
    await expect(page.getByText('保存失败，当前修改已保留，请重试')).toBeVisible();
    expect(mock.getSaveAttempts()).toBe(1);
    await expect(page.getByTestId('mortgage-unsaved-badge')).toBeVisible();

    await page.getByTestId('mortgage-save-btn').click();
    await expect(page.getByText('房贷方案已保存')).toBeVisible();
    expect(mock.getSaveAttempts()).toBe(2);
    await expect(page.getByTestId('mortgage-unsaved-badge')).toHaveCount(0);

    // 6. 本金填 0 仍可保存；清空必填本金 → 拦截保存；回填 180 → 右侧试算器未卸载，仍停留在「早点还清」页签
    await page.getByTestId('mortgage-commercial-principal').fill('0');
    await expect(page.getByText('请输入 0–5,000 万元之间的贷款金额')).toHaveCount(0);
    await expect(page.getByTestId('mortgage-save-btn')).toBeEnabled();
    await expect(page.getByText('商业贷款余额')).toBeVisible();
    await page.getByTestId('mortgage-commercial-principal').fill('');
    await expect(page.getByText('请输入 0–5,000 万元之间的贷款金额')).toBeVisible();
    await expect(page.getByTestId('mortgage-save-btn')).toBeDisabled();
    await page.getByTestId('mortgage-commercial-principal').fill('180');
    await expect(page.getByTestId('mortgage-save-btn')).toBeEnabled();
    await expect(page.getByTestId('reverse-payoff-exact-principal')).toBeVisible();

    // 7. 未保存状态点击站内子导航 → 弹出放弃修改确认框，点「继续编辑」留在本页
    await page.locator('.family-shell-subnav a[href="/view/family/ledger"]').click();
    await expect(page.locator('.ant-modal-confirm-title')).toHaveText('放弃未保存的修改？');
    await page.getByRole('button', { name: '继续编辑' }).click();
    await expect(page).toHaveURL(/\/view\/family\/mortgage/);

    // 8. 金额脱敏切换与页头无「重置示例」按钮，合并明细展开且桌面无横向溢出
    await expect(page.getByTestId('mortgage-reset-btn')).toHaveCount(0);
    await page.getByRole('button', { name: '隐藏金额' }).click();
    await expect(page.getByTestId('mortgage-commercial-principal')).toHaveValue('****');
    await page.getByRole('button', { name: '显示金额' }).click();

    await page.getByRole('button', { name: '回到本月' }).click();
    const expandBtn = page.locator('.ant-table-row-expand-icon').first();
    await expandBtn.click();
    await expect(expandBtn).toHaveAttribute('aria-expanded', 'true');

    const overflowDesktop = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflowDesktop).toBe(false);
  });

  test('保存后再编辑时浏览器返回拦截：取消留页、确认一次返回上一页不叠加历史栈', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await setupMockedMortgageAuth(page);
    // 先访问首页再跳房贷页，形成明确的上一页历史栈
    await page.goto('/');
    await page.goto('/view/family/mortgage');
    await expect(page.getByRole('heading', { name: '房贷计算' })).toBeVisible();

    // 第 1 次编辑 → 保存（应自动回收哨兵，不残留重复历史项）
    await page.getByTestId('mortgage-commercial-principal').fill('160');
    await expect(page.getByTestId('mortgage-unsaved-badge')).toBeVisible();
    await page.getByTestId('mortgage-save-btn').click();
    await expect(page.getByTestId('mortgage-unsaved-badge')).toHaveCount(0);

    // 第 2 次编辑 → 浏览器返回 → 点「继续编辑」仍留在本页且保留未保存标记
    await page.getByTestId('mortgage-commercial-principal').fill('170');
    await expect(page.getByTestId('mortgage-unsaved-badge')).toBeVisible();
    await page.goBack();
    await expect(page.locator('.ant-modal-confirm-title')).toHaveText('放弃未保存的修改？');
    await page.getByRole('button', { name: '继续编辑' }).click();
    await expect(page.locator('.ant-modal-confirm-title')).toHaveCount(0);
    await expect(page).toHaveURL(/\/view\/family\/mortgage/);
    await expect(page.getByTestId('mortgage-unsaved-badge')).toBeVisible();

    // 再次浏览器返回 → 点「放弃修改」一次回到上一页（首页），不再滞留房贷页
    await page.goBack();
    await expect(page.locator('.ant-modal-confirm-title')).toHaveText('放弃未保存的修改？');
    await page.getByRole('button', { name: '放弃修改' }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('移动端 390px 视口无横向溢出且核心交互正常', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupMockedMortgageAuth(page);
    await page.goto('/view/family/mortgage');

    await expect(page.getByRole('heading', { name: '房贷计算' })).toBeVisible();
    await expect(page.getByTestId('kpi-current-monthly')).toBeVisible();
    await expect(page.getByText('剩余贷款', { exact: true })).toBeVisible();
    await expect(page.getByText('当前剩余本金')).toHaveCount(0);

    const overflowMobile = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflowMobile).toBe(false);
  });
});
