import { expect, test } from '@playwright/test';

test.describe('术语扫盲两级页面', () => {
  test('从侧栏进入一级目录，点击术语进入二级图解，联动四象限并可返回', async ({
    page,
  }) => {
    await page.goto('/view/sunburst');

    const glossaryNav = page.getByRole('link', {
      name: '术语扫盲',
      exact: true,
    });
    await expect(glossaryNav).toBeVisible();
    await glossaryNav.click();

    await expect(page).toHaveURL(/\/view\/glossary$/);
    await expect(
      page.getByRole('heading', { name: /术语扫盲/ })
    ).toBeVisible();

    const termCard = page.getByRole('link', { name: /周\/月环比与环比二阶导/ });
    await expect(termCard).toBeVisible();
    await termCard.click();

    await expect(page).toHaveURL(/\/view\/glossary\/second-derivative$/);
    await expect(
      page.getByRole('heading', { name: /环比看车速/ })
    ).toBeVisible();
    await expect(glossaryNav).toHaveAttribute('aria-current', 'page');

    // 默认停在跌幅收窄（-8% -> -3%，二阶导 +5.0%）
    await expect(page.getByTestId('second-derivative-value')).toHaveText(
      '+5.0%'
    );
    await expect(page.getByTestId('second-derivative-score')).toHaveText(
      '43 分'
    );

    // 点击二维相平面中的「加速上涨」象限，校验二阶导与分数联动更新
    await page.locator('[data-quadrant="up-acc"]').click();
    await expect(page.getByTestId('second-derivative-value')).toHaveText(
      '+3.0%'
    );
    await expect(page.getByTestId('second-derivative-score')).toHaveText(
      '91 分'
    );

    // 点击「返回术语扫盲」回到一级目录
    await page.getByRole('link', { name: '返回术语扫盲' }).click();
    await expect(page).toHaveURL(/\/view\/glossary$/);
    await expect(termCard).toBeVisible();
  });

  test('手机端访问一、二级页面均无横向溢出', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto('/view/glossary');
    const listOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(listOverflow).toBe(false);

    await page.goto('/view/glossary/second-derivative');
    const detailOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(detailOverflow).toBe(false);
  });
});
