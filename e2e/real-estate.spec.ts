import { expect, test } from '@playwright/test';

test.describe('西安楼市数据看板', () => {
  test('从侧栏进入西安楼市，未登录时展示登录引导并可弹出登录框', async ({
    page,
  }) => {
    await page.goto('/view/sunburst');

    const realEstateNav = page.getByRole('link', {
      name: '西安楼市',
      exact: true,
    });
    await expect(realEstateNav).toBeVisible();
    await realEstateNav.click();

    await expect(page).toHaveURL(/\/view\/real-estate$/);
    await expect(realEstateNav).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('登录后查看西安楼市')).toBeVisible();

    const loginBtn = page.getByRole('button', { name: '使用 GitHub 登录' });
    await expect(loginBtn).toBeVisible();
    await loginBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('手机端访问西安楼市无横向溢出', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/view/real-estate');
    await expect(page.getByText('登录后查看西安楼市')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);
  });
});
