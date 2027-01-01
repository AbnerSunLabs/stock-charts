import { expect, test } from '@playwright/test';

test.describe('宏观经济观察看板', () => {
  test('从侧栏进入经济观察，展示 7 张核心图表且交互正常', async ({ page }) => {
    await page.goto('/view/sunburst');

    const economyNav = page.getByRole('link', {
      name: '经济观察',
      exact: true,
    });
    await expect(economyNav).toBeVisible();
    await economyNav.click();

    await expect(page).toHaveURL(/\/view\/economy$/);
    await expect(economyNav).toHaveAttribute('aria-current', 'page');

    // 校验四层宏观传导链分组标题按方案 A 顺序展示
    const expectedLayers = [
      '资金价格 · 利率与外部约束',
      '货币与信用 · 钱活不活、谁在借钱',
      '实体需求 · 钱有没有变成支出',
      '就业与预期 · 周期的落脚点',
    ];
    const layerHeadings = page.locator('h2.eco-layer-title');
    await expect(layerHeadings).toHaveCount(expectedLayers.length);
    for (let i = 0; i < expectedLayers.length; i += 1) {
      await expect(layerHeadings.nth(i)).toHaveText(expectedLayers[i]);
    }

    // 校验 7 张核心图表按方案 A 四层传导链顺序渲染
    const expectedTitles = [
      '中 / 美 / 日 10 年期国债收益率',
      '中美 10 年期国债收益率差',
      'M1 与 M2 同比及剪刀差',
      '政府、非金融企业与居民部门社融增量',
      '中国固定资产投资累计同比',
      '中国社会消费品零售总额当月同比',
      '全球主要经济体青年失业率',
    ];
    const cards = page.locator('section.eco-surface');
    await expect(cards).toHaveCount(expectedTitles.length);
    for (let i = 0; i < expectedTitles.length; i += 1) {
      await expect(cards.nth(i)).toHaveAttribute('aria-label', expectedTitles[i]);
    }

    // 校验顶部快捷锚点跳转（社融与 M1/M2 剪刀差）
    await page.getByRole('link', { name: '社融分部门增量', exact: true }).click();
    await expect(page).toHaveURL(/#tsfHeading$/);

    await page.getByRole('link', { name: 'M1 与 M2 剪刀差', exact: true }).click();
    await expect(page).toHaveURL(/#m1m2Heading$/);
    const m1m2Card = page.getByRole('region', { name: 'M1 与 M2 同比及剪刀差' });
    await expect(m1m2Card.getByText('-2.9 个百分点')).toBeVisible();
    await expect(m1m2Card.locator('.recharts-line')).toHaveCount(2);
    await expect(m1m2Card.locator('.recharts-area')).toHaveCount(1);
    await expect(
      m1m2Card.locator('.recharts-cartesian-axis-tick-value', { hasText: '2015-' }).first()
    ).toBeVisible();

    // 校验 M1/M2 时间筛选、图例开关与恢复、导出标记、Tooltip 无障碍属性与 PNG 下载
    const m1m2OneYear = m1m2Card.getByRole('button', { name: '1 年' });
    await m1m2OneYear.click();
    await expect(m1m2OneYear).toHaveAttribute('aria-pressed', 'true');
    await expect(
      m1m2Card.locator('.recharts-cartesian-axis-tick-value', { hasText: '2015-' })
    ).toHaveCount(0);

    const scissorsLegend = m1m2Card.getByRole('button', { name: 'M1 − M2 剪刀差' });
    await expect(scissorsLegend).not.toHaveAttribute('data-export-ignore', 'true');
    await scissorsLegend.click();
    await expect(scissorsLegend).toHaveAttribute('aria-pressed', 'false');
    await expect(scissorsLegend).toHaveAttribute('data-export-ignore', 'true');
    await expect(m1m2Card.locator('.recharts-area')).toHaveCount(0);
    await scissorsLegend.click();
    await expect(scissorsLegend).toHaveAttribute('aria-pressed', 'true');
    await expect(scissorsLegend).not.toHaveAttribute('data-export-ignore', 'true');
    await expect(m1m2Card.locator('.recharts-area')).toHaveCount(1);

    // 悬浮图表验证自定义 Tooltip 具备读屏播报属性
    const m1m2Surface = m1m2Card.locator('.recharts-surface').first();
    const box = await m1m2Surface.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);
    const liveTooltip = m1m2Card.locator('.eco-tooltip[role="status"][aria-live="polite"]');
    await expect(liveTooltip).toBeVisible();

    const m1m2DownloadPromise = page.waitForEvent('download');
    await m1m2Card.getByRole('button', { name: '下载M1 与 M2 同比及剪刀差图片' }).click();
    const m1m2Download = await m1m2DownloadPromise;
    expect(m1m2Download.suggestedFilename()).toMatch(/\.png$/);

    // 校验时间范围切换与图例开关对图表渲染的真实生效
    const bondCard = page.getByRole('region', { name: '中 / 美 / 日 10 年期国债收益率' });
    await expect(bondCard.locator('.recharts-line')).toHaveCount(3);
    await expect(bondCard.locator('.recharts-cartesian-axis-tick-value', { hasText: '2019-' }).first()).toBeVisible();

    const oneYearBtn = bondCard.getByRole('button', { name: '1 年' });
    await oneYearBtn.click();
    await expect(oneYearBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(bondCard.locator('.recharts-cartesian-axis-tick-value', { hasText: '2019-' })).toHaveCount(0);

    const jpLegendBtn = bondCard.getByRole('button', { name: '日本 10Y' });
    await expect(jpLegendBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(jpLegendBtn).not.toHaveAttribute('data-export-ignore', 'true');
    await jpLegendBtn.click();
    await expect(jpLegendBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(jpLegendBtn).toHaveAttribute('data-export-ignore', 'true');
    await expect(bondCard.locator('.recharts-line')).toHaveCount(2);

    // 校验下载 PNG 能触发有效图片下载（且图例保留在导出区域内）
    const downloadPromise = page.waitForEvent('download');
    await bondCard.getByRole('button', { name: '下载中 / 美 / 日 10 年期国债收益率图片' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.png$/);

    // 校验看板说明展开/收起
    const notesToggle = bondCard.getByRole('button', { name: /看板说明/ });
    await expect(notesToggle).toHaveAttribute('aria-expanded', 'false');
    await notesToggle.click();
    await expect(notesToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(bondCard.getByText(/10 年期国债收益率与国债价格呈反向关系/)).toBeVisible();

    // 校验第 7 张：全球主要经济体青年失业率（快捷跳转、图例开关与时间筛选）
    await page.getByRole('link', { name: '全球青年失业率', exact: true }).click();
    await expect(page).toHaveURL(/#youthUnemploymentHeading$/);
    const youthCard = page.getByRole('region', { name: '全球主要经济体青年失业率' });
    await expect(youthCard.locator('.recharts-line')).toHaveCount(6);
    const jpYouthBtn = youthCard.getByRole('button', { name: '日本' });
    await jpYouthBtn.click();
    await expect(jpYouthBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(youthCard.locator('.recharts-line')).toHaveCount(5);
    await youthCard.getByRole('button', { name: '1 年' }).click();
    await expect(youthCard.getByRole('button', { name: '1 年' })).toHaveAttribute('aria-pressed', 'true');
  });
});
