import { z } from 'zod';
import { ValidationError } from './errors';

const trimmed = (max: number) => z.string().trim().min(1).max(max);
const uuid = z.string().uuid();
const money = z.union([z.string(), z.number()])
  .transform(v => String(v))
  .refine(v => /^\d{1,8}(\.\d{1,2})?$/.test(v), 'Must be a positive amount with at most 2 decimals');
const quantity = z.union([z.string(), z.number()])
  .transform(v => String(v))
  .refine(v => /^\d{1,6}(\.\d{1,2})?$/.test(v) && Number(v) > 0, 'Must be a positive quantity');

export const loginSchema = z.object({
  username: trimmed(50),
  password: z.string().min(1).max(200),
});

export const listQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const customerSchema = z.object({
  fullName: trimmed(120),
  phone: z.string().trim().regex(/^[0-9 +()-]{7,20}$/, 'Invalid phone number'),
  email: z.string().trim().email().max(120).optional().or(z.literal('').transform(() => undefined)),
  address: z.string().trim().max(250).optional(),
});

export const vehicleSchema = z.object({
  customerId: uuid,
  plate: z.string().trim().toUpperCase().regex(/^[A-Z0-9 -]{4,12}$/, 'Invalid plate number'),
  vin: z.string().trim().toUpperCase().regex(/^[A-HJ-NPR-Z0-9]{17}$/, 'VIN must be 17 characters')
    .optional().or(z.literal('').transform(() => undefined)),
  brand: trimmed(50),
  model: trimmed(50),
  year: z.coerce.number().int().min(1950).max(new Date().getFullYear() + 1),
  color: z.string().trim().max(30).optional(),
});

export const jobStatusEnum = z.enum(['PENDING', 'IN_PROGRESS', 'WAITING_PARTS', 'COMPLETED', 'INVOICED', 'CANCELLED']);

export const jobListQuerySchema = listQuerySchema.extend({
  status: jobStatusEnum.optional(),
});

export const createJobSchema = z.object({
  vehicleId: uuid,
  description: trimmed(1000),
  technicianId: uuid.optional().nullable(),
  mileage: z.coerce.number().int().min(0).max(2_000_000).optional(),
});

/** Every mutation of an existing job carries the version the client last saw. */
const versioned = { version: z.coerce.number().int().min(1) };

export const changeStatusSchema = z.object({
  toStatus: jobStatusEnum,
  ...versioned,
});

export const assignSchema = z.object({
  technicianId: uuid.nullable(),
  ...versioned,
});

export const addLineItemSchema = z.object({
  partId: uuid.optional(),
  type: z.enum(['LABOR', 'PART']).optional(),
  description: z.string().trim().max(200).optional(),
  quantity,
  unitPrice: money.optional(),
  ...versioned,
});

export const removeLineItemSchema = z.object(versioned);

export const issueInvoiceSchema = z.object({
  ...versioned,
  taxRate: z.coerce.number().min(0).max(1).optional(),
});

export const invoiceListQuerySchema = listQuerySchema.extend({
  status: z.enum(['ISSUED', 'PAID', 'VOID']).optional(),
});

export const voidInvoiceSchema = z.object({
  reason: trimmed(300),
});

export function parse<T extends z.ZodTypeAny>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError('Invalid input', result.error.flatten().fieldErrors);
  }
  return result.data;
}
