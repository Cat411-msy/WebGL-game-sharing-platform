import http from 'k6/http';
import { check } from 'k6';

export const options = {
  vus: 1,
  duration: '10s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

const baseUrl = __ENV.BASE_URL || 'http://host.docker.internal:3001';

export default function () {
  const response = http.get(`${baseUrl}/health/live`);
  check(response, {
    'liveness returns 200': (result) => result.status === 200,
  });
}
