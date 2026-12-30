import { Request, Response } from 'express';
import {
  authService,
  AuthError,
  parseCookie,
  SESSION_COOKIE_NAME,
} from '../services/auth.service.js';
import { logger } from '../utils/logger.js';

function setSessionCookie(res: Response, token: string, maxAgeSeconds: number) {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export class AuthController {
  async register(req: Request, res: Response): Promise<void> {
    try {
      const { name, email, password, preferredLanguage, rememberMe } = req.body as {
        name: string;
        email: string;
        password: string;
        preferredLanguage?: string;
        rememberMe?: boolean;
      };

      const { user, session } = await authService.register({
        name,
        email,
        password,
        preferredLanguage,
        rememberMe,
      });

      setSessionCookie(res, session.rawToken, session.maxAgeSeconds);
      res.status(201).json({ success: true, data: { user } });
    } catch (error) {
      if (error instanceof AuthError) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return;
      }
      logger.error('Register error', { error });
      res.status(500).json({ success: false, error: 'Registration failed' });
    }
  }

  async login(req: Request, res: Response): Promise<void> {
    try {
      const { email, password, rememberMe } = req.body as {
        email: string;
        password: string;
        rememberMe?: boolean;
      };

      const { user, session } = await authService.login({
        email,
        password,
        rememberMe,
      });

      setSessionCookie(res, session.rawToken, session.maxAgeSeconds);
      res.json({ success: true, data: { user } });
    } catch (error) {
      if (error instanceof AuthError) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return;
      }
      logger.error('Login error', { error });
      res.status(500).json({ success: false, error: 'Sign in failed' });
    }
  }

  async demoLogin(req: Request, res: Response): Promise<void> {
    const demoEnabled =
      process.env.ENABLE_DEMO_LOGIN === 'true' ||
      (process.env.ENABLE_DEMO_LOGIN !== 'false' && process.env.NODE_ENV !== 'production');
    if (!demoEnabled) {
      res.status(403).json({
        success: false,
        error: 'Demo sign-in is disabled in production.',
      });
      return;
    }

    try {
      const { rememberMe } = (req.body || {}) as { rememberMe?: boolean };
      const { user, session } = await authService.demoLogin(rememberMe ?? true);
      setSessionCookie(res, session.rawToken, session.maxAgeSeconds);
      res.json({ success: true, data: { user } });
    } catch (error) {
      logger.error('Demo login error', { error });
      res.status(500).json({ success: false, error: 'Demo sign in failed' });
    }
  }

  async logout(req: Request, res: Response): Promise<void> {
    try {
      const token = parseCookie(req.headers.cookie, SESSION_COOKIE_NAME);
      await authService.logout(token);
      clearSessionCookie(res);
      res.json({ success: true });
    } catch (error) {
      logger.error('Logout error', { error });
      clearSessionCookie(res);
      res.json({ success: true });
    }
  }

  async me(req: Request, res: Response): Promise<void> {
    try {
      const token = parseCookie(req.headers.cookie, SESSION_COOKIE_NAME);
      const user = await authService.getUserByToken(token);
      if (!user) {
        res.status(401).json({ success: false, error: 'Not authenticated' });
        return;
      }
      res.json({ success: true, data: { user } });
    } catch (error) {
      logger.error('Auth me error', { error });
      res.status(500).json({ success: false, error: 'Failed to check session' });
    }
  }
}

export const authController = new AuthController();
