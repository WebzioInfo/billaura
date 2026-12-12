import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.API_URL || 'http://localhost:4000/api';

if (BASE_URL.includes('billauraapi.webziotech.in') || BASE_URL.includes('billaura.webziotech.in')) {
  throw new Error('REFUSING TO RUN LOAD TEST AGAINST PRODUCTION URL');
}

export const options = {
  vus: 5,
  duration: '15s',
};

export default function () {
  const live = http.get(`${BASE_URL}/health/live`);
  check(live, { 'health/live is 200': (r) => r.status === 200 });

  const ready = http.get(`${BASE_URL}/health/ready`);
  check(ready, { 'health/ready is 200 or 503': (r) => r.status === 200 || r.status === 503 });

  sleep(1);
}
