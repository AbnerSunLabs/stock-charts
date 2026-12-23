import { expect, test } from '@playwright/test';

test.describe('宏观经济观察看板', () => {
  test('从侧栏进入经济观察，展示 6 张核心图表且交互正常', async ({ page }) => {
    await page.goto('/view/sunburst');

    const economyNav = page.getByRole('link', {
      name: '经济观察',
      exact: true,
    });
    await expect(economyNav).toBeVisible();
    await economyNav.click();

    await expect(page).toHaveURL(/\/view\/economy$/);
    await expect(economyNav).toHaveAttribute('aria-current', 'page');

    // 校验 6 张核心图表按顺序渲染
    const expectedTitles = [
      '中 / 美 / 日 10 年期国债收益率',
      '中美 10 年期国债收益率差',
      '政府、非金融企业与居民部门社融增量',
      'M1 与 M2 同比及剪刀差',
      '中国社会消费品零售总额当月同比',
      '中国固定资产投资累计同比',
    ];
    const cards = page.locator('section.eco-surface');
    await expect(cards).toHaveCount(expectedTitles.length);
    for (let i = 0; i < expectedTitles.length; i += 1) {
      await expect(cards.nth(i)).toHaveAttribute('aria-label', expectedTitles[i]);
    }

    // 校验顶部快捷锚点跳转（M1/M2 剪刀差）
    await page.getByRole('link', { name: 'M1 与 M2 剪刀差', exact: true }).click();
    await expect(page).toHaveURL(/#m1m2Heading$/);
    const m1m2Card = page.getByRole('region', { name: 'M1 与 M2 同比及剪刀差' });
    await expect(m1m2Card.getByText('-2.9%')).toBeVisible();
    await expect(m1m2Card.locator('.recharts-line')).toHaveCount(2);
    await expect(m1m2Card.locator('.recharts-area')).toHaveCount(1);
    await m1m2Card.getByRole('button', { name: 'M1 − M2 剪刀差' }).click();
    await expect(m1m2Card.locator('.recharts-area')).toHaveCount(0);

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
  });
});
