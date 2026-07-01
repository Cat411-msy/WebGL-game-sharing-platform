const fs = require('node:fs');
const path = require('node:path');

const OSSModule = require('../frontend/node_modules/ali-oss');
const OSS = OSSModule.default || OSSModule;

const baseUrl = process.env.E2E_BASE_URL || 'http://YOUR_SERVER_IP_OR_DOMAIN';
const suffix = process.env.E2E_SUFFIX;
const teacherId = process.env.E2E_TEACHER_ID;
const teacherPassword = process.env.E2E_TEACHER_PASSWORD;
const sampleZip = path.resolve(
  process.env.E2E_WEBGL_ZIP || path.join(__dirname, '../output/playwright/sample-webgl.zip')
);

if (!suffix || !teacherId || !teacherPassword) {
  throw new Error('missing E2E environment variables');
}
if (!fs.existsSync(sampleZip)) {
  throw new Error(`sample ZIP not found: ${sampleZip}`);
}

const state = { suffix, gameId: null, uploadSessionId: null, objectKey: null, entryUrl: null };

async function request(apiPath, options = {}) {
  const response = await fetch(`${baseUrl}${apiPath}`, {
    ...options,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text };
  }
  return { response, body };
}

function requireStatus(result, expected, label) {
  if (result.response.status !== expected) {
    throw new Error(`${label}: expected ${expected}, got ${result.response.status}: ${JSON.stringify(result.body)}`);
  }
}

async function register(studentId, name) {
  const password = `Route1-${suffix}-A1!`;
  const result = await request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ student_id: studentId, password, name, role: 'teacher' }),
  });
  requireStatus(result, 201, `register ${studentId}`);
  if (result.body.role !== 'student') {
    throw new Error(`public registration assigned unexpected role: ${result.body.role}`);
  }
  return { ...result.body, password };
}

async function main() {
  const owner = await register(`codex_e2e_owner_${suffix}`, 'Route 1 Owner');
  const reviewer = await register(`codex_e2e_reviewer_${suffix}`, 'Route 1 Reviewer');

  const teacherLogin = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ student_id: teacherId, password: teacherPassword }),
  });
  requireStatus(teacherLogin, 200, 'teacher login');
  if (teacherLogin.body.role !== 'teacher') throw new Error('temporary teacher role was not applied');

  const form = new FormData();
  form.set('title', `Route 1 WebGL ${suffix}`);
  form.set('category', '测试');
  form.set('author_display_name', 'Route 1 Owner');
  form.set('description', 'Temporary end-to-end WebGL verification');
  const created = await request('/api/games', {
    method: 'POST',
    headers: { Authorization: `Bearer ${owner.token}` },
    body: form,
  });
  requireStatus(created, 201, 'create game');
  state.gameId = created.body.id;
  console.log(`E2E_STATE ${JSON.stringify(state)}`);

  const fileSize = fs.statSync(sampleZip).size;
  const clientRequestId = `route1-${suffix}`;
  const session = await request(`/api/games/${state.gameId}/upload-session`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${owner.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fileName: path.basename(sampleZip), fileSize, clientRequestId }),
  });
  requireStatus(session, 200, 'create upload session');
  state.uploadSessionId = session.body.uploadSessionId;
  state.objectKey = session.body.objectKey;
  if (!state.objectKey.startsWith(`game-zips/${new Date().getFullYear()}/${state.gameId}/`)) {
    throw new Error(`unexpected OSS object key: ${state.objectKey}`);
  }

  const client = new OSS({
    region: session.body.region,
    bucket: session.body.bucket,
    accessKeyId: session.body.credentials.accessKeyId,
    accessKeySecret: session.body.credentials.accessKeySecret,
    stsToken: session.body.credentials.securityToken,
  });
  await client.multipartUpload(state.objectKey, sampleZip, {
    parallel: 2,
    partSize: 100 * 1024,
  });

  const completed = await request(`/api/games/${state.gameId}/upload-complete`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${owner.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ uploadSessionId: session.body.uploadSessionId }),
  });
  requireStatus(completed, 200, 'complete upload');

  let processing;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    processing = await request(`/api/games/${state.gameId}/processing-status`, {
      headers: { Authorization: `Bearer ${owner.token}` },
    });
    requireStatus(processing, 200, 'processing status');
    if (processing.body.status === 'preheat' || processing.body.status === 'failed') break;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  if (processing.body.status !== 'preheat') {
    throw new Error(`processing did not reach preheat: ${JSON.stringify(processing.body)}`);
  }
  state.entryUrl = processing.body.entry_url;

  const studentPublish = await request(`/api/games/${state.gameId}/publish`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${owner.token}` },
  });
  requireStatus(studentPublish, 403, 'student publish rejection');

  const published = await request('/api/games/admin/publish-batch', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${teacherLogin.body.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ gameIds: [state.gameId] }),
  });
  requireStatus(published, 200, 'teacher publish');
  if (!published.body.published?.some((item) => item.id === state.gameId)) {
    throw new Error(`teacher publish did not include game: ${JSON.stringify(published.body)}`);
  }

  const detail = await request(`/api/games/${state.gameId}`);
  requireStatus(detail, 200, 'published game detail');
  state.entryUrl = detail.body.entry_url || state.entryUrl;

  const entry = await fetch(state.entryUrl, { signal: AbortSignal.timeout(30_000) });
  const entryHtml = await entry.text();
  if (entry.status !== 200 || !/<(?:!doctype|html)/i.test(entryHtml)) {
    throw new Error(`play entry invalid: status=${entry.status}`);
  }

  const zipUrl = `https://${session.body.bucket}.${session.body.region}.aliyuncs.com/${state.objectKey}`;
  const anonymousZip = await fetch(zipUrl, { signal: AbortSignal.timeout(30_000) });
  if (anonymousZip.status !== 403) {
    throw new Error(`source ZIP should be private, got ${anonymousZip.status}`);
  }

  const rating = await request('/api/ratings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${reviewer.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      game_id: state.gameId,
      score: 5,
      comment: 'Route 1 end-to-end rating',
      rater_name: 'Route 1 Reviewer',
    }),
  });
  requireStatus(rating, 201, 'submit rating');

  const summary = await request(`/api/ratings/summary/${state.gameId}`);
  requireStatus(summary, 200, 'rating summary');
  if (Number(summary.body.rating_count) !== 1 || Number(summary.body.avg_score) !== 5) {
    throw new Error(`unexpected rating summary: ${JSON.stringify(summary.body)}`);
  }

  console.log(`E2E_RESULT ${JSON.stringify({
    ...state,
    uploadTransport: 'browser-compatible OSS multipart',
    processingStatus: processing.body.status,
    entryStatus: entry.status,
    anonymousZipStatus: anonymousZip.status,
    ratingCount: Number(summary.body.rating_count),
    averageScore: Number(summary.body.avg_score),
  })}`);
}

main().catch((error) => {
  console.error(`E2E_ERROR ${error.message}`);
  console.error(`E2E_STATE ${JSON.stringify(state)}`);
  process.exit(1);
});
