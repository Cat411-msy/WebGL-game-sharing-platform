import path from 'node:path';
import { expect, test } from '@playwright/test';
import { bearer, login, registerStudent } from './support/api';
import {
  enabled,
  requireCleanupEnvironment,
  requireEnv,
  requireFile,
  requireFlag,
  runId,
} from './support/environment';
import { recordResources } from './support/manifest';
import { listExactOssKeys } from './support/oss';
import {
  findProcessingJobIds,
  findRatingIds,
  restoreGameToPreheat,
} from './support/database';

const password = 'E2e-Student-Password-2026!';
const uniqueAccount = (label: string) =>
  `${label}-${runId}-${Math.random().toString(16).slice(2, 8)}`.slice(0, 64);

test.beforeEach(() => {
  test.skip(!enabled('E2E_ENABLED'), 'real E2E target is disabled; set E2E_ENABLED=1');
  requireCleanupEnvironment();
});

test('student registers through API and logs in through browser @registration', async ({
  page,
  request,
}) => {
  const studentId = uniqueAccount('student');
  const registered = await registerStudent(request, studentId, password, `学生-${runId}`);
  recordResources({ userIds: [registered.userId] });

  await page.goto('/login');
  await page.locator('input[type="text"]').fill(studentId);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();

  await expect(page).toHaveURL('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('token'))).not.toBeNull();
});

test('student upload goes browser-to-OSS and reaches preheat @oss-direct', async ({
  page,
  request,
  baseURL,
}) => {
  requireFlag('E2E_REAL_OSS', 'direct upload requires an isolated real OSS bucket');
  requireFlag(
    'E2E_UPLOAD_SESSION_V2',
    'exact cleanup requires the upload-session response with uploadSessionId'
  );
  requireEnv(
    [
      'ALIYUN_OSS_REGION',
      'ALIYUN_OSS_BUCKET',
      'ALIYUN_ACCESS_KEY_ID',
      'ALIYUN_ACCESS_KEY_SECRET',
    ],
    'exact OSS manifest collection requires test-bucket list permission'
  );
  requireFile(process.env.E2E_WEBGL_ZIP, 'E2E_WEBGL_ZIP must point to a valid Unity WebGL ZIP');

  const studentId = uniqueAccount('uploader');
  const registered = await registerStudent(request, studentId, password, `上传者-${runId}`);
  recordResources({ userIds: [registered.userId] });

  await page.goto('/login');
  await page.locator('input[type="text"]').fill(studentId);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL('/');

  const observedOssRequests: string[] = [];
  page.on('request', (outgoing) => {
    const url = new URL(outgoing.url());
    const appHost = new URL(baseURL!).host;
    if (url.host !== appHost && /oss|aliyuncs/i.test(url.host)) {
      observedOssRequests.push(outgoing.url());
    }
  });

  await page.goto('/upload');
  const inputs = page.locator('input');
  await inputs.nth(0).fill(`E2E-${runId}`);
  await inputs.nth(1).fill(`作者-${runId}`);
  await page.locator('select').selectOption({ index: 1 });
  await page.locator('input[type="file"]').last().setInputFiles(
    path.resolve(process.env.E2E_WEBGL_ZIP!)
  );

  const sessionResponsePromise = page.waitForResponse(
    (response) =>
      /\/api\/games\/\d+\/upload-session$/.test(response.url()) &&
      response.request().method() === 'POST'
  );
  const createResponsePromise = page.waitForResponse(
    (response) =>
      /\/api\/games$/.test(response.url()) &&
      response.request().method() === 'POST'
  );
  await page.locator('button[type="submit"]').click();
  const createResponse = await createResponsePromise;
  expect(createResponse.status(), await createResponse.text()).toBe(201);
  const createdGame = await createResponse.json();
  const sessionResponse = await sessionResponsePromise;
  expect(sessionResponse.status(), await sessionResponse.text()).toBe(200);
  const session = await sessionResponse.json();

  expect(session.uploadSessionId).toBeTruthy();
  expect(session.objectKey).toMatch(/^game-zips\/\d{4}\//);
  recordResources({
    gameIds: [createdGame.id],
    uploadSessionIds: [session.uploadSessionId],
    ossObjectKeys: [session.objectKey],
  });

  await expect.poll(() => observedOssRequests.length, { timeout: 60_000 }).toBeGreaterThan(0);
  expect(observedOssRequests.every((url) => !url.startsWith(baseURL!))).toBe(true);
  await expect(page.getByText(/处理完成|等待老师发布|preheat/i)).toBeVisible({
    timeout: 180_000,
  });
  const keyParts = session.objectKey.split('/');
  const objectPrefixes = [
    keyParts.slice(0, -1).join('/') + '/',
    `webgl-games/${keyParts[1]}/${keyParts[2]}/${session.uploadSessionId}/`,
  ];
  const exactKeys = await listExactOssKeys(objectPrefixes);
  expect(exactKeys).toContain(session.objectKey);
  expect(exactKeys.some((key) => key.startsWith(objectPrefixes[1]))).toBe(true);
  const processingJobIds = await findProcessingJobIds(session.uploadSessionId);
  expect(processingJobIds.length).toBeGreaterThan(0);
  recordResources({ ossObjectKeys: exactKeys, processingJobIds });
});

test('teacher publishes a preheated game @publish', async ({ request }) => {
  requireEnv(
    [
      'E2E_TEACHER_ID',
      'E2E_TEACHER_PASSWORD',
      'E2E_PREHEAT_GAME_ID',
      'MYSQL_HOST',
      'MYSQL_PORT',
      'MYSQL_DATABASE',
      'MYSQL_USER',
      'MYSQL_PASSWORD',
    ],
    'teacher publish requires a seeded teacher and preheated game'
  );
  const teacher = await login(
    request,
    process.env.E2E_TEACHER_ID!,
    process.env.E2E_TEACHER_PASSWORD!
  );
  const gameId = Number(process.env.E2E_PREHEAT_GAME_ID);
  try {
    const response = await request.post('/api/games/admin/publish-batch', {
      headers: bearer(teacher.token),
      data: { gameIds: [gameId] },
    });
    expect(response.status(), await response.text()).toBe(200);
    const result = await response.json();
    expect(result.failed).toEqual([]);
    expect(result.published).toContainEqual(
      expect.objectContaining({ id: gameId, status: 'published' })
    );
  } finally {
    await restoreGameToPreheat(gameId);
  }
});

test('published iframe loads html and representative Unity resources @iframe', async ({
  page,
  request,
}) => {
  requireEnv(['E2E_PUBLISHED_GAME_ID'], 'iframe test requires a published game');
  const gameId = Number(process.env.E2E_PUBLISHED_GAME_ID);
  const detail = await request.get(`/api/games/${gameId}`);
  expect(detail.status(), await detail.text()).toBe(200);
  const game = await detail.json();
  test.skip(!game.entry_url, 'published fixture has no CDN/OSS entry_url');

  const resourceExtensions = new Set<string>();
  page.on('response', (response) => {
    const match = response.url().match(/\.(js|wasm|data|unityweb)(?:\?|$)/i);
    if (match && response.ok()) {
      resourceExtensions.add(match[1].toLowerCase());
    }
  });
  await page.goto(`/game/${gameId}`);
  const frame = page.locator('iframe');
  await expect(frame).toHaveAttribute('src', game.entry_url);
  await expect.poll(() => resourceExtensions.has('js'), { timeout: 60_000 }).toBe(true);
  await expect.poll(() => resourceExtensions.has('wasm'), { timeout: 60_000 }).toBe(true);
  await expect
    .poll(() => resourceExtensions.has('data') || resourceExtensions.has('unityweb'), {
      timeout: 60_000,
    })
    .toBe(true);
});

test('second student rates once and duplicate rating is rejected @rating', async ({
  request,
}) => {
  requireEnv(['E2E_PUBLISHED_GAME_ID'], 'rating test requires a published game');
  const studentId = uniqueAccount('rater');
  const student = await registerStudent(request, studentId, password, `评分者-${runId}`);
  recordResources({ userIds: [student.userId] });

  const payload = {
    game_id: Number(process.env.E2E_PUBLISHED_GAME_ID),
    score: 5,
    comment: `e2e-${runId}`,
    rater_name: `评分者-${runId}`,
  };
  const first = await request.post('/api/ratings', {
    headers: bearer(student.token),
    data: payload,
  });
  expect(first.status(), await first.text()).toBe(201);
  const ratingIds = await findRatingIds(student.userId, payload.game_id);
  expect(ratingIds.length).toBe(1);
  recordResources({ ratingIds });

  const duplicate = await request.post('/api/ratings', {
    headers: bearer(student.token),
    data: payload,
  });
  expect(duplicate.status(), await duplicate.text()).toBe(400);
});

test('superadmin creates and disables a teacher @superadmin', async ({ request }) => {
  requireEnv(
    ['E2E_SUPERADMIN_ID', 'E2E_SUPERADMIN_PASSWORD'],
    'superadmin test requires an isolated seeded superadmin'
  );
  const admin = await login(
    request,
    process.env.E2E_SUPERADMIN_ID!,
    process.env.E2E_SUPERADMIN_PASSWORD!
  );
  const teacherAccount = uniqueAccount('teacher');
  const created = await request.post('/api/admin/teachers', {
    headers: bearer(admin.token),
    data: {
      student_id: teacherAccount,
      name: `教师-${runId}`,
      password: 'E2e-Teacher-Password-2026!',
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const createdBody = await created.json();
  const teacherId = createdBody.user.id;
  recordResources({ userIds: [teacherId] });

  const disabled = await request.patch(`/api/admin/users/${teacherId}/status`, {
    headers: bearer(admin.token),
    data: { status: 'disabled' },
  });
  expect(disabled.status(), await disabled.text()).toBe(200);
  expect(await disabled.json()).toMatchObject({ id: teacherId, status: 'disabled' });
});
