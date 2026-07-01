import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { bearer, login } from './support/api';
import {
  enabled,
  requireCleanupEnvironment,
  requireEnv,
  requireFlag,
  runId,
} from './support/environment';
import { recordResources } from './support/manifest';
import { listExactOssKeys } from './support/oss';
import { findProcessingJobIds } from './support/database';

test.beforeEach(() => {
  test.skip(!enabled('E2E_ENABLED'), 'real E2E target is disabled; set E2E_ENABLED=1');
  requireCleanupEnvironment();
});

test('reissuing an upload session refreshes STS without changing target @sts-refresh', async ({
  request,
}) => {
  requireFlag('E2E_REAL_OSS', 'STS refresh requires isolated real OSS credentials');
  requireFlag('E2E_UPLOAD_SESSION_V2', 'STS refresh requires upload-session v2');
  requireEnv(
    ['E2E_STUDENT_ID', 'E2E_STUDENT_PASSWORD'],
    'STS refresh requires a seeded student'
  );
  const student = await login(
    request,
    process.env.E2E_STUDENT_ID!,
    process.env.E2E_STUDENT_PASSWORD!
  );
  const created = await request.post('/api/games', {
    headers: bearer(student.token),
    multipart: {
      title: `sts-${runId}`,
      author_display_name: `sts-${runId}`,
      category: '其他',
      description: 'STS refresh fixture',
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const game = await created.json();
  recordResources({ gameIds: [game.id] });
  const payload = {
    fileName: 'refresh.zip',
    fileSize: 1024,
    clientRequestId: `sts-${runId}`,
  };
  const first = await request.post(
    `/api/games/${game.id}/upload-session`,
    { headers: bearer(student.token), data: payload }
  );
  expect(first.status(), await first.text()).toBe(200);
  const second = await request.post(
    `/api/games/${game.id}/upload-session`,
    { headers: bearer(student.token), data: payload }
  );
  expect(second.status(), await second.text()).toBe(200);
  const firstBody = await first.json();
  const secondBody = await second.json();
  expect(secondBody.objectKey).toBe(firstBody.objectKey);
  expect(secondBody.uploadSessionId).toBe(firstBody.uploadSessionId);
  expect(secondBody.credentials.securityToken).toBeTruthy();
  expect(secondBody.credentials.securityToken).not.toBe(
    firstBody.credentials.securityToken
  );
  recordResources({
    uploadSessionIds: [firstBody.uploadSessionId],
    ossObjectKeys: [firstBody.objectKey],
  });
});

test('OSS network interruption is surfaced and does not fake completion @offline', async ({
  page,
}) => {
  requireFlag('E2E_REAL_OSS', 'offline upload test requires the real browser upload path');
  requireFlag('E2E_UPLOAD_SESSION_V2', 'offline upload requires upload-session v2');
  requireEnv(
    ['E2E_STUDENT_ID', 'E2E_STUDENT_PASSWORD', 'E2E_WEBGL_ZIP'],
    'offline upload test requires student credentials and ZIP'
  );
  await page.goto('/login');
  await page.locator('input[type="text"]').fill(process.env.E2E_STUDENT_ID!);
  await page.locator('input[type="password"]').fill(process.env.E2E_STUDENT_PASSWORD!);
  await page.locator('button[type="submit"]').click();
  await page.route(/https?:\/\/[^/]*(?:oss|aliyuncs)[^/]*/i, (route) => route.abort('internetdisconnected'));
  await page.goto('/upload');
  await page.locator('input').nth(0).fill(`offline-${runId}`);
  await page.locator('input').nth(1).fill('offline');
  await page.locator('select').selectOption({ index: 1 });
  await page.locator('input[type="file"]').last().setInputFiles(path.resolve(process.env.E2E_WEBGL_ZIP!));
  const createResponsePromise = page.waitForResponse(
    (response) => /\/api\/games$/.test(response.url()) && response.request().method() === 'POST'
  );
  const sessionResponsePromise = page.waitForResponse(
    (response) => /\/api\/games\/\d+\/upload-session$/.test(response.url())
  );
  await page.locator('button[type="submit"]').click();
  const createResponse = await createResponsePromise;
  expect(createResponse.status(), await createResponse.text()).toBe(201);
  const createdGame = await createResponse.json();
  const sessionResponse = await sessionResponsePromise;
  expect(sessionResponse.status(), await sessionResponse.text()).toBe(200);
  const session = await sessionResponse.json();
  recordResources({
    gameIds: [createdGame.id],
    uploadSessionIds: [session.uploadSessionId],
    ossObjectKeys: [session.objectKey],
  });
  await expect(page.getByText(/上传失败|network|internet|failed/i)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/等待老师发布|处理完成/i)).toHaveCount(0);
});

test('invalid ZIP reaches a permanent processing failure @invalid-zip', async ({
  page,
}) => {
  requireFlag('E2E_REAL_OSS', 'invalid ZIP test requires isolated real OSS');
  requireFlag('E2E_UPLOAD_SESSION_V2', 'invalid ZIP requires upload-session v2');
  requireEnv(
    [
      'E2E_STUDENT_ID',
      'E2E_STUDENT_PASSWORD',
      'ALIYUN_OSS_REGION',
      'ALIYUN_OSS_BUCKET',
      'ALIYUN_ACCESS_KEY_ID',
      'ALIYUN_ACCESS_KEY_SECRET',
    ],
    'invalid ZIP test requires a seeded student'
  );
  const invalidPath = test.info().outputPath(`invalid-${runId}.zip`);
  fs.writeFileSync(invalidPath, 'this is not a zip');
  await page.goto('/login');
  await page.locator('input[type="text"]').fill(process.env.E2E_STUDENT_ID!);
  await page.locator('input[type="password"]').fill(process.env.E2E_STUDENT_PASSWORD!);
  await page.locator('button[type="submit"]').click();
  await page.goto('/upload');
  await page.locator('input').nth(0).fill(`invalid-${runId}`);
  await page.locator('input').nth(1).fill('invalid');
  await page.locator('select').selectOption({ index: 1 });
  await page.locator('input[type="file"]').last().setInputFiles(invalidPath);
  const createResponsePromise = page.waitForResponse(
    (response) => /\/api\/games$/.test(response.url()) && response.request().method() === 'POST'
  );
  const sessionResponsePromise = page.waitForResponse(
    (response) => /\/api\/games\/\d+\/upload-session$/.test(response.url())
  );
  await page.locator('button[type="submit"]').click();
  const createResponse = await createResponsePromise;
  expect(createResponse.status(), await createResponse.text()).toBe(201);
  const createdGame = await createResponse.json();
  const sessionResponse = await sessionResponsePromise;
  expect(sessionResponse.status(), await sessionResponse.text()).toBe(200);
  const session = await sessionResponse.json();
  recordResources({
    gameIds: [createdGame.id],
    uploadSessionIds: [session.uploadSessionId],
    ossObjectKeys: [session.objectKey],
  });
  await expect(page.getByText(/处理失败|ZIP|failed|invalid/i)).toBeVisible({ timeout: 180_000 });
  const keyParts = session.objectKey.split('/');
  const exactKeys = await listExactOssKeys([
    keyParts.slice(0, -1).join('/') + '/',
    `webgl-games/${keyParts[1]}/${keyParts[2]}/${session.uploadSessionId}/`,
  ]);
  const processingJobIds = await findProcessingJobIds(session.uploadSessionId);
  recordResources({ ossObjectKeys: exactKeys, processingJobIds });
});

test('CDN failure remains visible as a failed iframe request @cdn-failure', async ({
  page,
  request,
}) => {
  requireEnv(['E2E_PUBLISHED_GAME_ID'], 'CDN failure test requires a published game');
  const gameId = Number(process.env.E2E_PUBLISHED_GAME_ID);
  const detail = await request.get(`/api/games/${gameId}`);
  expect(detail.status(), await detail.text()).toBe(200);
  const game = await detail.json();
  test.skip(!game.entry_url, 'published fixture has no CDN entry_url');

  let failed = false;
  await page.route(`${game.entry_url}**`, (route) => route.abort('failed'));
  page.on('requestfailed', (requestFailed) => {
    if (requestFailed.url().startsWith(game.entry_url)) failed = true;
  });
  await page.goto(`/game/${gameId}`);
  await expect.poll(() => failed).toBe(true);
});

test('expired or invalid session redirects to login on protected API response @session-redirect', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'expired.invalid.token');
    localStorage.setItem(
      'user',
      JSON.stringify({ id: 999999, studentId: 'expired', name: 'expired', role: 'teacher' })
    );
  });
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login$/);
});
