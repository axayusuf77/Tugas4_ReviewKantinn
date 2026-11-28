import { Router } from 'express';
import { AuditLogController } from '../controllers/auditLogController.ts';
import { authenticate } from '../middlewares/auth.ts';
import { authorize } from '../middlewares/authorize.ts';
import { validate } from '../middlewares/validate.ts';
import { auditLogIdParamSchema, auditLogQuerySchema } from '../schemas/auditLogSchema.ts';

/**
 * Riwayat audit hanya untuk admin, dan hanya bisa dibaca (GET).
 * Tidak ada endpoint POST/PUT/DELETE: audit ditulis backend sendiri dan
 * bersifat append-only.
 */
export function createAuditLogRouter(
  controller: AuditLogController = new AuditLogController(),
): Router {
  const router = Router();

  router.use(authenticate, authorize('admin'));
  router.get('/', validate(auditLogQuerySchema, 'query'), controller.getAll);
  router.get('/:id', validate(auditLogIdParamSchema, 'params'), controller.getById);

  return router;
}

export const auditLogRouter = createAuditLogRouter();
