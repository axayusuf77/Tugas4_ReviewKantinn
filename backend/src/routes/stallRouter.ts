import { Router } from 'express';
import { StallController } from '../controllers/stallController.ts';
import { ReviewController } from '../controllers/reviewController.ts';
import { validate } from '../middlewares/validate.ts';
import { authenticate } from '../middlewares/auth.ts';
import { authorize } from '../middlewares/authorize.ts';
import {
  createStallSchema,
  idParamSchema,
  stallQuerySchema,
  updateStallSchema,
} from '../schemas/stallSchema.ts';
import { createReviewSchema } from '../schemas/reviewSchema.ts';

export function createStallRouter(
  stallController: StallController = new StallController(),
  reviewController: ReviewController = new ReviewController(),
): Router {
  const stallRouter = Router();

  // Route publik
  stallRouter.get('/', validate(stallQuerySchema, 'query'), stallController.getStalls);
  stallRouter.get('/:id', validate(idParamSchema, 'params'), stallController.getStallById);

  // Route terlindungi (Owner & Admin)
  stallRouter.post(
    '/',
    authenticate,
    authorize('owner', 'admin'),
    validate(createStallSchema, 'body'),
    stallController.createStall,
  );

  stallRouter.put(
    '/:id',
    authenticate,
    authorize('owner', 'admin'),
    validate(idParamSchema, 'params'),
    validate(updateStallSchema, 'body'),
    stallController.updateStall,
  );

  // Route terlindungi (semua role yang login)
  stallRouter.post(
    '/:id/reviews',
    authenticate,
    validate(idParamSchema, 'params'),
    validate(createReviewSchema, 'body'),
    reviewController.createReview,
  );

  // Route khusus Admin
  stallRouter.delete(
    '/:id',
    authenticate,
    authorize('admin'),
    validate(idParamSchema, 'params'),
    stallController.deleteStall,
  );

  return stallRouter;
}

export const stallRouter = createStallRouter();