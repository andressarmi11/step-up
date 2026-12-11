import { test, expect } from './fixtures';

/**
 * BARRA.md: Ajustes → Tema y barra sets how see-through the tab bar is.
 * By default the bar is Cristal (short blur, the + in glass too).
 * Choosing another style changes it, the preview follows, and it survives a
 * reload — it's applied before the first paint from localStorage.
 */
test.use({ viewport: { width: 390, height: 844 } });

test('Cristal by default, and the choice survives a reload', async ({ page }) => {
  await page.goto('ajustes/tema');
  const bar = page.getByRole('navigation', { name: 'Navegación principal' });
  const add = page.getByRole('button', { name: 'Agregar movimiento' });
  const filter = () => bar.evaluate((el) => getComputedStyle(el).backdropFilter);

  // Default: Cristal, 50 % opaque (transparency 50), the + in glass.
  const style = page.getByRole('group', { name: 'Estilo de la barra' });
  await expect(style.getByRole('button', { name: 'Cristal' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('slider', { name: 'Transparencia de la barra' })).toHaveValue('50');
  await expect(page.getByRole('switch', { name: 'Botón + también transparente' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Cristal: clara')).toBeVisible();
  await expect.poll(filter).toContain('blur(22px)');
  await expect.poll(() => add.evaluate((el) => getComputedStyle(el).backdropFilter)).toContain('blur(22px)');

  await style.getByRole('button', { name: 'Translúcida' }).click();
  await expect.poll(filter).toContain('blur(20px)');
  await page.reload();
  await expect.poll(filter).toContain('blur(20px)');
  await expect(page.getByRole('group', { name: 'Estilo de la barra' }).getByRole('button', { name: 'Translúcida' })).toHaveAttribute('aria-pressed', 'true');

  // Sólida: no filter at all, and the + back to solid.
  await page.getByRole('group', { name: 'Estilo de la barra' }).getByRole('button', { name: 'Sólida' }).click();
  await expect.poll(filter).toBe('none');
  await expect(page.getByRole('switch', { name: 'Botón + también transparente' })).toHaveAttribute('aria-checked', 'false');

  // Sólida has nothing to tune: no slider.
  await expect(page.getByRole('slider', { name: 'Transparencia de la barra' })).toHaveCount(0);

  // The slider tunes the chosen style and never switches it (Root, 2026-12-11).
  const styleGroup = page.getByRole('group', { name: 'Estilo de la barra' });
  await styleGroup.getByRole('button', { name: 'Translúcida' }).click();
  const slider = page.getByRole('slider', { name: 'Transparencia de la barra' });
  await slider.fill('37');
  await expect(styleGroup.getByRole('button', { name: 'Translúcida' })).toHaveAttribute('aria-pressed', 'true');
  // Translúcida reaches 44 % at most: past that it would be Cristal.
  await expect(slider).toHaveAttribute('max', '44');
  await slider.fill('44');
  await expect(styleGroup.getByRole('button', { name: 'Translúcida' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(filter).toContain('blur(20px)');
  await page.goto('ajustes');
  await expect(page.getByRole('link', { name: /Barra de abajo.*Translúcida/ })).toBeVisible();
});

test('Menús y hojas en cristal: off by default; on, the sheets blur what is behind', async ({ page }) => {
  await page.goto('ajustes/tema');
  const toggle = page.getByRole('switch', { name: 'Menús y hojas en cristal' });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('slider', { name: 'Transparencia de las hojas' })).toHaveCount(0);
  await toggle.click();
  await expect(page.getByRole('slider', { name: 'Transparencia de las hojas' })).toHaveValue('50');
  await expect.poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-glass-sheets'))).toBe(true);

  await page.goto('./');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  const sheet = page.locator('[data-sheet]').first();
  await expect(sheet).toBeVisible();
  await expect.poll(() => sheet.evaluate((el) => getComputedStyle(el).backdropFilter)).toContain('blur(24px)');
});
