import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { route } from '@/server/http';
import { deleteSession, SESSION_COOKIE } from '@/server/auth/session';

export const POST = route(async () => {
  const store = await cookies();
  await deleteSession(store.get(SESSION_COOKIE)?.value);
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE);
  return response;
});
