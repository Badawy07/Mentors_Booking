import http from 'k6/http';
import { check, sleep } from 'k6';
export const options={
  vus:10,duration:'20s',
  thresholds:{http_req_failed:['rate<0.01'],http_req_duration:['p(95)<500']}
};
export default function () {
  const base=__ENV.BASE_URL||'http://127.0.0.1:4000';
  const response=http.get(base+'/api/properties?destination=north-coast&guests=4&budget=5000');
  check(response,{'200 and catalog shape':r=>r.status===200&&Array.isArray(r.json('properties'))});
  sleep(1);
}
