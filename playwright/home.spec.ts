import { test, expect } from '@playwright/test';

test.describe('Главная страница (без авторизации)', () => {
  test('Главная страница отвечает', async ({ page }) => {
    const response = await page.goto('/');
    expect(response).not.toBeNull();
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    expect(response!.status()).toBeLessThan(400);
  });

  test('Показывает блок с правилами игры', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Правила игры' })).toBeVisible();
  });

  test('Переключение на Регистрация показывает поле "Имя игрока"', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Регистрация' }).click();
    await expect(page.getByLabel('Имя игрока')).toBeVisible();
  });

  test('Без авторизации нет кнопки создания комнаты', async ({ page }) => {
    await page.goto('/');
    const createButton = page.getByRole('button', { name: 'Создать комнату' });
    await expect(createButton).toHaveCount(0);
  });
});
