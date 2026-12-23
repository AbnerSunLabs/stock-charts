import { expect, test, type Page } from '@playwright/test';

async function mockPublicRealEstateApis(page: Page) {
  await page.route('**/rest/v1/real_estate_nbs_70city*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          ym: '2026-11',
          city: '西安',
          all_mom: 99.6,
          all_yoy: 96.3,
          mid_mom: 99.5,
          mid_yoy: 96.1,
          base_year: 2025,
          published_date: '2026-12-15',
          source_url: 'https://www.stats.gov.cn/sj/zxfb/202612/t20261215_1966077.html',
        },
        {
          ym: '2026-11',
          city: '成都',
          all_mom: 99.6,
          all_yoy: 95.3,
          mid_mom: 99.6,
          mid_yoy: 95.4,
          base_year: 2025,
          published_date: '2026-12-15',
          source_url: 'https://www.stats.gov.cn/sj/zxfb/202612/t20261215_1966077.html',
        },
      ]),
    })
  );
  await page.route('**/rest/v1/real_estate_xian_zjj_monthly*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          ym: '2026-11',
          total_area_wan_sqm: 106.46,
          res_units: 8694,
          res_area_wan_sqm: 88.97,
          published_date: '2026-12-07',
          source_url: 'https://zjj.xa.gov.cn/zw/zfxxgkml/zwxx/gsgg/fcscjy/1.html',
        },
      ]),
    })
  );
  await page.route('**/rest/v1/real_estate_lpr_monthly*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          ym: '2026-12',
          published_date: '2026-12-21',
          lpr_1y: 3.0,
          lpr_5y: 3.5,
          source_url: 'https://www.chinamoney.com.cn/chinese/bklpr/',
        },
      ]),
    })
  );
  await page.route('**/rest/v1/real_estate_xian_land_deals*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          deal_date: '2026-05-29',
          ym: '2026-05',
          parcel_code: 'GX3-18-4',
          district: '高新区',
          location: '高新区星虹路以东',
          land_use: '住宅',
          area_mu: 80.94,
          max_gfa_sqm: 134900,
          deal_price_wan: 172150,
          floor_price_yuan: 12761,
          buyer: '西安中海兴东置业有限公司',
          source_url: 'https://sxggzyjy.xa.gov.cn/jydt/trading.html',
        },
      ]),
    })
  );
}

