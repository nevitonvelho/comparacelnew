import http from 'k6/http';
import { check, sleep } from 'k6';
const base = (__ENV.LOAD_BASE_URL || '').replace(/\/$/, '');
if (!base || !__ENV.LOAD_TOKEN || !__ENV.LOAD_PRODUCT_ID) throw new Error('Explicit staging URL, fixture token and product ID required');
export const options = {
  vus: Number(__ENV.LOAD_VUS || 10), duration: __ENV.LOAD_DURATION || '60s',
  summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: {http_req_failed: ['rate<0.01']},
};
export default function () {
  const headers = {'Content-Type': 'application/json', Authorization: `Bearer ${__ENV.LOAD_TOKEN}`};
  const requests = [
    ['get', {paths: [`products/${__ENV.LOAD_PRODUCT_ID}`]}],
    ['query', {collection: 'products', limit: 50, order: [{field: '__name__', direction: 'asc'}]}],
    ['count', {collection: 'products'}],
  ];
  for (const [action, payload] of requests) {
    const response = http.post(`${base}/api/v1/internal/${action}`, JSON.stringify(payload), {headers, tags: {name: action}});
    check(response, {[`${action} status 200`]: r => r.status === 200});
  }
  sleep(0.1);
}
