import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/server/db';
import { hashPassword } from '@/server/auth/password';
import { resetLoginThrottle } from '@/server/services/authService';
import { addLineItem, changeStatus, createJob } from '@/server/services/jobService';
import { resetDb, type Fixture } from '../helpers';

// In-memory cookie jar passed to mocked `next/headers` so Next.js Route Handlers
// execute directly against the test PostgreSQL database in Vitest.
const cookieJar = new Map<string, string>();

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = cookieJar.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
  }),
}));

import { proxy } from '@/proxy';
import { GET as healthGet } from '@/app/api/health/route';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as meGet } from '@/app/api/auth/me/route';
import { GET as invoicesGet } from '@/app/api/invoices/route';
import { GET as monthlyReportGet } from '@/app/api/reports/monthly/route';
import { POST as issueInvoicePost } from '@/app/api/jobs/[id]/invoice/route';

let f: Fixture;

function req(url: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  return new NextRequest(url, {
    method: init.method ?? 'GET',
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
}

function captureSessionCookie(setCookieHeader: string | null): string {
  expect(setCookieHeader).toBeTruthy();
  const match = /as_session=([^;]+)/.exec(setCookieHeader!);
  expect(match).toBeTruthy();
  const token = match![1];
  cookieJar.set('as_session', token);
  return token;
}

const originalTrustProxy = process.env.TRUST_PROXY;

beforeEach(async () => {
  cookieJar.clear();
  resetLoginThrottle();
  delete process.env.TRUST_PROXY;
  f = await resetDb();
  const pwHash = await hashPassword('Secret123!');
  await prisma.user.updateMany({
    where: { username: { in: ['admin', 'tech'] } },
    data: { passwordHash: pwHash },
  });
});

afterEach(() => {
  if (originalTrustProxy === undefined) {
    delete process.env.TRUST_PROXY;
  } else {
    process.env.TRUST_PROXY = originalTrustProxy;
  }
});

describe('HTTP transport, proxy, CSRF, and cookie security', () => {
  it('TC-HTTP-01: proxy redirects unauthenticated dashboard visits and authenticated root visits', () => {
    const noCookieDash = proxy(new NextRequest('http://localhost:3000/dashboard'));
    expect(noCookieDash.status).toBe(307);
    expect(noCookieDash.headers.get('location')).toBe('http://localhost:3000/');

    const withCookieRoot = proxy(new NextRequest('http://localhost:3000/', {
      headers: { cookie: 'as_session=dummy-token' },
    }));
    expect(withCookieRoot.status).toBe(307);
    expect(withCookieRoot.headers.get('location')).toBe('http://localhost:3000/dashboard');

    const withCookieDash = proxy(new NextRequest('http://localhost:3000/dashboard', {
      headers: { cookie: 'as_session=dummy-token' },
    }));
    expect(withCookieDash.status).toBe(200);
  });

  it('TC-HTTP-02: GET /api/health returns 200 with Server-Timing and Cache-Control headers', async () => {
    const res = await healthGet(req('http://localhost:3000/api/health'), undefined);
    expect(res.status).toBe(200);
    expect(res.headers.get('server-timing')).toMatch(/^app;dur=/);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect((await res.json()).status).toBe('ok');
  });

  it('TC-HTTP-03: login sets HttpOnly SameSite=Lax cookie, authenticates /me, and logout invalidates session', async () => {
    const loginRes = await loginPost(
      req('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { host: 'localhost:3000', origin: 'http://localhost:3000' },
        body: { username: 'admin', password: 'Secret123!' },
      }),
      undefined,
    );
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get('set-cookie');
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=lax/i);
    expect(setCookie).toMatch(/Path=\//i);
    captureSessionCookie(setCookie);

    const meRes = await meGet(req('http://localhost:3000/api/auth/me'), undefined);
    expect(meRes.status).toBe(200);
    expect((await meRes.json()).user.role).toBe('ADMIN');

    const logoutRes = await logoutPost(req('http://localhost:3000/api/auth/logout', { method: 'POST' }), undefined);
    expect(logoutRes.status).toBe(200);

    // Even if the client replays the old token, server-side revocation rejects it.
    const afterLogout = await meGet(req('http://localhost:3000/api/auth/me'), undefined);
    expect(afterLogout.status).toBe(401);
  });

  it('TC-HTTP-04: CSRF origin check rejects cross-origin mutating requests with 403', async () => {
    const blocked = await loginPost(
      req('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { host: 'localhost:3000', origin: 'https://evil.example' },
        body: { username: 'admin', password: 'Secret123!' },
      }),
      undefined,
    );
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).error.code).toBe('FORBIDDEN');
  });

  it('TC-HTTP-05: route handlers enforce RBAC (403 for technician on invoices and CSV; 200 CSV for admin)', async () => {
    const techLogin = await loginPost(
      req('http://localhost:3000/api/auth/login', { method: 'POST', body: { username: 'tech', password: 'Secret123!' } }),
      undefined,
    );
    captureSessionCookie(techLogin.headers.get('set-cookie'));

    const techInv = await invoicesGet(req('http://localhost:3000/api/invoices'), undefined);
    expect(techInv.status).toBe(403);
    const techCsv = await monthlyReportGet(req('http://localhost:3000/api/reports/monthly?format=csv&months=6'), undefined);
    expect(techCsv.status).toBe(403);

    const adminLogin = await loginPost(
      req('http://localhost:3000/api/auth/login', { method: 'POST', body: { username: 'admin', password: 'Secret123!' } }),
      undefined,
    );
    captureSessionCookie(adminLogin.headers.get('set-cookie'));

    const adminCsv = await monthlyReportGet(req('http://localhost:3000/api/reports/monthly?format=csv&months=6'), undefined);
    expect(adminCsv.status).toBe(200);
    expect(adminCsv.headers.get('content-type')).toContain('text/csv');
    expect(await adminCsv.text()).toContain('month,completed_jobs,invoiced_jobs,invoiced_revenue_try,paid_revenue_try');
  });

  it('TC-HTTP-06: POST /api/jobs/[id]/invoice returns 409 VERSION_CONFLICT for stale job version', async () => {
    const job = await createJob(f.reception, { vehicleId: f.vehicle.id, description: 'Brake service', technicianId: f.tech.id });
    let v = job.version;
    ({ version: v } = await changeStatus(f.tech, job.id, { toStatus: 'IN_PROGRESS', version: v }));
    ({ version: v } = await addLineItem(f.tech, job.id, { partId: f.oil.id, quantity: '1', version: v }));
    ({ version: v } = await changeStatus(f.tech, job.id, { toStatus: 'COMPLETED', version: v }));

    const adminLogin = await loginPost(
      req('http://localhost:3000/api/auth/login', { method: 'POST', body: { username: 'admin', password: 'Secret123!' } }),
      undefined,
    );
    captureSessionCookie(adminLogin.headers.get('set-cookie'));

    const staleRes = await issueInvoicePost(
      req(`http://localhost:3000/api/jobs/${job.id}/invoice`, { method: 'POST', body: { version: v - 1 } }),
      { params: Promise.resolve({ id: job.id }) },
    );
    expect(staleRes.status).toBe(409);
    expect((await staleRes.json()).error.code).toBe('VERSION_CONFLICT');
  });

  it('TC-HTTP-07: spoofed X-Forwarded-For and X-Forwarded-Host headers are ignored when TRUST_PROXY is unset', async () => {
    delete process.env.TRUST_PROXY;

    // Rotating X-Forwarded-For on every failed attempt must NOT evade throttling.
    for (let i = 1; i <= 5; i++) {
      const failRes = await loginPost(
        req('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: { 'x-forwarded-for': `198.51.100.${i}` },
          body: { username: 'admin', password: 'wrong-password' },
        }),
        undefined,
      );
      expect(failRes.status).toBe(401);
    }

    const bypassAttempt = await loginPost(
      req('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.99' },
        body: { username: 'admin', password: 'Secret123!' },
      }),
      undefined,
    );
    expect(bypassAttempt.status).toBe(429);
    expect(Number(bypassAttempt.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);

    // Untrusted X-Forwarded-Host must NOT bypass CSRF origin validation.
    const spoofedHostCsrf = await loginPost(
      req('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          'x-forwarded-host': 'evil.example',
          origin: 'https://evil.example',
        },
        body: { username: 'tech', password: 'Secret123!' },
      }),
      undefined,
    );
    expect(spoofedHostCsrf.status).toBe(403);
  });

  it('TC-HTTP-08: per-IP login isolation uses the proxy-appended address when TRUST_PROXY=1', async () => {
    process.env.TRUST_PROXY = '1';

    for (let i = 0; i < 5; i++) {
      const failRes = await loginPost(
        req('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: { 'x-forwarded-for': '10.0.0.99' },
          body: { username: 'admin', password: 'wrong-password' },
        }),
        undefined,
      );
      expect(failRes.status).toBe(401);
    }

    // Even if the locked client prepends a spoofed leading IP, the proxy-appended rightmost IP stays throttled.
    const spoofedLeading = await loginPost(
      req('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.99' },
        body: { username: 'admin', password: 'Secret123!' },
      }),
      undefined,
    );
    expect(spoofedLeading.status).toBe(429);

    // A legitimate administrator behind the same proxy on a different IP can still log in.
    const legitimateRes = await loginPost(
      req('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.10' },
        body: { username: 'admin', password: 'Secret123!' },
      }),
      undefined,
    );
    expect(legitimateRes.status).toBe(200);
  });
});