test.describe('西安楼市数据看板', () => {
  test('从侧栏进入西安楼市，官方板块公开可见，小区成交价展示登录蒙层', async ({
    page,
  }) => {
    await mockPublicRealEstateApis(page);
    await page.goto('/view/sunburst');

    const realEstateNav = page.getByRole('link', {
      name: '楼市观察',
      exact: true,
    });
    await expect(realEstateNav).toBeVisible();
    await realEstateNav.click();

    await expect(page).toHaveURL(/\/view\/real-estate$/);
    await expect(realEstateNav).toHaveAttribute('aria-current', 'page');

    // 官方公开板块直接展示
    await expect(page.getByRole('heading', { name: '西安与 70 城同比' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '西安二手住宅网签' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '西安住宅用地出让' })).toBeVisible();

    // 校验全国层排序：国家财政收支结构排第 1，其后依次展示 4 张全国楼市宏观图、西安与 70 城同比、70 城统一走势
    const chartSections = page.locator('section.re-surface');
    await expect(chartSections.nth(0)).toHaveAttribute('aria-label', '国家财政收支结构');
    await expect(chartSections.nth(1)).toHaveAttribute('aria-label', '全国房地产开发投资累计同比');
    await expect(chartSections.nth(2)).toHaveAttribute('aria-label', '中国与海外居民杠杆率对比');
    await expect(chartSections.nth(3)).toHaveAttribute('aria-label', '中美私人部门偿债率（DSR）地产周期对比');
    await expect(chartSections.nth(4)).toHaveAttribute('aria-label', '历年 8 月居民部门新增贷款');
    await expect(chartSections.nth(5)).toHaveAttribute('aria-label', '西安与 70 城同比');
    await expect(chartSections.nth(6)).toHaveAttribute('aria-label', '70 城二手住宅房价走势');
    await expect(page.locator('section[aria-label="全国土地出让收入"]')).toHaveCount(0);

    // 校验 4 张宏观楼市新图：居民杠杆率开关、居民新增贷款月份切换
    const levCard = page.getByRole('region', { name: '中国与海外居民杠杆率对比' });
    await expect(levCard.locator('.recharts-line')).toHaveCount(4);
    await levCard.getByRole('button', { name: '新兴市场' }).click();
    await expect(levCard.locator('.recharts-line')).toHaveCount(3);

    const hhLoanCard = page.getByRole('region', { name: '历年 8 月居民部门新增贷款' });
    await expect(hhLoanCard.getByText('-2,008 亿元').first()).toBeVisible();
    await hhLoanCard.locator('.ant-select').first().click();
    await page.locator('.ant-select-item-option', { hasText: '11 月' }).click();
    await expect(page.getByRole('heading', { name: '历年 11 月居民部门新增贷款' })).toBeVisible();

    // 校验 70 城二手住宅房价走势：单图展示、支持定基指数/同比涨跌切换、不展示排名明细表
    const city70Card = page.getByRole('region', { name: '70 城二手住宅房价走势' });
    await expect(city70Card.locator('table')).toHaveCount(0);
    await expect(city70Card.locator('.re-rank-grid')).toHaveCount(0);
    await city70Card.getByRole('button', { name: '同比涨跌' }).click();
    await expect(city70Card.getByRole('button', { name: '同比涨跌' })).toHaveAttribute('aria-pressed', 'true');

    // 校验年度国家财政收支桑基图：默认 2025 年、含土地出让收入、可切换年份与视角
    const fiscalSankey = page.getByRole('region', { name: '国家财政收支结构' });
    await page.getByRole('link', { name: '国家财政收支结构', exact: true }).click();
    await expect(page).toHaveURL(/#nationalFiscalSankeyHeading$/);
    await expect(fiscalSankey.getByText('数据截至 2025-12')).toBeVisible();
    await expect(fiscalSankey.getByText('28.23 万亿元')).toBeVisible();
    await expect(fiscalSankey.getByText('40.29 万亿元')).toBeVisible();
    await expect(fiscalSankey.getByText('41,518 亿元')).toBeVisible();
    await expect(fiscalSankey.locator('.re-sankey-node')).toHaveCount(28);
    await expect(fiscalSankey.locator('table')).toHaveCount(0);

    await fiscalSankey.locator('.ant-select').first().click();
    await page.locator('.ant-select-item-option', { hasText: '2012 年' }).click();
    await expect(fiscalSankey.getByText('16.18 万亿元')).toBeVisible();
    await fiscalSankey.getByRole('button', { name: '按中央与地方' }).click();
    await expect(fiscalSankey.getByText('地方财政支出合计')).toBeVisible();
    await expect(fiscalSankey.getByText('中央本级支出合计')).toBeVisible();

    // 校验卡片统一头部：数据截止日期、分享/下载按钮及可收缩看板说明
    const firstCard = page.locator('section[aria-label="西安与 70 城同比"]');
    await expect(firstCard.getByText('数据截至 2026-11')).toBeVisible();
    await expect(firstCard.getByRole('button', { name: '分享西安与 70 城同比链接' })).toBeVisible();
    await expect(firstCard.getByRole('button', { name: '下载西安与 70 城同比图片' })).toBeVisible();
    const notesBtn = firstCard.getByRole('button', { name: /看板说明/ });
    await expect(notesBtn).toHaveAttribute('aria-expanded', 'false');
    await notesBtn.click();
    await expect(notesBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(firstCard.getByText(/70 城均值取各市二手住宅总指数的简单平均/)).toBeVisible();

    // 仅小区成交价展示蒙层并可弹出登录框
    const overlay = page.getByTestId('community-login-overlay');
    await expect(overlay).toBeVisible();
    await expect(overlay.getByText('登录后查看小区成交价')).toBeVisible();

    const loginBtn = overlay.getByRole('button', { name: '使用 GitHub 登录' });
    await loginBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('手机端访问西安楼市无横向溢出', async ({ page }) => {
    await mockPublicRealEstateApis(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/view/real-estate');
    await expect(page.getByRole('heading', { name: '西安与 70 城同比' })).toBeVisible();
    await expect(page.getByTestId('community-login-overlay')).toBeVisible();
    // 移动端点击含长备注的桑基图节点（赤字/举债及结转补口）后仍无页面横向溢出
    const deficitBar = page
      .locator('section[aria-label="国家财政收支结构"] .re-sankey-node')
      .filter({ hasText: '赤字/举债及结转补口' })
      .locator('rect');
    await deficitBar.click({ force: true });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);
  });
});
