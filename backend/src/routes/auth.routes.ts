import { Router } from 'express';
import { z } from 'zod';
import { authController } from '../controllers/auth.controller.js';
import { validateBody } from '../middleware/validation.js';
import { rateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  preferredLanguage: z.string().optional(),
  rememberMe: z.boolean().optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().optional(),
});

router.post('/register', rateLimiter, validateBody(registerSchema), (req, res) =>
  authController.register(req, res)
);

router.post('/login', rateLimiter, validateBody(loginSchema), (req, res) =>
  authController.login(req, res)
);

router.post('/demo', rateLimiter, (req, res) => authController.demoLogin(req, res));

router.post('/logout', (req, res) => authController.logout(req, res));

router.get('/me', (req, res) => authController.me(req, res));

export default router;
