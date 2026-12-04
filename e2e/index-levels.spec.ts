import { expect, test } from '@playwright/test';

/** 关联标的折线布局：ETF 与场外基金齐全时一行两列，窄屏折回单列。 */
test.describe('指数点位跟踪 · 关联标的布局', () => {
  test('中证传媒：两张折线一行两列并在窄屏折回单列', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/view/index-levels?index=399971.SZ');

    const row = page.locator('.fund-grid');
    await expect(row).toBeVisible();
    await expect(row.locator(':scope > article')).toHaveCount(2);
    // 名称互为子串，改用代码断言各自在列
    await expect(row.getByText('512980')).toBeVisible();
    await expect(row.getByText('004752')).toBeVisible();
    const fund = row.getByRole('link', { name: '广发中证传媒ETF联接A' });
    await expect(fund).toBeVisible();
    await expect(fund).toHaveAttribute('href', 'https://qieman.com/longwin/funds/004752?prodCode=LONG_WIN');

    // 宽屏：两列等宽分轨
    expect(await countGridTracks(page, row)).toBe(2);

    // ≤720px 断点（页面唯一窄屏档，c28b39b 重设计后从 1100 收敛到 720）：折回单列
    await page.setViewportSize({ width: 640, height: 900 });
    expect(await countGridTracks(page, row)).toBe(1);
  });

  test('美元兑人民币：招行汇买与汇卖一行两列并在窄屏折回单列', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/view/index-levels?index=USDCNH.OTH');

    const row = page.locator('.fund-grid');
    await expect(row).toBeVisible();
    const sections = row.locator(':scope > article');
    await expect(sections).toHaveCount(2);
    await expect(sections.nth(0).getByText('USD.ASK')).toBeVisible();
    await expect(sections.nth(1).getByText('USD.BID')).toBeVisible();
    await expect(sections.nth(0).getByLabel('查看说明')).toBeVisible();
    await expect(sections.nth(1).getByLabel('查看说明')).toBeVisible();
    expect(await countGridTracks(page, row)).toBe(2);

    await page.setViewportSize({ width: 640, height: 900 });
    expect(await countGridTracks(page, row)).toBe(1);
  });

  test('证券公司：证券ETF与场外基金一行两列', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/view/index-levels?index=399975.SZ');

    const row = page.locator('.fund-grid');
    await expect(row).toBeVisible();
    await expect(row.locator(':scope > article')).toHaveCount(2);
    await expect(row.getByText('512880')).toBeVisible();
    await expect(row.getByText('502010')).toBeVisible();
    const fund = row.getByRole('link', { name: '易方达中证全指证券公司指数(LOF)A' });
    await expect(fund).toBeVisible();
    await expect(fund).toHaveAttribute('href', 'https://qieman.com/longwin/funds/502010?prodCode=LONG_WIN');
    expect(await countGridTracks(page, row)).toBe(2);
  });

  test('中证500：未配置关联标的时不渲染该区块', async ({ page }) => {
    await page.goto('/view/index-levels');
    await expect(page.locator('.fund-grid')).toHaveCount(0);
  });
});

/** 读取网格分轨数：fr 轨道在计算样式里已解析为像素值。 */
async function countGridTracks(page: import('@playwright/test').Page, row: import('@playwright/test').Locator): Promise<number> {
  const columns = await row.evaluate(el => getComputedStyle(el).gridTemplateColumns);
  return columns.split(' ').filter(track => track.length > 0).length;
}

/** 中证医疗 2026-12-03 的十大权重，列名与共享表 index_top_holdings 一致。 */
const MEDICAL_HOLDINGS_ROWS = [
  ['300604', '药明康德', 14.04, '医疗'],
  ['300760', '迈瑞医疗', 11.02, '医疗'],
  ['688271', '联影医疗', 7, '医疗'],
  ['300759', '康龙化成', 5.55, '医疗'],
  ['300015', '爱尔眼科', 4.96, '医疗'],
  ['002821', '凯莱英', 3.52, '医疗'],
  ['688617', '惠泰医疗', 3.03, '医疗'],
  ['300832', '新产业', 2.92, '医疗'],
  ['300347', '泰格医药', 2.76, '医疗'],
  ['300677', '英科医疗', 2.57, '医疗'],
].map(([code, name, weight, industry], index) => ({
  as_of_date: '2026-12-03',
  holding_rank: index + 1,
  security_code: code,
  security_name: name,
  weight_pct: weight,
  precise_weight: weight,
  industry_name: industry,
  source: 'csindex',
}));

/**
 * 前十大持仓读共享表。这里把表的接口拦下来给固定数据，
 * 不依赖库里的真实进度（本机与 CI 的 Supabase 配置是占位值）。
 */
