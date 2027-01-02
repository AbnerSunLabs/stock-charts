import { expect, test, type Page } from '@playwright/test';

function buildMock70CityRows() {
  const leadCities = ['西安', '北京', '上海', '广州', '深圳', '天津', '成都', '杭州', '重庆', '武汉'];
  const cities = [
    ...leadCities,
    ...Array.from({ length: 60 }, (_, idx) => `样本城${String(idx + 1).padStart(2, '0')}`),
  ];
  const months = [
    '2025-10', '2025-11', '2025-12',
    '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
    '2026-07', '2026-08', '2026-09', '2026-10', '2026-11',
  ];
  const rows: Array<Record<string, string | number>> = [];
  for (let mIdx = 0; mIdx < months.length; mIdx += 1) {
    const ym = months[mIdx];
    for (let cIdx = 0; cIdx < cities.length; cIdx += 1) {
      const city = cities[cIdx];
      const delta = cIdx === 0 ? -0.4 : ((cIdx % 7) - 3) * 0.12;
      rows.push({
        ym,
        city,
        all_mom: Number((100 + delta).toFixed(2)),
        all_yoy: Number((96.3 + ((cIdx % 5) - 2) * 0.6).toFixed(2)),
        mid_mom: Number((100 + delta - 0.1).toFixed(2)),
        mid_yoy: Number((96.1 + ((cIdx % 5) - 2) * 0.5).toFixed(2)),
        base_year: 2025,
        published_date: '2026-12-15',
        source_url: 'https://www.stats.gov.cn/sj/zxfb/202612/t20261215_1966077.html',
      });
    }
  }
  return rows;
}

