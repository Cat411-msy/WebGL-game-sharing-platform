import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import exec from 'k6/execution';
import { login } from './helpers/auth.js';

const apiErrors = new Rate('api_errors');
const cdnSuccess = new Rate('cdn_success');
const cdnCacheDuration = new Trend('cdn_cache_duration', true);
const ratingsCreated = new Counter('ratings_created');
const uploadSessionsCreated = new Counter('upload_sessions_created');

const RATING_COUNT = 100;
const UPLOAD_SESSION_COUNT = 10;
const baseUrl = __ENV.BASE_URL || 'http://host.docker.internal:3001';
const gameId = Number(__ENV.PUBLISHED_GAME_ID || 0);
const userIds = (__ENV.LOAD_STUDENT_IDS || '').split(',').map((value) => value.trim()).filter(Boolean);
const passwords = (__ENV.LOAD_STUDENT_PASSWORDS || '').split(',').map((value) => value.trim()).filter(Boolean);
const uploadGameIds = (__ENV.UPLOAD_GAME_IDS || '').split(',').map(Number).filter((value) => value > 0);
const cdnResourceUrls = (__ENV.CDN_RESOURCE_URLS || '').split(',').map((value) => value.trim()).filter(Boolean);

export const options = {
  scenarios: {
    classroom: {
      executor: 'ramping-vus',
      exec: 'classroom',
      stages: [
        { duration: '60s', target: 100 },
        { duration: '10m', target: 100 },
        { duration: '30s', target: 0 },
      ],
    },
    uploadSessions: {
      executor: 'shared-iterations',
      exec: 'openUploadSession',
      vus: 10,
      iterations: UPLOAD_SESSION_COUNT,
      maxDuration: '2m',
      startTime: '60s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    api_errors: ['rate<0.01'],
    'http_req_duration{kind:api}': ['p(95)<500', 'p(99)<1000'],
    cdn_success: ['rate>0.99'],
    cdn_cache_duration: ['p(95)<1000'],
    ratings_created: [`count==${RATING_COUNT}`],
    upload_sessions_created: [`count==${UPLOAD_SESSION_COUNT}`],
  },
};

const authHeaders = (token) => ({
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  },
  tags: { kind: 'api' },
});

const apiCheck = (response, name, expectedStatus = 200) => {
  const ok = check(response, { [name]: (result) => result.status === expectedStatus });
  apiErrors.add(!ok);
  return ok;
};

export function setup() {
  if (!gameId) throw new Error('PUBLISHED_GAME_ID is required');
  if (userIds.length !== RATING_COUNT) {
    throw new Error(`LOAD_STUDENT_IDS must contain exactly ${RATING_COUNT} accounts`);
  }
  if (passwords.length !== 1 && passwords.length !== RATING_COUNT) {
    throw new Error(`LOAD_STUDENT_PASSWORDS must contain 1 or ${RATING_COUNT} passwords`);
  }
  if (uploadGameIds.length !== UPLOAD_SESSION_COUNT) {
    throw new Error(`UPLOAD_GAME_IDS must contain exactly ${UPLOAD_SESSION_COUNT} owned games`);
  }
  if (cdnResourceUrls.length === 0) {
    throw new Error('CDN_RESOURCE_URLS must contain representative WebGL resources');
  }
  const tokens = userIds.map((studentId, index) =>
    login(baseUrl, studentId, passwords.length === 1 ? passwords[0] : passwords[index])
  );
  return { tokens };
}

let ratingSubmitted = false;

export function classroom(data) {
  const userIndex = (__VU - 1) % data.tokens.length;
  const token = data.tokens[userIndex];
  apiCheck(http.get(`${baseUrl}/api/games`, { tags: { kind: 'api' } }), 'published list is 200');
  apiCheck(http.get(`${baseUrl}/api/games/${gameId}`, { tags: { kind: 'api' } }), 'game detail is 200');

  for (const url of cdnResourceUrls) {
    const response = http.get(url, { tags: { kind: 'cdn' } });
    const ok = response.status === 200 || response.status === 206;
    cdnSuccess.add(ok);
    cdnCacheDuration.add(response.timings.duration);
  }

  apiCheck(
    http.get(`${baseUrl}/api/ratings/summary/${gameId}`, authHeaders(token)),
    'rating summary is 200'
  );
  if (!ratingSubmitted) {
    const response = http.post(
      `${baseUrl}/api/ratings`,
      JSON.stringify({
        game_id: gameId,
        score: (userIndex % 5) + 1,
        comment: `k6-${__ENV.RUN_ID || 'manual'}-${userIndex}`,
        rater_name: `k6-rater-${userIndex}`,
      }),
      authHeaders(token)
    );
    if (apiCheck(response, 'rating created', 201)) ratingsCreated.add(1);
    ratingSubmitted = true;
  }
  sleep(1);
}

export function openUploadSession(data) {
  const index = exec.scenario.iterationInTest % UPLOAD_SESSION_COUNT;
  const response = http.post(
    `${baseUrl}/api/games/${uploadGameIds[index]}/upload-session`,
    JSON.stringify({
      fileName: `load-${__ENV.RUN_ID || 'manual'}-${index}.zip`,
      fileSize: 1024,
      clientRequestId: `load-${__ENV.RUN_ID || 'manual'}-${index}`,
    }),
    authHeaders(data.tokens[index])
  );
  if (apiCheck(response, 'upload session created', 200)) uploadSessionsCreated.add(1);
}

export default classroom;
