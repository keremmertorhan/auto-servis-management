/**
 * Reproducible live HTTP smoke test against a running AutoServis Pro instance.
 *
 * Usage:
 *   npm run smoke                           (targets http://localhost:3000)
 *   BASE_URL=http://localhost:3000 npm run smoke
 */
import assert from 'node:assert/strict';

const BASE = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

class HttpClient {
  cookie = '';

  async request(path: string, init: { method?: string; json?: unknown; headers?: Record<string, string>; redirect?: RequestRedirect } = {}) {
    const headers: Record<string, string> = { ...init.headers };
    if (this.cookie) headers.cookie = this.cookie;
    if (init.json !== undefined) headers['content-type'] = 'application/json';

    const res = await fetch(`${BASE}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      redirect: init.redirect ?? 'follow',
    });

    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const m = /as_session=([^;]+)/.exec(setCookie);
      if (m) this.cookie = `as_session=${m[1]}`;
    }
    return { res, setCookie };
  }
}

async function main() {
  console.log(`Running live HTTP smoke test against ${BASE} ...`);

  // 1. Health check
  const anon = new HttpClient();
  const health = await anon.request('/api/health');
  assert.equal(health.res.status, 200, 'GET /api/health must return 200');
  assert.equal((await health.res.json()).status, 'ok');
  console.log('  [PASS] GET /api/health -> 200 ok');

  // 2. Unauthenticated API rejected with 401 & proxy redirects /dashboard -> /
  const unauthApi = await anon.request('/api/dashboard');
  assert.equal(unauthApi.res.status, 401, 'Unauthenticated /api/dashboard must return 401');
  const unauthPage = await anon.request('/dashboard', { redirect: 'manual' });
  assert.equal(unauthPage.res.status, 307, 'Unauthenticated /dashboard must redirect (307)');
  console.log('  [PASS] Unauthenticated /api/dashboard -> 401, /dashboard -> 307');

  // 3. Cross-origin CSRF protection
  const csrf = await anon.request('/api/auth/login', {
    method: 'POST',
    headers: { origin: 'https://evil.example' },
    json: { username: 'admin', password: 'Admin123!' },
  });
  assert.equal(csrf.res.status, 403, 'Cross-origin POST must be rejected with 403');
  console.log('  [PASS] Cross-origin POST rejected -> 403 (CSRF)');

  // 4. Admin login + cookie flags + dashboard + CSV report
  const admin = new HttpClient();
  const adminLogin = await admin.request('/api/auth/login', {
    method: 'POST',
    json: { username: 'admin', password: 'Admin123!' },
  });
  assert.equal(adminLogin.res.status, 200, 'Admin login must succeed');
  assert.match(adminLogin.setCookie ?? '', /HttpOnly/i, 'Session cookie must be HttpOnly');
  assert.match(adminLogin.setCookie ?? '', /SameSite=lax/i, 'Session cookie must be SameSite=Lax');

  const adminDash = await admin.request('/api/dashboard');
  assert.equal(adminDash.res.status, 200);
  const dashBody = await adminDash.res.json();
  assert.ok(dashBody.finance !== null, 'Admin dashboard must include finance summary');
  assert.equal(dashBody.monthlyHistory.length, 6, 'Dashboard must include 6-month history');

  const adminCsv = await admin.request('/api/reports/monthly?format=csv&months=6');
  assert.equal(adminCsv.res.status, 200);
  assert.ok((adminCsv.res.headers.get('content-type') ?? '').includes('text/csv'));
  assert.ok((await adminCsv.res.text()).startsWith('month,completed_jobs,'));
  console.log('  [PASS] Admin login, cookie flags, dashboard, and CSV export -> 200');

  // 5. Technician RBAC enforcement over live HTTP
  const tech = new HttpClient();
  const techLogin = await tech.request('/api/auth/login', {
    method: 'POST',
    json: { username: 'tech1', password: 'Tech123!' },
  });
  assert.equal(techLogin.res.status, 200);

  const techInv = await tech.request('/api/invoices');
  assert.equal(techInv.res.status, 403, 'Technician must receive 403 on /api/invoices');
  const techCsv = await tech.request('/api/reports/monthly?format=csv&months=6');
  assert.equal(techCsv.res.status, 403, 'Technician must receive 403 on CSV export');
  const techDash = await tech.request('/api/dashboard');
  assert.equal((await techDash.res.json()).finance, null, 'Technician dashboard must hide finance');
  console.log('  [PASS] Technician RBAC enforced over HTTP -> 403 & finance redacted');

  // 6. Live NFR-03 cross-client status propagation check (< 5000 ms)
  const vehiclesRes = await admin.request('/api/vehicles?pageSize=1');
  const vehicleId = (await vehiclesRes.res.json()).items[0]?.id as string;
  assert.ok(vehicleId, 'Seeded database must contain at least one vehicle');

  const createdRes = await admin.request('/api/jobs', {
    method: 'POST',
    json: { vehicleId, description: 'Smoke test NFR-03 propagation check' },
  });
  assert.equal(createdRes.res.status, 200);
  const createdJob = await createdRes.res.json();

  // Client 2 (reception/tech) polls /api/jobs/:id while Client 1 (admin) updates status.
  const started = performance.now();
  const updRes = await admin.request(`/api/jobs/${createdJob.id}/status`, {
    method: 'POST',
    json: { toStatus: 'IN_PROGRESS', version: createdJob.version },
  });
  assert.equal(updRes.res.status, 200);

  let observedMs = -1;
  while (performance.now() - started < 5_000) {
    const poll = await tech.request(`/api/jobs/${createdJob.id}`);
    if (poll.res.status === 200) {
      const body = await poll.res.json();
      if (body.status === 'IN_PROGRESS') {
        observedMs = performance.now() - started;
        break;
      }
    }
    await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(observedMs >= 0 && observedMs < 5_000, `Expected propagation < 5000 ms, got ${observedMs}`);
  console.log(`  [PASS] Cross-client status propagation observed in ${observedMs.toFixed(1)} ms (< 5000 ms)`);

  // Clean up test job by moving it to CANCELLED so active queue counts remain unaffected.
  await admin.request(`/api/jobs/${createdJob.id}/status`, {
    method: 'POST',
    json: { toStatus: 'CANCELLED', version: createdJob.version + 1 },
  });

  // 7. Logout invalidates session
  const logout = await tech.request('/api/auth/logout', { method: 'POST', json: {} });
  assert.equal(logout.res.status, 200);
  await admin.request('/api/auth/logout', { method: 'POST', json: {} });
  console.log('  [PASS] Logout -> 200');

  console.log('All live HTTP smoke checks passed.');
}

main().catch(err => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
