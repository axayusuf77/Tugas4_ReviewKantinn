import { z } from 'zod';

function positiveInt(name: string) {
  return z.coerce
    .number({ invalid_type_error: `${name} harus berupa angka` })
    .int(`${name} harus bilangan bulat`)
    .positive(`${name} harus lebih dari 0`);
}

/** YYYY-MM-DD dan benar-benar ada di kalender (2026-02-30 ditolak). */
function dateOnly(name: string) {
  return z
    .string({ invalid_type_error: `${name} harus berupa teks tanggal` })
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${name} harus berformat YYYY-MM-DD`)
    .refine((value) => {
      const [year, month, day] = value.split('-').map(Number);
      const date = new Date(Date.UTC(year, month - 1, day));
      return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
      );
    }, `${name} bukan tanggal yang valid`);
}

const queryShape = {
  page: positiveInt('page').default(1),
  pageSize: positiveInt('pageSize').max(100, 'pageSize maksimal 100').default(20),
  action: z.string().min(1, 'action tidak boleh kosong').max(50, 'action maksimal 50 karakter').optional(),
  targetTable: z
    .string()
    .min(1, 'targetTable tidak boleh kosong')
    .max(50, 'targetTable maksimal 50 karakter')
    .optional(),
  targetId: positiveInt('targetId').optional(),
  userId: positiveInt('userId').optional(),
  from: dateOnly('from').optional(),
  to: dateOnly('to').optional(),
};

const knownKeys = new Set(Object.keys(queryShape));

const baseQuerySchema = z.object(queryShape);

export type AuditLogQuery = z.infer<typeof baseQuerySchema>;

/**
 * Query GET /api/audit-logs.
 * - parameter yang tidak dikenal ditolak (400)
 * - from tidak boleh lebih besar dari to (400)
 */
export const auditLogQuerySchema = baseQuerySchema.passthrough().superRefine((value, ctx) => {
  for (const key of Object.keys(value)) {
    if (!knownKeys.has(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: `Parameter '${key}' tidak dikenal`,
      });
    }
  }

  // Format YYYY-MM-DD bisa dibandingkan sebagai teks.
  if (value.from && value.to && value.from > value.to) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['from'],
      message: 'from tidak boleh lebih besar dari to',
    });
  }
});

export const auditLogIdParamSchema = z.object({
  id: positiveInt('id'),
});

export type AuditLogIdParam = z.infer<typeof auditLogIdParamSchema>;
