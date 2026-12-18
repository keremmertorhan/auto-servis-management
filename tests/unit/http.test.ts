import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { clientIp, isTrustedProxy } from '@/server/http';

const originalTrustProxy = process.env.TRUST_PROXY;

afterEach(() => {
  if (originalTrustProxy === undefined) {
    delete process.env.TRUST_PROXY;
  } else {
    process.env.TRUST_PROXY = originalTrustProxy;
  }
});

describe('Proxy header trust and client IP resolution', () => {
  it('ignores X-Forwarded-For and X-Real-IP when TRUST_PROXY is unset or disabled', () => {
    delete process.env.TRUST_PROXY;
    expect(isTrustedProxy()).toBe(false);

    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      headers: {
        'x-forwarded-for': '203.0.113.55',
        'x-real-ip': '198.51.100.12',
      },
    });
    expect(clientIp(req)).toBe('local');

    process.env.TRUST_PROXY = '0';
    expect(isTrustedProxy()).toBe(false);
    expect(clientIp(req)).toBe('local');
  });

  it('uses X-Real-IP or the rightmost X-Forwarded-For hop when TRUST_PROXY is enabled', () => {
    process.env.TRUST_PROXY = '1';
    expect(isTrustedProxy()).toBe(true);

    const withRealIp = new NextRequest('http://localhost:3000/api/auth/login', {
      headers: {
        'x-real-ip': '192.168.1.42',
        'x-forwarded-for': '198.51.100.99, 192.168.1.42',
      },
    });
    expect(clientIp(withRealIp)).toBe('192.168.1.42');

    // Behind a single trusted proxy, the client can spoof leading entries,
    // so the proxy-appended rightmost address must be selected.
    const withSpoofedChain = new NextRequest('http://localhost:3000/api/auth/login', {
      headers: {
        'x-forwarded-for': '1.2.3.4, 10.0.0.77',
      },
    });
    expect(clientIp(withSpoofedChain)).toBe('10.0.0.77');

    process.env.TRUST_PROXY = 'true';
    expect(isTrustedProxy()).toBe(true);
    const withoutHeaders = new NextRequest('http://localhost:3000/api/auth/login');
    expect(clientIp(withoutHeaders)).toBe('local');
  });
});
