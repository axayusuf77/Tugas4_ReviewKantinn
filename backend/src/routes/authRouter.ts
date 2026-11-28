import { Router } from 'express';
import { AuthController } from '../controllers/authController.ts';
import { validate } from '../middlewares/validate.ts';
import { authenticate } from '../middlewares/auth.ts';
import { loginSchema, registerSchema } from '../schemas/authSchema.ts';

export function createAuthRouter(authController: AuthController = new AuthController()): Router {
  const router = Router();

  router.post('/register', validate(registerSchema, 'body'), authController.register);
  router.post('/login', validate(loginSchema, 'body'), authController.login);
  router.post('/logout', authenticate, authController.logout);
  router.get('/me', authenticate, authController.getMe);

  return router;
}

export const authRouter = createAuthRouter();