test.describe('指数点位跟踪 · 前十大持仓', () => {
  /** 这次页面为哪些指数请求过持仓表。 */
  let requestedCodes: string[];

  test.beforeEach(async ({ page }) => {
    requestedCodes = [];
    await page.route('**/rest/v1/index_top_holdings*', async (route) => {
      const url = new URL(route.request().url());
      const code = url.searchParams.get('index_code')?.replace(/^eq\./, '') ?? '';
      requestedCodes.push(code);
      // 查询的字段名必须和表契约一致（约定里是 industry_name）
      expect(url.searchParams.get('select')).toContain('industry_name');
      expect(url.searchParams.get('select')).not.toMatch(/(^|,)\s*industry\s*(,|$)/);
      // 中证医疗给十大权重，中证500 给空（表里还没有行），其余指数给错误：
      // 不在持仓名单里的指数不该发请求，发了就会落到错误上
      if (code !== '399989.SZ' && code !== '000905.SH') {
        await route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(code === '399989.SZ' ? MEDICAL_HOLDINGS_ROWS : []),
      });
    });
  });

  test('中证医疗：环形图、十一条图例和「结构观察」', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1500 });
    await page.goto('/view/index-levels?index=399989.SZ');

    const block = page.locator('section[aria-label="前十大持仓"]');
    await expect(block).toBeVisible();
    await expect(block.locator('.holdings-ring .slice')).toHaveCount(11);
    await expect(block.locator('.holdings-callout')).toHaveCount(11);
    const legend = block.locator('.holdings-legend li');
    await expect(legend).toHaveCount(11);
    await expect(legend.nth(0)).toContainText('药明康德');
    await expect(legend.nth(10)).toContainText('其他');
    await expect(block.locator('.holdings-top li')).toHaveCount(3);
    await expect(block.locator('.holdings-top li').nth(0)).toContainText('药明康德');
    await expect(block.locator('.holdings-top li').nth(0)).toContainText('14.04%');
    await expect(block.locator('.holdings-sub')).toContainText('前十合计 57.37%');
    await expect(block.locator('.holdings-card-sub')).toHaveText('三只合计 32.06%，数据截至 2026/12/03');
    await expect(block.locator('.holdings-card-source')).toHaveText('来源：中证指数官网');

    // 悬停扇区：其余退后，提示卡出现
    await block.locator('.slice[data-key="2"]').hover();
    await expect(block.locator('.holdings-body')).toHaveAttribute('data-active', '2');
    await expect(block.locator('.holdings-tip')).toHaveAttribute('data-show', 'true');
    await expect(block.locator('.holdings-tip')).toContainText('迈瑞医疗');
  });

  test('分栏随宽度递减：三栏、两栏、图占整行；窄屏下占比改进图例', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1500 });
    await page.goto('/view/index-levels?index=399989.SZ');
    const body = page.locator('.holdings-body');

    expect(await countGridTracks(page, body)).toBe(3);
    await expect(body).toHaveAttribute('data-callouts', 'true');
    expect(await page.locator('.holdings-legend .pct').first().isVisible()).toBe(false);

    await page.setViewportSize({ width: 1280, height: 1500 });
    expect(await countGridTracks(page, body)).toBe(2);
    await expect(body).toHaveAttribute('data-callouts', 'true');

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await countGridTracks(page, body)).toBe(1);
    await expect(body).toHaveAttribute('data-callouts', 'false');
    await expect(page.locator('.holdings-legend .pct').first()).toBeVisible();

    // 整页不被撑宽
    const content = page.locator('.research-content');
    expect(await content.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  for (const [code, name] of [
    ['USDCNH.OTH', '美元兑人民币'],
    ['HSI.HI', '恒生指数'],
    ['HSHCI.HI', '恒生医疗'],
    ['SPX.OTH', '标普500'],
  ]) {
    test(`${name}：不在持仓名单里，不为它请求持仓表，也不渲染该区块`, async ({ page }) => {
      // 接口对这只指数给的是错误：只要发了请求就会冒出错误态
      await page.goto(`/view/index-levels?index=${code}`);
      await page.waitForLoadState('load');
      // 区块首次读取不占位：要等够了时间才能断言「确实没出」
      await page.waitForTimeout(1500);

      await expect(page.locator('h1')).toContainText(name);
      await expect(page.locator('section[aria-label="前十大持仓"]')).toHaveCount(0);
      expect(requestedCodes).toEqual([]);
    });
  }

  test('名单里的指数表里还没有行时：请求过一次，不出区块', async ({ page }) => {
    await page.goto('/view/index-levels?index=000905.SH');
    await page.waitForLoadState('load');
    await page.waitForTimeout(1500);

    expect(requestedCodes).toEqual(['000905.SH']);
    await expect(page.locator('section[aria-label="前十大持仓"]')).toHaveCount(0);
  });

  test('宽屏但名称很长、三栏放不下时让位成两栏：图例折到图下方，外侧标签照画', async ({ page }) => {
    const longNames = MEDICAL_HOLDINGS_ROWS.map((row, index) =>
      index === 0 ? { ...row, security_name: '中国国际航空股份' } : row
    );
    await page.route('**/rest/v1/index_top_holdings*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(longNames) })
    );
    await page.setViewportSize({ width: 1420, height: 1500 });
    await page.goto('/view/index-levels?index=399989.SZ');

    const body = page.locator('.holdings-body');
    await expect(body).toHaveClass(/is-squeezed/);
    expect(await countGridTracks(page, body)).toBe(2);
    await expect(body).toHaveAttribute('data-callouts', 'true');
    await expect(page.locator('section[aria-label="前十大持仓"] .holdings-callout')).toHaveCount(11);
    // 占比在外侧标签上，图例不重复显示
    await expect(body.locator('.holdings-legend li').first().locator('.pct')).toBeHidden();
    await expect(page.locator('.holdings-callout .callout').first()).toHaveText('中国国际航空股份');
    // 名称不伸出图外
    const fits = await page.locator('.holdings-chart').evaluate((host) => {
      const svg = host.querySelector('svg') as SVGSVGElement;
      const box = svg.getBoundingClientRect();
      return Array.from(svg.querySelectorAll('.callout')).every((node) => {
        const rect = node.getBoundingClientRect();
        return rect.right <= box.right + 0.5 && rect.left >= box.left - 0.5;
      });
    });
    expect(fits).toBe(true);
  });

  test('表读取出错时只在区块里给出重试，重试成功后恢复', async ({ page }) => {
    let broken = true;
    await page.route('**/rest/v1/index_top_holdings*', async (route) => {
      if (broken) {
        await route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' });
        return;
      }
      await route.fallback();
    });
    await page.goto('/view/index-levels?index=399989.SZ');

    const block = page.locator('section[aria-label="前十大持仓"]');
    await expect(block).toContainText('持仓暂时无法读取');
    await expect(page.locator('section[aria-label="前十大持仓"] .chart-retry')).toBeVisible();

    broken = false;
    await block.locator('.chart-retry').click();
    await expect(block.locator('.holdings-ring .slice')).toHaveCount(11);
  });
});