async function mockPublicRealEstateApis(page: Page) {
  await page.route('**/rest/v1/real_estate_nbs_70city*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildMock70CityRows()),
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

    // 校验 70 城二手住宅房价走势：全量 70 城同图绘制、支持定基/同比、已移除异常 90–144㎡ 切换、支持时间跨度与高亮城市增减、不展示排名明细表
    const city70Card = page.getByRole('region', { name: '70 城二手住宅房价走势' });
    await expect(city70Card.locator('table')).toHaveCount(0);
    await expect(city70Card.locator('.re-rank-grid')).toHaveCount(0);
    await expect(city70Card.getByRole('button', { name: '90–144㎡' })).toHaveCount(0);
    await expect(city70Card.getByText('数据截至 2026-11 · 全部面积（共 70 城同图）')).toBeVisible();
    await expect(city70Card.locator('.recharts-line')).toHaveCount(70);
    await expect(city70Card.locator('.recharts-cartesian-axis-tick-value', { hasText: '25-10' }).first()).toBeVisible();

    await city70Card.getByRole('button', { name: '1 年' }).click();
    await expect(city70Card.locator('.recharts-cartesian-axis-tick-value', { hasText: '25-10' })).toHaveCount(0);
    await expect(city70Card.locator('.recharts-cartesian-axis-tick-value', { hasText: '25-12' }).first()).toBeVisible();

    // 新增高亮城市（成都）后图例立即出现
    const citySearchInput = city70Card.getByRole('combobox', { name: '高亮对比城市' });
    await citySearchInput.click({ force: true });
    await citySearchInput.fill('成都');
    await page.locator('.ant-select-item-option', { hasText: '成都' }).first().click();
    await expect(city70Card.locator('.re-legend-pill', { hasText: '成都' })).toBeVisible();
    await expect(city70Card.locator('.re-legend-pill', { hasText: '其余 63 城' })).toBeVisible();

    // 验证 70 城走势导出 PNG 正常触发
    const city70DownloadPromise = page.waitForEvent('download');
    await city70Card.getByRole('button', { name: '下载70 城二手住宅房价走势图片' }).click();
    const city70Download = await city70DownloadPromise;
    expect(city70Download.suggestedFilename()).toMatch(/\.png$/);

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

    // 校验桑基图原地切换下钻视图：不弹抽屉，在同区块直接展示细项拆解、口径提示与跨年切换，可一键返回全景或 Esc 返回
    await fiscalSankey
      .locator('.re-sankey-node', { hasText: '土地与房产相关税' })
      .click({ force: true });
    const drillPanel = fiscalSankey.locator('.re-drill-panel');
    await expect(drillPanel).toBeVisible();
    await expect(page.locator('.ant-drawer-content')).toHaveCount(0);
    await expect(drillPanel.getByText('房地产相关 5 税明细')).toBeVisible();
    await expect(drillPanel.getByText('契税', { exact: true })).toBeVisible();
    await expect(drillPanel.getByText('土地增值税', { exact: true })).toBeVisible();
    await expect(drillPanel.getByText('2012–2025 历年规模与占比')).toBeVisible();
    await expect(drillPanel.getByText(/2012–2015 年财政部快报未单列房产税/)).toBeVisible();

    // 顶部年份切换至 2014 年，校验自动切换为 4 税明细与口径提示
    await fiscalSankey.locator('.ant-select').first().click();
    await page.locator('.ant-select-item-option', { hasText: '2014 年' }).click();
    await expect(drillPanel.getByText('房地产相关 4 税明细')).toBeVisible();
    await drillPanel.getByRole('button', { name: '返回收支全景' }).click();
    await expect(drillPanel).toHaveCount(0);
    await expect(fiscalSankey.locator('.re-sankey-node').first()).toBeVisible();

    // 切回 2025 年并验证点击流向条也能原地打开下钻，Esc 返回全景
    await fiscalSankey.locator('.ant-select').first().click();
    await page.locator('.ant-select-item-option', { hasText: '2025 年' }).click();
    await fiscalSankey.locator('.re-sankey-link').first().click({ force: true });
    await expect(drillPanel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drillPanel).toHaveCount(0);

    await fiscalSankey
      .locator('.re-sankey-node', { hasText: '国有土地出让收入' })
      .click({ force: true });
    await expect(drillPanel).toBeVisible();
    await expect(drillPanel.getByText(/2021 年 · 较峰 -52\.3%/)).toBeVisible();
    await drillPanel.getByRole('button', { name: '返回收支全景' }).click();
    await expect(drillPanel).toHaveCount(0);

    // 键盘焦点管理回归：聚焦节点按 Enter 进入后聚焦返回按钮，按 Esc 退出后焦点回到原节点
    const landNode = fiscalSankey.locator('.re-sankey-node', { hasText: '国有土地出让收入' });
    await landNode.focus();
    await page.keyboard.press('Enter');
    await expect(drillPanel.getByRole('button', { name: '返回收支全景' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(drillPanel).toHaveCount(0);
    await expect(landNode).toBeFocused();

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

    // 仅小区成交价展示蒙层并可弹出登录框；未登录时不渲染季度均价与结构拆解、租赁与租售比卡片及对应快捷入口
    await expect(
      page.locator('section[aria-label="小区季度均价与结构拆解"]')
    ).toHaveCount(0);
    await expect(page.locator('a[href="#quarterlyHeading"]')).toHaveCount(0);
    await expect(
      page.locator('section[aria-label="小区租赁与租售比"]')
    ).toHaveCount(0);
    await expect(page.locator('a[href="#rentalHeading"]')).toHaveCount(0);
    const overlay = page.getByTestId('community-login-overlay');
    await expect(overlay).toBeVisible();
    await expect(overlay.getByText('登录后查看小区成交价')).toBeVisible();

    const loginBtn = overlay.getByRole('button', { name: '使用 GitHub 登录' });
    await loginBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('登录后可查看季度均价与结构拆解，并原地完成环比/同比下钻与焦点恢复', async ({
    page,
    context,
  }) => {
    await mockPublicRealEstateApis(page);

    const supabaseHost = new URL(
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co'
    ).hostname.split('.')[0];
    const fakeSession = {
      access_token: 'e2e-fake-access-token',
      refresh_token: 'e2e-fake-refresh-token',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: 4_102_444_800,
      user: {
        id: 'e2e-user-1',
        aud: 'authenticated',
        role: 'authenticated',
        email: 'e2e@example.com',
      },
    };
    const encodedSession = `base64-${Buffer.from(JSON.stringify(fakeSession)).toString('base64url')}`;
    await context.addCookies([
      {
        name: `sb-${supabaseHost}-auth-token`,
        value: encodedSession,
        domain: '127.0.0.1',
        path: '/',
      },
    ]);

    await page.route('**/auth/v1/user*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(fakeSession.user),
      })
    );

    const mockCommunityDeals = [
      { id: 101, deal_date: '2026-12-31', ym: '2026-12', community_name: '天谷时代', area_sqm: 118, total_price_wan: 223.8, unit_price_yuan: 18956, unit_price_approx: false, layout: '', source: '软西成交档案' },
      { id: 102, deal_date: '2026-12-31', ym: '2026-12', community_name: '天谷时代', area_sqm: 118, total_price_wan: 211.5, unit_price_yuan: 18013, unit_price_approx: false, layout: '', source: '软西成交档案' },
      { id: 1, deal_date: '2026-10-25', ym: '2026-10', community_name: '天谷时代', area_sqm: 133, total_price_wan: 233, unit_price_yuan: 17500, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 2, deal_date: '2026-10-20', ym: '2026-10', community_name: '天谷时代', area_sqm: 118, total_price_wan: 201, unit_price_yuan: 17100, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 3, deal_date: '2026-10-10', ym: '2026-10', community_name: '天谷时代', area_sqm: 128, total_price_wan: 242, unit_price_yuan: 18800, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 4, deal_date: '2026-10-08', ym: '2026-10', community_name: '天谷时代', area_sqm: 133, total_price_wan: 232, unit_price_yuan: 17400, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 5, deal_date: '2026-10-01', ym: '2026-10', community_name: '天谷时代', area_sqm: 118, total_price_wan: 203, unit_price_yuan: 17200, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 6, deal_date: '2026-09-27', ym: '2026-09', community_name: '天谷时代', area_sqm: 116, total_price_wan: 194, unit_price_yuan: 16600, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 7, deal_date: '2026-09-13', ym: '2026-09', community_name: '天谷时代', area_sqm: 128, total_price_wan: 228, unit_price_yuan: 17700, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 8, deal_date: '2026-08-23', ym: '2026-08', community_name: '天谷时代', area_sqm: 135, total_price_wan: 229, unit_price_yuan: 17000, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 9, deal_date: '2026-06-30', ym: '2026-06', community_name: '天谷时代', area_sqm: 133, total_price_wan: 230, unit_price_yuan: 17200, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 10, deal_date: '2026-06-01', ym: '2026-06', community_name: '天谷时代', area_sqm: 128, total_price_wan: 245, unit_price_yuan: 19100, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 11, deal_date: '2026-03-03', ym: '2026-03', community_name: '天谷时代', area_sqm: 128, total_price_wan: 243, unit_price_yuan: 18900, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 12, deal_date: '2026-03-01', ym: '2026-03', community_name: '天谷时代', area_sqm: 116, total_price_wan: 210, unit_price_yuan: 18000, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 13, deal_date: '2025-06-25', ym: '2025-06', community_name: '天谷时代', area_sqm: 116, total_price_wan: 242, unit_price_yuan: 20700, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
      { id: 14, deal_date: '2026-11-15', ym: '2026-11', community_name: '中海学仕里', area_sqm: 115, total_price_wan: 251, unit_price_yuan: 21900, unit_price_approx: true, layout: '3室2厅', source: '西安房小团' },
    ];

    const mockCommunityRentals = [
      { id: 1, deal_date: '2026-12-31', ym: '2026-12', community_name: '中海天谷时代', listing_id: '101141114132', area_sqm: 133, list_rent_yuan: 4200, deal_rent_yuan: 3600, layout: '3室2厅1厨2卫', floor_info: '中/26', orientation: '南/北', source: '链家/贝壳租赁' },
      { id: 2, deal_date: '2026-12-31', ym: '2026-12', community_name: '中海天谷时代', listing_id: '101141125484', area_sqm: 133.84, list_rent_yuan: 3800, deal_rent_yuan: 3800, layout: '3室2厅1厨2卫', floor_info: '中/22', orientation: '南/北', source: '链家/贝壳租赁' },
      { id: 3, deal_date: '2026-12-31', ym: '2026-12', community_name: '中海天谷时代', listing_id: '101138705312', area_sqm: 118, list_rent_yuan: 3200, deal_rent_yuan: 2800, layout: '2室2厅1厨2卫', floor_info: '低/26', orientation: '南', source: '链家/贝壳租赁' },
      { id: 4, deal_date: '2026-12-31', ym: '2026-12', community_name: '中海天谷时代', listing_id: '101140453258', area_sqm: 128, list_rent_yuan: 2950, deal_rent_yuan: 2700, layout: '3室2厅1厨1卫', floor_info: '高/17', orientation: '南', source: '链家/贝壳租赁' },
    ];

    await page.route('**/rest/v1/real_estate_community_deals*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockCommunityDeals),
      })
    );
    await page.route('**/rest/v1/real_estate_community_rentals*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockCommunityRentals),
      })
    );

    await page.goto('/view/real-estate');

    const quarterlyCard = page.locator('section[aria-label="小区季度均价与结构拆解"]');
    await expect(quarterlyCard).toBeVisible();
    await expect(page.locator('a[href="#quarterlyHeading"]')).toBeVisible();

    // 校验小区租赁与租售比卡片与核心指标
    const rentalCard = page.locator('section[aria-label="小区租赁与租售比"]');
    await expect(rentalCard).toBeVisible();
    await expect(page.locator('a[href="#rentalHeading"]')).toBeVisible();
    await expect(rentalCard.getByText('25.15 元/㎡·月')).toBeVisible();
    await expect(rentalCard.getByText('18,485 元/㎡')).toBeVisible();
    await expect(rentalCard.getByText('1.63%')).toBeVisible();
    await expect(rentalCard.getByText('61.2 年')).toBeVisible();
    await expect(rentalCard.locator('tbody tr')).toHaveCount(4);

    // 校验小区下拉框仅展示纯小区名，不带「（X 条）」计数后缀
    await expect(quarterlyCard.locator('.ant-select-selection-item')).toHaveText('中海天谷时代');
    const q2ColBtn = quarterlyCard.getByRole('button', { name: /查看 2026-Q2 环比拆解/ });
    await expect(q2ColBtn).toBeVisible();

    // 混合交互回归：先用键盘打开财政下钻（返回按钮自动获焦），再用鼠标点季度柱，按一次 Esc 必须先关闭季度下钻而不误关财政
    const fiscalSankey = page.getByRole('region', { name: '国家财政收支结构' });
    const landNode = fiscalSankey.locator('.re-sankey-node', { hasText: '国有土地出让收入' });
    await landNode.focus();
    await page.keyboard.press('Enter');
    await expect(fiscalSankey.locator('.re-drill-panel')).toBeVisible();
    await expect(fiscalSankey.getByRole('button', { name: '返回收支全景' })).toBeFocused();

    // 用鼠标点击 2026-Q2 季度柱点无缝展开下方三线表拆解
    await q2ColBtn.click();

    const drillPanel = quarterlyCard.locator('.re-drill-panel');
    await expect(drillPanel).toBeVisible();
    await expect(drillPanel.getByText('2026-Q2 分户型环比拆解')).toBeVisible();
    await expect(drillPanel.getByText('18,132 元/㎡')).toBeVisible();
    await expect(drillPanel.getByText('+105').first()).toBeVisible();
    await expect(drillPanel.getByText('−445').first()).toBeVisible();
    await expect(drillPanel.getByText(/百分点/).first()).toBeVisible();
    await expect(drillPanel.getByText('本期无成交').first()).toBeVisible();
    await expect(drillPanel.getByText('上期无成交').first()).toBeVisible();
    await expect(drillPanel.getByText('两期无成交').first()).toBeVisible();

    // 紧接着直接按一次 Esc：焦点已随鼠标点击离开财政面板，故应仅关闭季度下钻、保留财政下钻
    await page.keyboard.press('Escape');
    await expect(drillPanel).toHaveCount(0);
    await expect(q2ColBtn).toBeFocused();
    await expect(fiscalSankey.locator('.re-drill-panel')).toBeVisible();

    // 再次点开 2026-Q2 并切换顶部「同比」：2025-Q2 仅 118㎡，2026-Q2 仅 128/132㎡，无缝刷新为同比拆解并提示无共同成交户型
    await q2ColBtn.click();
    await expect(drillPanel).toBeVisible();
    await quarterlyCard.getByRole('button', { name: '同比', exact: true }).click();
    await expect(drillPanel.getByText('2026-Q2 分户型同比拆解')).toBeVisible();
    await expect(drillPanel.getByText(/这两期没有共同成交的户型/)).toBeVisible();

    // 窄桌面 721px 下钻表格横向可滚动，右侧结构效应列不被裁切
    await page.setViewportSize({ width: 721, height: 900 });
    const narrowScrollCheck = await page.evaluate(() => {
      const wrap = document.querySelector(
        'section[aria-label="小区季度均价与结构拆解"] .re-q-table-wrap'
      ) as HTMLElement | null;
      if (!wrap) return null;
      const style = window.getComputedStyle(wrap);
      const maxScroll = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
      wrap.scrollLeft = maxScroll;
      const lastTh = wrap.querySelector('thead th:last-child');
      const wrapRect = wrap.getBoundingClientRect();
      const thRect = lastTh?.getBoundingClientRect();
      return {
        overflowX: style.overflowX,
        reachedEnd: wrap.scrollLeft >= maxScroll - 1,
        rightColVisible: thRect ? thRect.right <= wrapRect.right + 1 : false,
      };
    });
    expect(narrowScrollCheck).toEqual({
      overflowX: 'auto',
      reachedEnd: true,
      rightColVisible: true,
    });
    await page.setViewportSize({ width: 1280, height: 800 });

    // 按一次 Esc 仅收起季度下钻并恢复焦点到对应季度柱点，后续长按重复事件不会误关上方财政下钻
    const q2YoyBtn = quarterlyCard.getByRole('button', { name: /查看 2026-Q2 同比拆解/ });
    await page.keyboard.press('Escape');
    await expect(drillPanel).toHaveCount(0);
    await expect(q2YoyBtn).toBeFocused();
    await page.evaluate(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', repeat: true, cancelable: true })
      );
    });
    await expect(fiscalSankey.locator('.re-drill-panel')).toBeVisible();
    await fiscalSankey.getByRole('button', { name: '返回收支全景' }).click();

    // 切回环比后验证：点开 2026-Q3（无同比数据），切「同比」后明细消失，再切回「环比」不会自动复活
    await quarterlyCard.getByRole('button', { name: '环比', exact: true }).click();
    await quarterlyCard.getByRole('button', { name: /查看 2026-Q3 环比拆解/ }).click();
    await expect(drillPanel).toBeVisible();
    await quarterlyCard.getByRole('button', { name: '同比', exact: true }).click();
    await expect(drillPanel).toHaveCount(0);
    await quarterlyCard.getByRole('button', { name: '环比', exact: true }).click();
    await expect(drillPanel).toHaveCount(0);

    // 连续点击同一个已获焦季度（展开再收起）后按 Tab，下一个季度必须恢复键盘高亮并展示数值浮层
    await q2ColBtn.click();
    await expect(drillPanel).toBeVisible();
    await q2ColBtn.click();
    await expect(drillPanel).toHaveCount(0);
    await page.keyboard.press('Tab');
    const q3ColBtn = quarterlyCard.getByRole('button', { name: /查看 2026-Q3 环比拆解/ });
    await expect(q3ColBtn).toBeFocused();
    await expect(q3ColBtn).toHaveClass(/is-kb-focus/);
    await expect(quarterlyCard.locator('.re-q-hover-tip')).toBeVisible();
    await expect(quarterlyCard.locator('.re-q-hover-tip')).toContainText('2026-Q3');

    // 验证下方「成交面积」筛选不影响上方季度拆解，而「成交小区」选具体小区会联动上方
    const archiveCard = page.locator('section[aria-label="小区成交价"]');
    await archiveCard.locator('.ant-select').nth(0).click();
    await page.locator('.ant-select-item-option', { hasText: '133–134㎡' }).click();
    await expect(quarterlyCard.locator('.ant-select-selection-item')).toHaveText('中海天谷时代');
    await expect(q2ColBtn).toBeVisible();

    await archiveCard.locator('.ant-select').nth(1).click();
    await page.locator('.ant-select-item-option', { hasText: '中海学仕里' }).click();
    await expect(quarterlyCard.locator('.ant-select-selection-item')).toHaveText('中海学仕里');
    await expect(quarterlyCard.getByText(/中海学仕里 当前范围暂无可计算的季度环比数据/)).toBeVisible();

    // 切回中海天谷时代并校验手机端下钻包含「单价变化」且无横向溢出
    await archiveCard.locator('.ant-select').nth(1).click();
    await page.locator('.ant-select-item-option', { hasText: '中海天谷时代' }).click();
    await expect(q2ColBtn).toBeVisible();

    const touchContext = await page.context().browser()!.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      await touchContext.addCookies([
        {
          name: `sb-${supabaseHost}-auth-token`,
          value: encodedSession,
          domain: '127.0.0.1',
          path: '/',
        },
      ]);
      const mobilePage = await touchContext.newPage();
      await mockPublicRealEstateApis(mobilePage);
      await mobilePage.route('**/auth/v1/user*', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(fakeSession.user),
        })
      );
      await mobilePage.route('**/rest/v1/real_estate_community_deals*', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockCommunityDeals),
        })
      );
      await mobilePage.route('**/rest/v1/real_estate_community_rentals*', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(mockCommunityRentals),
        })
      );
      await mobilePage.goto('/view/real-estate');
      const mobileCard = mobilePage.locator('section[aria-label="小区季度均价与结构拆解"]');
      await expect(mobileCard).toBeVisible();
      // 用真实触屏 tap 点击季度柱点：应展开下方明细且不残留任何固定定位浮层
      await mobileCard.getByRole('button', { name: /查看 2026-Q2 环比拆解/ }).tap();
      const mobileDrill = mobileCard.locator('.re-drill-panel');
      await expect(mobileDrill).toBeVisible();
      await expect(mobileCard.locator('.re-q-hover-tip')).toHaveCount(0);
      const mobileList = mobileDrill.locator('.re-q-mobile-list');
      await expect(mobileList.getByText('单价变化（元/㎡）').first()).toBeVisible();
      await expect(mobileList.getByText('+200')).toBeVisible();
      const overflow = await mobilePage.evaluate(() => {
        const card = document.querySelector('section[aria-label="小区季度均价与结构拆解"]');
        const pageOverflow = document.documentElement.scrollWidth > window.innerWidth;
        const cardOverflow = card ? card.scrollWidth > card.clientWidth + 1 : false;
        return pageOverflow || cardOverflow;
      });
      expect(overflow).toBe(false);
    } finally {
      await touchContext.close();
    }
  });

  test('手机端访问西安楼市无横向溢出', async ({ page }) => {
    await mockPublicRealEstateApis(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/view/real-estate');
    await expect(page.getByRole('heading', { name: '西安与 70 城同比' })).toBeVisible();
    await expect(page.getByTestId('community-login-overlay')).toBeVisible();
    // 移动端点击桑基图节点（赤字/举债及结转补口）原地切入下钻视图后，页面与下钻区域均无横向溢出
    const deficitBar = page
      .locator('section[aria-label="国家财政收支结构"] .re-sankey-node')
      .filter({ hasText: '赤字/举债及结转补口' })
      .locator('rect');
    await deficitBar.click({ force: true });
    await expect(page.locator('.re-drill-panel')).toBeVisible();
    const overflow = await page.evaluate(() => {
      const panelEl = document.querySelector('.re-drill-panel');
      const pageOverflow = document.documentElement.scrollWidth > window.innerWidth;
      const panelOverflow = panelEl ? panelEl.scrollWidth > panelEl.clientWidth + 1 : false;
      return pageOverflow || panelOverflow;
    });
    expect(overflow).toBe(false);
  });
});
