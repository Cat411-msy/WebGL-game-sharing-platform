import { expect, test } from '@playwright/test';
import { enabled, requireCleanupEnvironment } from './support/environment';

test.beforeEach(() => {
  test.skip(!enabled('E2E_ENABLED'), 'real E2E target is disabled; set E2E_ENABLED=1');
  requireCleanupEnvironment();
});

test('frontend and backend readiness are real @smoke', async ({ page, request }) => {
  const live = await request.get('/health/live');
  expect(live.status(), await live.text()).toBe(200);

  const ready = await request.get('/health/ready');
  expect(ready.status(), await ready.text()).toBe(200);

  await page.goto('/');
  await expect(page.locator('body')).toBeVisible();
});