/** 窄屏下侧栏默认收起、点开后盖在内容上，内容的宽度前后不变。 */
test.describe('投研外壳 · 窄屏侧栏', () => {
  test('手机宽度：默认收起，点开后带遮罩，点遮罩收起', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/view/index-levels');

    const rail = page.locator('.research-rail');
    const content = page.locator('.research-content');
    const toggle = page.locator('.research-rail-toggle');
    await expect.poll(() => rail.evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(56);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.rail-backdrop')).toHaveCount(0);
    const widthBefore = await content.evaluate(el => el.clientWidth);

    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => rail.evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(216);
    await expect(page.locator('.rail-backdrop')).toBeVisible();
    expect(await content.evaluate(el => el.clientWidth)).toBe(widthBefore);
    // 盖在内容上时：按对话框对待，焦点进了侧栏（落在关闭按钮上），内容对读屏隐藏
    await expect(rail).toHaveAttribute('aria-modal', 'true');
    await expect(page.locator('.research-rail-close')).toBeFocused();
    await expect(page.locator('.research-stage')).toHaveAttribute('aria-hidden', 'true');
    // Tab 在侧栏里循环：从关闭按钮一路按到最后一项再往后，回到关闭按钮
    for (let step = 0; step < 5; step += 1) await page.keyboard.press('Tab');
    await expect(page.locator('.research-rail-close')).toBeFocused();
    // 按关闭按钮收起，焦点回到折叠按钮
    await page.keyboard.press('Enter');
    await expect.poll(() => rail.evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(56);
    await expect(page.locator('.rail-backdrop')).toHaveCount(0);
    await expect(toggle).toBeFocused();

    // 再点开一次，点遮罩露在侧栏右侧的部分收起
    await toggle.click();
    await expect(page.locator('.rail-backdrop')).toBeVisible();

    await page.locator('.rail-backdrop').click({ position: { x: 280, y: 600 } });
    await expect.poll(() => rail.evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(56);
    await expect(page.locator('.rail-backdrop')).toHaveCount(0);
    await expect(page.locator('.research-stage')).not.toHaveAttribute('aria-hidden');

    // 页头上下排：指数名在上，跟踪指数选择器独占一行
    const title = page.locator('.index-levels h1');
    const picker = page.locator('.index-select');
    expect((await picker.boundingBox())!.y).toBeGreaterThan((await title.boundingBox())!.y + (await title.boundingBox())!.height);
  });

  test('宽屏默认展开，可手动收起', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/view/index-levels');

    const rail = page.locator('.research-rail');
    await expect.poll(() => rail.evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(216);
    await page.locator('.research-rail-toggle').click();
    await expect(rail).toHaveClass(/is-collapsed/);
    await expect.poll(() => rail.evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(56);
    await expect(page.locator('.rail-backdrop')).toHaveCount(0);
  });
});
