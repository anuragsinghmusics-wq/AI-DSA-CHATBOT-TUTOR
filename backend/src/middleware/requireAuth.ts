import { Request, Response, NextFunction } from 'express';
import {
  authService,
  parseCookie,
  SESSION_COOKIE_NAME,
  type SafeUser,
} from '../services/auth.service.js';

export interface AuthenticatedRequest extends Request {
  user?: SafeUser;
}

/**
 * Strict authentication middleware.
 * Rejects unauthenticated requests with HTTP 401 — never falls back to a shared dev user.
 */
export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = parseCookie(req.headers.cookie, SESSION_COOKIE_NAME);
    if (!token) {
      res.status(401).json({ success: false, error: 'Authentication required' });
      return;
    }

    const user = await authService.getUserByToken(token);
    if (!user) {
      res.status(401).json({ success: false, error: 'Invalid or expired session' });
      return;
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}
