import { test, expect } from './fixtures';

/**
 * A backup that passes validation but can't be written (two copies of the
 * same recurring occurrence break Dexie's unique index) used to leave the
 * confirmation open with no word. Now it says so, and nothing changed.
 */
test.use({ viewport: { width: 390, height: 844 } });

test('a backup that cannot be restored says so and leaves the data as it was', async ({ page }) => {
  await page.goto('movimientos');
  await page.getByRole('button', { name: 'Cargar datos de ejemplo' }).click();
  await page.getByText('Mercado').first().waitFor({ state: 'visible', timeout: 15_000 });

  await page.goto('ajustes/datos');
  // Keep the exported blob to edit it, all in the browser.
  await page.evaluate(() => {
    const original = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (obj: Blob | MediaSource) => {
      (window as unknown as { __export?: Blob }).__export = obj as Blob;
      return original(obj);
    };
  });
  await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^JSON/ }).click()]);

  await page.evaluate(async () => {
    const backup = JSON.parse(await (window as unknown as { __export: Blob }).__export.text());
    const base = backup.transactions[0];
    backup.transactions.push(
      { ...base, id: 'dup-a', recurringRuleId: 'rule-x', periodKey: '2026-01' },
      { ...base, id: 'dup-b', recurringRuleId: 'rule-x', periodKey: '2026-01' },
    );
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const files = new DataTransfer();
    files.items.add(new File([JSON.stringify(backup)], 'backup.json', { type: 'application/json' }));
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.getByRole('alertdialog', { name: 'Confirmar importación' })
    .getByRole('button', { name: 'Sí, reemplazar mis datos' }).click();

  await expect(page.getByRole('alert')).toContainText('No se pudo restaurar el respaldo');
  await page.goto('movimientos');
  await expect(page.getByText('Mercado').first()).toBeVisible();
});
