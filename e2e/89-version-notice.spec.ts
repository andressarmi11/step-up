import { test, expect } from './fixtures';

/**
 * Audit 2026-12-11 D3 (T-10): every build publishes /version.json, which the
 * Android/iOS app compares with its own version (unit-tested in
 * appVersion.test.ts). On the web nothing shows while there is no new deploy.
 */
test('/version.json carries the version and no APK link', async ({ page, request }) => {
  const res = await request.get('version.json');
  expect(res.ok()).toBe(true);
  const data = await res.json() as { version: string; apk?: string };
  expect(data.version).toMatch(/^\d+\.\d+\.\d+$/);
  expect(data.apk).toBeUndefined();
  await page.goto('');
  await expect(page.getByTestId('update-bar')).toHaveCount(0);
});
