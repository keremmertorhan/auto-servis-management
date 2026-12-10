import { NextResponse } from 'next/server';
import { route, readJson, clientIp } from '@/server/http';
import { login } from '@/server/services/authService';
import { SESSION_COOKIE } from '@/server/auth/session';

export const POST = route(async request => {
  const { session, user } = await login(await readJson(request), clientIp(request));
  const response = NextResponse.json({ user });
  response.cookies.set(SESSION_COOKIE, session.token, {
    httpOnly: true, // not readable from JavaScript (mitigates XSS token theft)
    sameSite: 'lax', // not sent on cross-site POST requests (mitigates CSRF)
    secure: process.env.NODE_ENV === 'production' && process.env.INSECURE_COOKIES !== '1',
    path: '/',
    expires: session.expiresAt,
  });
  return response;
});
