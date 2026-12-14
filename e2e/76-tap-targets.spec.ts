import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// Audit 1.3.0 F-6: every button on the everyday screens is at least 44×44
// to the finger (Apple's 44 pt). A small-looking control gets there with
// the `.hit` class, whose invisible ::after grows the touch area.
test.use({ viewport: { width: 390, height: 844 } });

const MIN = 44;

/** Visible buttons whose touch area (box, or .hit's ::after) is under 44 px. */
function smallButtons(page: Page, scope: string) {
  return page.evaluate(({ scope, MIN }) => {
    const root = document.querySelector(scope) ?? document.body;
    const out: string[] = [];
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('button, [role="button"], a[href]'))) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || el.closest('[aria-hidden="true"], [inert]')) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
      // Links inside running text (the legal ones) are exempt, as WCAG 2.5.8 allows.
      if (el.tagName === 'A' && style.display === 'inline') continue;
      let w = r.width, h = r.height;
      const after = getComputedStyle(el, '::after');
      if (after.content !== 'none' && after.position === 'absolute') {
        w -= parseFloat(after.left) + parseFloat(after.right);
        h -= parseFloat(after.top) + parseFloat(after.bottom);
      }
      if (Math.round(w) < MIN || Math.round(h) < MIN) {
        out.push(`${Math.round(w)}×${Math.round(h)} ${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30)}`);
      }
    }
    return out;
  }, { scope, MIN });
}

test('Inicio: no button under 44 px', async ({ page }) => {
  await page.goto('');
  await expect(page.getByRole('button', { name: 'Agregar movimiento' })).toBeVisible();
  expect(await smallButtons(page, 'main')).toEqual([]);
});

test('Movimientos: no button under 44 px', async ({ page }) => {
  await page.goto('movimientos');
  await expect(page.getByRole('heading').first()).toBeVisible();
  expect(await smallButtons(page, 'main')).toEqual([]);
});

test('Nuevo movimiento: no button under 44 px', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Agregar movimiento' }).click();
  await expect(page.getByRole('dialog', { name: 'Nuevo gasto' })).toBeVisible();
  expect(await smallButtons(page, '[role="dialog"]')).toEqual([]);
});

// Audit 2026-11-15 FE-6: the toast's Deshacer is 44 px to the finger too,
// and the toast waits while the pointer is on it.
test('Toast: Deshacer is 44 px and the toast stays while touched', async ({ page }) => {
  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Cargar datos de ejemplo' }).click();
  await page.getByRole('button', { name: /^Marcar .+ como (pagado|recibido|pendiente|no recibido)$/ }).first().click();
  const toast = page.getByRole('status').filter({ has: page.getByRole('button', { name: 'Deshacer' }) });
  await expect(toast).toBeVisible();
  expect(await smallButtons(page, '[role="status"]')).toEqual([]);
  // At the top, out of the list's way (Root, 2026-12-11); only Deshacer holds it.
  expect((await toast.boundingBox())!.y).toBeLessThan(80);
  await toast.getByRole('button', { name: 'Deshacer' }).hover();
  await page.waitForTimeout(5_600);
  await expect(toast.getByRole('button', { name: 'Deshacer' })).toBeVisible();
});

// Audit 2026-12-11 FE-5: the empty screens hid small controls. With data,
// at 360 px and in every look, nothing is under 44 px either.
test.describe('with data at 360 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });
  for (const look of ['a', 'b', 'c']) {
    test(`look ${look}: Inicio, Movimientos and Análisis`, async ({ page }) => {
      await page.goto('');
      await page.evaluate((l) => localStorage.setItem('stepup.look', l), look);
      await page.getByRole('button', { name: /Cargar datos de ejemplo/ }).click();
      await page.waitForTimeout(600);
      await page.goto('');
      await expect(page.getByRole('button', { name: 'Agregar movimiento' })).toBeVisible();
      expect(await smallButtons(page, 'main')).toEqual([]);
      await page.goto('movimientos');
      await expect(page.getByTestId('tx-view')).toBeVisible();
      expect(await smallButtons(page, 'main')).toEqual([]);
      // FE-1: "Ambas quincenas" is never covered by Lista/Calendario.
      const scope = (await page.getByTestId('tx-scope').boundingBox())!;
      const view = (await page.getByTestId('tx-view').boundingBox())!;
      expect(view.y >= scope.y + scope.height || view.x >= scope.x + scope.width).toBe(true);
      expect(await page.getByTestId('tx-scope').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await page.goto('analisis');
      await expect(page.getByText(/^Balance de/).first()).toBeVisible();
      expect(await smallButtons(page, 'main')).toEqual([]);
    });
  }

  // Audit 2026-12-14 FE-2/FE-3: Ayúdame a ahorrar ("‹ Análisis", "Cambiar"),
  // Presupuestos (Límite/Meta) and Tema y barra (Cristal…, the switches).
  test('Ayúdame a ahorrar, Presupuestos and Tema y barra', async ({ page }) => {
    await page.goto('movimientos');
    await page.getByRole('button', { name: /Cargar datos de ejemplo/ }).click();
    await page.waitForTimeout(600);
    await page.goto('analisis/ahorrar');
    await expect(page.getByRole('heading', { name: 'Ayúdame a ahorrar' })).toBeVisible();
    expect(await smallButtons(page, 'main')).toEqual([]);
    await page.goto('ajustes/presupuestos');
    await page.getByRole('button', { name: /Definir presupuesto/ }).first().click();
    const sheet = page.getByRole('dialog', { name: /^Presupuesto de / });
    await sheet.getByLabel('Presupuesto mensual').fill('500000');
    await sheet.getByRole('button', { name: /^Guardar/ }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('button', { name: 'Tope', exact: true }).first()).toBeVisible();
    expect(await smallButtons(page, 'main')).toEqual([]);
    await page.goto('ajustes/tema');
    await expect(page.getByRole('switch').first()).toBeVisible();
    expect(await smallButtons(page, 'main')).toEqual([]);
  });
});
