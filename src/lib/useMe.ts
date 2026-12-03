'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export type Me = {
  user: { id: string; username: string; fullName: string; role: 'ADMIN' | 'RECEPTIONIST' | 'TECHNICIAN'; locationId: string };
  permissions: string[];
};

export function useMe() {
  const q = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/api/auth/me'), staleTime: 60_000 });
  const can = (p: string) => q.data?.permissions.includes(p) ?? false;
  return { ...q, me: q.data?.user, can };
}
