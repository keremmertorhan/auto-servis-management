import type { JobStatus } from '@prisma/client';

/**
 * Allowed manual status transitions of a service job (finite state machine).
 * INVOICED is reachable only through invoice issuing, never manually.
 */
export const JOB_TRANSITIONS: Record<JobStatus, readonly JobStatus[]> = {
  PENDING: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['WAITING_PARTS', 'COMPLETED', 'CANCELLED'],
  WAITING_PARTS: ['IN_PROGRESS', 'CANCELLED'],
  COMPLETED: ['IN_PROGRESS'],
  INVOICED: [],
  CANCELLED: [],
};

export function canTransition(from: JobStatus, to: JobStatus): boolean {
  return JOB_TRANSITIONS[from].includes(to);
}

/** Line items may only be changed while work on the job is still open. */
export const EDITABLE_STATUSES: readonly JobStatus[] = ['PENDING', 'IN_PROGRESS', 'WAITING_PARTS'];

export function isEditable(status: JobStatus): boolean {
  return EDITABLE_STATUSES.includes(status);
}

export const ACTIVE_STATUSES: readonly JobStatus[] = ['PENDING', 'IN_PROGRESS', 'WAITING_PARTS'];
