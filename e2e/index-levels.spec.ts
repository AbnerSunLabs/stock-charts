import { expect, test } from '@playwright/test';

/** 拦截指数与关联基金数据接口，确保最新日期展示不依赖外部或占位环境。 */
async function mockLinkedFundSeries(
  page: import('@playwright/test').Page,
  dates: { index: string; etf: string; fund: string }
): Promise<void> {
  await page.route('**/rest/v1/index_daily_metrics*', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { trade_date: '2026-12-01', close: 1300, pe_ttm: 25, updated_at: '2026-12-01T08:00:00Z' },
        { trade_date: dates.index, close: 1350, pe_ttm: 26, updated_at: `${dates.index}T08:00:00Z` },
      ]),
    })
  );
  await page.route('**/rest/v1/etf_daily*', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { trade_date: '2026-12-01', close: 0.9, updated_at: '2026-12-01T08:00:00Z' },
        { trade_date: dates.etf, close: 0.95, updated_at: `${dates.etf}T08:00:00Z` },
      ]),
    })
  );
  await page.route('**/rest/v1/fund_nav_daily*', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { nav_date: '2026-12-01', unit_nav: 0.85 },
        { nav_date: dates.fund, unit_nav: 0.88 },
      ]),
    })
  );
}

/** 关联标的折线布局：ETF 与场外基金齐全时一行两列，窄屏折回单列。 */
test.describe('指数点位跟踪 · 关联标的布局', () => {
  test('中证传媒：两张折线一行两列并在窄屏折回单列', async ({ page }) => {
    await mockLinkedFundSeries(page, {
      index: '2026-12-23',
      etf: '2026-12-23',
      fund: '2026-12-22',
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/view/index-levels?index=399971.SZ');

    const row = page.locator('.fund-grid');
    await expect(row).toBeVisible();
    await expect(row.locator(':scope > article')).toHaveCount(2);
    // 名称互为子串，改用代码断言各自在列
    await expect(row.getByText('512980')).toBeVisible();
    await expect(row.getByText('004752')).toBeVisible();
    await expect(row.getByText('数据截至 2026/12/23')).toBeVisible();
    await expect(row.getByText('数据截至 2026/12/22')).toBeVisible();
    await expect(row.getByText(/成立于/)).toHaveCount(0);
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
    await mockLinkedFundSeries(page, {
      index: '2026-12-23',
      etf: '2026-12-23',
      fund: '2026-12-21',
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/view/index-levels?index=399975.SZ');

    const row = page.locator('.fund-grid');
    await expect(row).toBeVisible();
    await expect(row.locator(':scope > article')).toHaveCount(2);
    await expect(row.getByText('512880')).toBeVisible();
    await expect(row.getByText('502010')).toBeVisible();
    await expect(row.getByText('数据截至 2026/12/23')).toBeVisible();
    await expect(row.getByText('数据截至 2026/12/21')).toBeVisible();
    await expect(row.getByText(/成立于/)).toHaveCount(0);
    const fund = row.getByRole('link', { name: '易方达中证全指证券公司指数(LOF)A' });
    await expect(fund).toBeVisible();
    await expect(fund).toHaveAttribute('href', 'https://qieman.com/longwin/funds/502010?prodCode=LONG_WIN');
    expect(await countGridTracks(page, row)).toBe(2);

    // 即使左右基金名称长短悬殊（证券ETF vs 易方达…LOF），两张折线顶边在双列窄窗口下仍严格水平对齐
    await page.setViewportSize({ width: 820, height: 900 });
    const [leftChartTop, rightChartTop] = await row
      .locator('.chart-host')
      .evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().top)));
    expect(leftChartTop).toBe(rightChartTop);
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

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** 持仓区块里环形图、图例、「结构观察」卡片各自在页面上的位置。 */
async function holdingsBoxes(page: import('@playwright/test').Page): Promise<Record<'body' | 'chart' | 'legend' | 'card', Box>> {
  return page.locator('.holdings-body').evaluate((node) => {
    const toBox = (element: Element): Box => {
      const box = element.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
    };
    const part = (selector: string): Box => toBox(node.querySelector(selector) as Element);
    return {
      body: toBox(node),
      chart: part('.holdings-chart'),
      legend: part('.holdings-legend'),
      card: part('.holdings-card'),
    };
  });
}

/** 两块竖向有重叠，也就是排在同一行。 */
function sameRow(a: Box, b: Box): boolean {
  return a.top < b.bottom - 1 && b.top < a.bottom - 1;
}

/** 中证医疗 2026-12-03 的十大权重，列名与共享表 index_top_holdings 一致。 */
const MEDICAL_HOLDINGS_ROWS = [
  ['603259', '药明康德', 14.04, '医药'],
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

  test('排布跟着可用宽度走：三栏、两栏、图占整行、手机单列', async ({ page }) => {
    await page.setViewportSize({ width: 1700, height: 1500 });
    await page.goto('/view/index-levels?index=399989.SZ');
    const body = page.locator('.holdings-body');

    // 够宽：环形图 | 图例 | 结构观察。三块在同一行，左右顺序是图、图例、卡片
    await expect(body).toHaveAttribute('data-layout', 'three');
    await expect(body).toHaveAttribute('data-callouts', 'true');
    await expect(page.locator('section[aria-label="前十大持仓"] .holdings-callout')).toHaveCount(11);
    // 占比在外侧标签上，图例不重复显示
    await expect(page.locator('.holdings-legend .pct').first()).toBeHidden();
    for (const width of [1700, 1440]) {
      await page.setViewportSize({ width, height: 1500 });
      await expect(body).toHaveAttribute('data-layout', 'three');
      const boxes = await holdingsBoxes(page);
      expect(sameRow(boxes.chart, boxes.legend)).toBe(true);
      expect(sameRow(boxes.legend, boxes.card)).toBe(true);
      expect(boxes.chart.right).toBeLessThanOrEqual(boxes.legend.left + 0.5);
      expect(boxes.legend.right).toBeLessThanOrEqual(boxes.card.left + 0.5);
      // 整块就是这一行的高度，下面没有多出来的第二行
      expect(boxes.body.bottom - boxes.body.top).toBeLessThan(440);
    }

    // 窄一些：两栏。图在左、卡片在右，图例折到图下方；外侧标签照画
    await page.setViewportSize({ width: 1300, height: 1500 });
    await expect(body).toHaveAttribute('data-layout', 'two');
    await expect(body).toHaveAttribute('data-callouts', 'true');
    let boxes = await holdingsBoxes(page);
    expect(sameRow(boxes.chart, boxes.card)).toBe(true);
    expect(boxes.card.left).toBeGreaterThanOrEqual(boxes.chart.right - 0.5);
    expect(boxes.legend.top).toBeGreaterThanOrEqual(boxes.chart.bottom - 1);
    expect(boxes.legend.right).toBeLessThanOrEqual(boxes.chart.right + 0.5);

    // 再窄：两栏里图放不下外侧标签，图占整行，卡片和图例并排在下
    for (const width of [1024, 721]) {
      await page.setViewportSize({ width, height: 1500 });
      await expect(body).toHaveAttribute('data-layout', 'stacked');
      boxes = await holdingsBoxes(page);
      expect(Math.abs(boxes.chart.right - boxes.body.right)).toBeLessThan(1);
      expect(boxes.card.top).toBeGreaterThanOrEqual(boxes.chart.bottom - 1);
      expect(boxes.legend.top).toBeGreaterThanOrEqual(boxes.chart.bottom - 1);
      expect(boxes.card.right).toBeLessThanOrEqual(boxes.legend.left + 0.5);
    }

    // 手机宽度：单列，图、图例、卡片上下排；窄屏没有外侧标签，占比改由图例给出
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await countGridTracks(page, body)).toBe(1);
    await expect(body).toHaveAttribute('data-callouts', 'false');
    await expect(page.locator('.holdings-legend .pct').first()).toBeVisible();
    boxes = await holdingsBoxes(page);
    expect(boxes.legend.top).toBeGreaterThanOrEqual(boxes.chart.bottom - 1);
    expect(boxes.card.top).toBeGreaterThanOrEqual(boxes.legend.bottom - 1);

    // 整页不被撑宽
    const content = page.locator('.research-content');
    expect(await content.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  test('名称很长时，窗口宽度跨过 1250px 外侧标签也不会消失：两栏放不下就让图占整行', async ({ page }) => {
    const longNames = MEDICAL_HOLDINGS_ROWS.map((row, index) =>
      index === 0 ? { ...row, security_name: '中国国际航空股份' } : row
    );
    await page.route('**/rest/v1/index_top_holdings*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(longNames) })
    );
    await page.goto('/view/index-levels?index=399989.SZ');
    const body = page.locator('.holdings-body');

    // 两栏里图放得下外侧标签就用两栏；窄到放不下（哪怕只差 1px）就让图占整行。两种排布下外侧标签都在，
    // 不会因为窗口宽度变了就消失。宽度从宽到窄逐个试，每一步都要求排布真的换过去
    for (const [width, layout] of [
      [1300, 'two'],
      [1250, 'stacked'],
      [1249, 'stacked'],
    ] as const) {
      await page.setViewportSize({ width, height: 1500 });
      await expect(body).toHaveAttribute('data-layout', layout);
      await expect(body).toHaveAttribute('data-callouts', 'true');
      await expect(page.locator('section[aria-label="前十大持仓"] .holdings-callout')).toHaveCount(11);
    }
  });

  for (const [code, name] of [
    ['USDCNH.OTH', '美元兑人民币'],
    ['HSI.HI', '恒生指数'],
    ['HSHCI.HI', '恒生医疗'],
    ['SPX.OTH', '标普500'],
    ['399006.SZ', '创业板指'],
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
    await expect(body).toHaveAttribute('data-layout', 'two');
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

  test('提示卡：悬停后移开，再把窗口缩窄，看不见的提示卡不会把页面撑宽', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1500 });
    await page.goto('/view/index-levels?index=399989.SZ');
    const ring = page.locator('section[aria-label="前十大持仓"] .holdings-ring');
    await expect(ring.locator('.slice')).toHaveCount(11);
    const tip = page.locator('.holdings-tip');

    await ring.locator('.slice[data-key="2"]').hover();
    await expect(tip).toHaveAttribute('data-show', 'true');
    // 移到圆心：提示卡收起，淡完把位置清掉
    const ringBox = (await ring.boundingBox())!;
    await page.mouse.move(ringBox.x + ringBox.width / 2, ringBox.y + ringBox.height / 2);
    await expect(tip).toHaveAttribute('data-show', 'false');
    await expect.poll(() => tip.evaluate(el => el.style.transform)).toBe('');

    await page.setViewportSize({ width: 390, height: 844 });
    const content = page.locator('.research-content');
    expect(await content.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  test('提示卡：键盘聚焦着一个扇区，鼠标去悬停别的扇区再移开，提示卡回到聚焦的扇区；图变宽也跟着扇区走', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1500 });
    await page.goto('/view/index-levels?index=399989.SZ');
    const block = page.locator('section[aria-label="前十大持仓"]');
    const ring = block.locator('.holdings-ring');
    await expect(ring.locator('.slice')).toHaveCount(11);
    const tip = block.locator('.holdings-tip');

    await ring.locator('.slice[data-key="1"]').focus();
    await expect(tip).toContainText('药明康德');
    const resting = await tip.evaluate(el => el.style.transform);

    await ring.locator('.slice[data-key="2"]').hover();
    await expect(tip).toContainText('迈瑞医疗');
    const hoveredAt = await tip.evaluate(el => el.style.transform);
    expect(hoveredAt).not.toBe(resting);

    const ringBox = (await ring.boundingBox())!;
    await page.mouse.move(ringBox.x + ringBox.width / 2, ringBox.y + ringBox.height / 2);
    await expect(tip).toContainText('药明康德');
    expect(await tip.evaluate(el => el.style.transform)).toBe(resting);

    // 焦点不动，窗口变宽、图跟着变宽：提示卡挪到扇区的新位置
    await page.setViewportSize({ width: 1600, height: 1500 });
    await expect(block.locator('.holdings-body')).toHaveAttribute('data-layout', 'three');
    await expect(tip).toContainText('药明康德');
    await expect.poll(() => tip.evaluate(el => el.style.transform)).not.toBe(resting);
  });

  test('扇区之间留得出缝：相邻扇区量得出分隔，0.1% 的窄扇区点得到，「其他」聚焦时也盖不住它', async ({ page }) => {
    const thin = MEDICAL_HOLDINGS_ROWS.map((row, index) =>
      index < 5 ? row : { ...row, weight_pct: 0.1, precise_weight: 0.1 }
    );
    await page.route('**/rest/v1/index_top_holdings*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(thin) })
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/view/index-levels?index=399989.SZ');
    const ring = page.locator('section[aria-label="前十大持仓"] .holdings-ring');
    await expect(ring.locator('.slice')).toHaveCount(11);
    await ring.scrollIntoViewIfNeeded();

    // 相邻扇区之间都量得出一条缝：后一个的起点在前一个的终点之后，度数大于 0。
    // 宽扇区之间在外沿上约 2.5px；窄扇区的缝跟着弧长收窄，之间约 0.26px
    const seams = await ring.evaluate((svg) => {
      const viewBox = (svg as SVGSVGElement).viewBox.baseVal;
      const center = [viewBox.width / 2, viewBox.height / 2];
      const angle = (x: number, y: number) => {
        const value = Math.atan2(x - center[0], -(y - center[1]));
        return value < -1e-6 ? value + Math.PI * 2 : value;
      };
      const spans = Array.from(svg.querySelectorAll('.slice')).map((node) => {
        const numbers = (node.getAttribute('d') ?? '').match(/-?[\d.]+/g)!.map(Number);
        return {
          key: node.getAttribute('data-key') ?? '',
          radius: Math.hypot(numbers[0] - center[0], numbers[1] - center[1]),
          start: angle(numbers[0], numbers[1]),
          end: angle(numbers[7], numbers[8]),
        };
      });
      return spans.slice(1).map((item, index) => ({
        pair: `${spans[index].key}→${item.key}`,
        px: item.radius * Math.sin(item.start - spans[index].end),
      }));
    });
    expect(seams).toHaveLength(10);
    seams.forEach((seam) => expect(seam.px).toBeGreaterThan(0.2));
    for (const pair of ['1→2', '2→3', '3→4', '4→5']) {
      expect(seams.find((seam) => seam.pair === pair)?.px).toBeCloseTo(2.5, 1);
    }
    for (const pair of ['6→7', '7→8', '8→9', '9→10']) {
      expect(seams.find((seam) => seam.pair === pair)?.px).toBeCloseTo(0.26, 1);
    }

    /** 第十个扇区：沿它的中线、从内沿到外沿取三个位置，返回每个位置最上面画的是哪个扇区。 */
    const sampleHits = () =>
      ring.evaluate((svg) => {
        const path = svg.querySelector('.slice[data-key="10"]') as SVGPathElement;
        // 路径是 M x0 y0 A … x1 y1 L x2 y2 A … x3 y3 Z：四个角点依次是第 1、2、8、9、10、11、17、18 个数
        const numbers = (path.getAttribute('d') ?? '').match(/-?[\d.]+/g)!.map(Number);
        const [x0, y0, x1, y1, x2, y2, x3, y3] = [
          numbers[0], numbers[1], numbers[7], numbers[8], numbers[9], numbers[10], numbers[16], numbers[17],
        ];
        const outerX = (x0 + x1) / 2;
        const outerY = (y0 + y1) / 2;
        const innerX = (x3 + x2) / 2;
        const innerY = (y3 + y2) / 2;
        const box = svg.getBoundingClientRect();
        const scale = box.width / (svg as SVGSVGElement).viewBox.baseVal.width;
        return [0.25, 0.5, 0.75].map((share) => {
          const x = box.left + (innerX + (outerX - innerX) * share) * scale;
          const y = box.top + (innerY + (outerY - innerY) * share) * scale;
          const hit = document.elementFromPoint(x, y);
          return hit?.getAttribute('data-key') ?? hit?.tagName.toLowerCase() ?? 'nothing';
        });
      });

    expect(await sampleHits()).toEqual(['10', '10', '10']);

    // 键盘焦点落在后画的「其他」上：它的聚焦描边开了，也只画在它自己让出的缝里，盖不住这一条
    const other = ring.locator('.slice[data-key="other"]');
    await page.keyboard.press('Tab');
    await other.focus();
    expect(await other.evaluate((node) => getComputedStyle(node).stroke)).toBe('rgb(48, 51, 75)');
    expect(await sampleHits()).toEqual(['10', '10', '10']);
  });

  test('最窄的屏幕（320px）：整页不横向滚动，时间范围控件放得下，长行业名在提示卡里换行', async ({ page }) => {
    const longIndustry = MEDICAL_HOLDINGS_ROWS.map((row, index) =>
      index === 0 ? { ...row, industry_name: '计算机、通信和其他电子设备制造业' } : row
    );
    await page.route('**/rest/v1/index_top_holdings*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(longIndustry) })
    );
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/view/index-levels?index=399989.SZ');
    const content = page.locator('.research-content');
    const fitsPage = () => content.evaluate(el => el.scrollWidth <= el.clientWidth);

    expect(await fitsPage()).toBe(true);
    const tabs = (await page.locator('.index-levels .tabs').boundingBox())!;
    expect(tabs.x + tabs.width).toBeLessThanOrEqual(320);
    // 三段按钮的文案都收在各自的按钮里
    for (const tab of await page.locator('.index-levels .tab').all()) {
      expect(await tab.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }

    const block = page.locator('section[aria-label="前十大持仓"]');
    await block.locator('.holdings-ring .slice[data-key="1"]').scrollIntoViewIfNeeded();
    await block.locator('.holdings-ring .slice[data-key="1"]').focus();
    const tip = block.locator('.holdings-tip');
    await expect(tip).toContainText('计算机、通信和其他电子设备制造业');
    // 提示卡收在图里，文字不超出白底
    expect(
      await tip.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const host = el.parentElement!.getBoundingClientRect();
        return el.scrollWidth <= el.clientWidth && box.right <= host.right + 0.5 && box.left >= host.left - 0.5;
      })
    ).toBe(true);
    // 提示卡对着聚焦的那个扇区：上下居中在扇区中心附近。
    // 这么窄的时候图比它的视口框小，浏览器等比缩小、上下留白，这段留白也要算进去
    const offset = await block.evaluate((node) => {
      const tipBox = node.querySelector('.holdings-tip')!.getBoundingClientRect();
      const slice = node.querySelector('.slice[data-key="1"]')!.getBoundingClientRect();
      return Math.abs((tipBox.top + tipBox.bottom) / 2 - (slice.top + slice.bottom) / 2);
    });
    expect(offset).toBeLessThan(12);
    expect(await fitsPage()).toBe(true);
  });

  test('提示卡还显示着的时候把窗口缩到手机宽度：提示卡收在图里，页面不被撑宽', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1500 });
    await page.goto('/view/index-levels?index=399989.SZ');
    const ring = page.locator('section[aria-label="前十大持仓"] .holdings-ring');
    await expect(ring.locator('.slice')).toHaveCount(11);
    await ring.locator('.slice[data-key="2"]').hover();
    const tip = page.locator('.holdings-tip');
    await expect(tip).toHaveAttribute('data-show', 'true');

    // 鼠标不动，窗口缩窄：提示卡记下的还是宽屏时的坐标
    await page.setViewportSize({ width: 390, height: 844 });
    const content = page.locator('.research-content');
    await expect.poll(() => content.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    // 提示卡如果还显示着，整个在图里
    const inside = await tip.evaluate((el) => {
      if (el.getAttribute('data-show') !== 'true') return true;
      const box = el.getBoundingClientRect();
      const host = el.parentElement!.getBoundingClientRect();
      return box.right <= host.right + 0.5 && box.left >= host.left - 0.5;
    });
    expect(inside).toBe(true);
  });
});

/** 窄屏下侧栏改为顶部抽屉入口（收起态滑出视口不占宽度），点开后盖在内容上，内容宽度前后不变。 */
test.describe('投研外壳 · 窄屏侧栏', () => {
  test('手机宽度：默认收起不占内容宽度，点开后带遮罩，点遮罩收起', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/view/index-levels');

    const rail = page.locator('.research-rail');
    const content = page.locator('.research-content');
    const toggle = page.locator('.research-rail-toggle');
    await expect.poll(() => rail.evaluate(el => Math.round(el.getBoundingClientRect().right))).toBeLessThanOrEqual(0);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.rail-backdrop')).toHaveCount(0);
    const widthBefore = await content.evaluate(el => el.clientWidth);
    expect(widthBefore).toBe(390);

    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => rail.evaluate(el => Math.round(el.getBoundingClientRect().left))).toBe(0);
    await expect.poll(() => rail.evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(224);
    await expect(page.locator('.rail-backdrop')).toBeVisible();
    expect(await content.evaluate(el => el.clientWidth)).toBe(widthBefore);
    // 盖在内容上时：按对话框对待，焦点进了侧栏（落在关闭按钮上），内容对读屏隐藏
    await expect(rail).toHaveAttribute('aria-modal', 'true');
    await expect(page.locator('.research-rail-close')).toBeFocused();
    await expect(page.locator('.research-stage')).toHaveAttribute('aria-hidden', 'true');
    // 被盖住的内容整块拿不到焦点
    await expect(page.locator('.research-stage')).toHaveAttribute('inert', '');
    // Tab 在侧栏里循环：从关闭按钮一路按到最后一项再往后，回到关闭按钮
    const railFocusables = await rail.locator('button, a[href]').count();
    for (let step = 0; step < railFocusables; step += 1) await page.keyboard.press('Tab');
    await expect(page.locator('.research-rail-close')).toBeFocused();
    // 按关闭按钮收起，焦点回到折叠按钮
    await page.keyboard.press('Enter');
    await expect.poll(() => rail.evaluate(el => Math.round(el.getBoundingClientRect().right))).toBeLessThanOrEqual(0);
    await expect(page.locator('.rail-backdrop')).toHaveCount(0);
    await expect(page.locator('.research-stage')).not.toHaveAttribute('inert');
    await expect(toggle).toBeFocused();

    // 再点开一次，点遮罩露在侧栏右侧的部分收起
    await toggle.click();
    await expect(page.locator('.rail-backdrop')).toBeVisible();

    await page.locator('.rail-backdrop').click({ position: { x: 280, y: 600 } });
    await expect.poll(() => rail.evaluate(el => Math.round(el.getBoundingClientRect().right))).toBeLessThanOrEqual(0);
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

  test('持仓的重试还没返回时打开菜单：重试失败了，焦点不会被拽出菜单', async ({ page }) => {
    let holding = false;
    let release: (() => void) | null = null;
    await page.route('**/rest/v1/index_top_holdings*', async (route) => {
      if (holding) {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      await route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/view/index-levels?index=399989.SZ');
    const block = page.locator('section[aria-label="前十大持仓"]');
    await expect(block).toContainText('持仓暂时无法读取');

    // 键盘按「重新加载」：这次请求停在半路
    holding = true;
    await block.locator('.chart-retry').focus();
    await page.keyboard.press('Enter');
    await expect(block).toContainText('正在读取持仓');
    await expect.poll(() => release !== null).toBe(true);

    // 等待期间打开菜单：焦点在关闭按钮上
    await page.locator('.research-rail-toggle').click();
    await expect(page.locator('.research-rail-close')).toBeFocused();

    // 请求回来了、又失败了：焦点还在菜单里
    release!();
    await expect(block).toContainText('持仓暂时无法读取');
    await expect(page.locator('.research-rail-close')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(page.locator('.rail-backdrop')).toHaveCount(0);
    await expect(page.locator('.research-rail-toggle')).toBeFocused();
  });

  test('指数选择器的下拉还开着时打开菜单：按一次 Esc 只关菜单，下拉不跟着关', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/view/index-levels');
    const picker = page.locator('.index-select');
    await picker.focus();
    await page.keyboard.press('Enter');
    await expect(picker).toHaveAttribute('aria-expanded', 'true');

    // 焦点回到顶栏的开关上（下拉还开着），按回车打开菜单
    await page.locator('.research-rail-toggle').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.rail-backdrop')).toBeVisible();
    await expect(page.locator('.research-rail-close')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(page.locator('.rail-backdrop')).toHaveCount(0);
    await expect(picker).toHaveAttribute('aria-expanded', 'true');

    // 再按一次才轮到下拉
    await page.locator('.index-select').focus();
    await page.keyboard.press('Escape');
    await expect(picker).toHaveAttribute('aria-expanded', 'false');
  });

  for (const width of [390, 720]) {
    test(`「E大怎么说」抽屉开着时（${width}px），点击视口左沿：点到的是抽屉，不会误触侧栏`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/view/index-levels?index=000510.SH');
      const essay = page.locator('.essay-rail');
      await page.locator('.essay-open').click();
      await expect(essay).toHaveAttribute('data-open', 'true');
      // 滑入还没结束时，左沿仍是遮罩，这时点击会把抽屉关掉。先等到面板停住。
      await page.locator('.essay-panel').evaluate(panel =>
        Promise.all(panel.getAnimations().map(animation => animation.finished)),
      );

      const point = { x: 28, y: 140 };
      // 视口左沿最上面画的是抽屉（面板或者它的遮罩），不是隐藏的侧栏
      const topmost = await page.evaluate(([x, y]) => {
        const hit = document.elementFromPoint(x, y);
        return { essay: Boolean(hit?.closest('.essay-rail')), rail: Boolean(hit?.closest('.research-rail')) };
      }, [point.x, point.y]);
      expect(topmost).toEqual({ essay: true, rail: false });

      await page.mouse.click(point.x, point.y);

      // 页面没换。面板窄于屏幕时点到的是遮罩，抽屉收起；面板铺满屏幕时点在面板上，抽屉不动
      expect(new URL(page.url()).pathname).toBe('/view/index-levels');
      await expect(essay).toHaveAttribute('data-open', width >= 720 ? 'false' : 'true');
    });
  }

  test('窗口跨过宽窄分界：焦点不会随卸载的控件丢掉', async ({ page }) => {
    await page.setViewportSize({ width: 720, height: 844 });
    await page.goto('/view/index-levels');
    await page.locator('.research-rail-toggle').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.research-rail-close')).toBeFocused();

    // 菜单开着时窗口变宽：菜单收起，关闭按钮没了，焦点交还给折叠按钮
    await page.setViewportSize({ width: 721, height: 844 });
    await expect(page.locator('.rail-backdrop')).toHaveCount(0);
    await expect(page.locator('.research-rail-toggle')).toBeFocused();

    // 宽屏切回窄屏：侧栏自动滑出视口收起
    const link = page.locator('.research-rail nav a').nth(1);
    await link.focus();
    await page.setViewportSize({ width: 720, height: 844 });
    await expect
      .poll(() => page.locator('.research-rail').evaluate(el => Math.round(el.getBoundingClientRect().right)))
      .toBeLessThanOrEqual(0);
    await expect(page.locator('.rail-backdrop')).toHaveCount(0);

    // 窄屏菜单开着、焦点在菜单项上时窗口变宽：菜单收起，菜单项还在，焦点不挪到折叠按钮上
    await page.locator('.research-rail-toggle').click();
    await expect(page.locator('.rail-backdrop')).toBeVisible();
    await link.focus();
    await page.setViewportSize({ width: 721, height: 844 });
    await expect(page.locator('.rail-backdrop')).toHaveCount(0);
    await expect(link).toBeFocused();
  });

  test('侧栏开着时页面又弹出登录窗口：Tab 和 Esc 归登录窗口，侧栏不抢', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/view/grid');
    const libraryButton = page.locator('button', { hasText: '我的策略' }).first();
    await expect(libraryButton).toBeVisible();

    await page.locator('.research-rail-toggle').click();
    await expect(page.locator('.rail-backdrop')).toBeVisible();
    // 登录窗口是侧栏打开之后才弹出来的（比如鉴权返回得晚）。盖着的内容已经点不动，
    // 对读屏也隐藏了（按角色找不到那个按钮），这里直接在按钮上触发一次点击
    await libraryButton.dispatchEvent('click');
    const login = page.getByRole('dialog', { name: '登录以查看我的策略' });
    await expect(login).toBeVisible();

    // 在登录窗口里按 Tab：焦点留在登录窗口里，不会被拉回侧栏的关闭按钮
    const loginButton = login.getByRole('button', { name: /GitHub 登录/ });
    await loginButton.focus();
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => Boolean(document.activeElement?.closest('.ant-modal')))
    ).toBe(true);
    await expect(page.locator('.research-rail-close')).not.toBeFocused();

    // 在登录窗口里按 Esc：关的是登录窗口，侧栏还开着
    await loginButton.focus();
    await page.keyboard.press('Escape');
    await expect(login).toBeHidden();
    await expect(page.locator('.rail-backdrop')).toBeVisible();
    await expect(page.locator('.research-rail')).toHaveClass(/is-mobile-open/);
  });
});
