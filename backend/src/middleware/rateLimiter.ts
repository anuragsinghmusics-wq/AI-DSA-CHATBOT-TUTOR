import { Response, NextFunction } from 'express';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import type { AuthenticatedRequest } from './requireAuth.js';

interface RateLimitData {
  count: number;
  expiresAt: number;
}

const cache = new Map<string, RateLimitData>();
const MAX_CACHE_ENTRIES = 10_000;

function pruneExpired(now: number) {
  if (cache.size < MAX_CACHE_ENTRIES) return;
  for (const [k, v] of cache) {
    if (v.expiresAt < now) cache.delete(k);
  }
}

function createLimiter(prefix: string, windowMs: number, maxRequests: number) {
  return async function limiter(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      // Never trust client-supplied x-user-id headers; key on verified session user or IP.
      const identifier = req.user?.id || req.ip || req.socket.remoteAddress || 'anonymous';
      const key = `${prefix}:${identifier}`;
      const now = Date.now();
      pruneExpired(now);

      let record = cache.get(key);
      if (!record || record.expiresAt < now) {
        record = { count: 1, expiresAt: now + windowMs };
        cache.set(key, record);
      } else {
        record.count += 1;
      }

      const current = record.count;
      const ttl = Math.max(0, record.expiresAt - now);

      res.setHeader('X-RateLimit-Limit', maxRequests);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - current));

      if (current > maxRequests) {
        res.setHeader('Retry-After', Math.ceil(ttl / 1000));
        res.status(429).json({
          success: false,
          error: 'Too many requests. Please slow down.',
          retryAfterMs: ttl,
        });
        return;
      }

      next();
    } catch (err) {
      logger.warn('Rate limiter failed, allowing request through', err);
      next();
    }
  };
}

/**
 * General API rate limiter (uses RATE_LIMIT_WINDOW_MS / RATE_LIMIT_MAX_REQUESTS).
 */
export const rateLimiter = createLimiter(
  'api',
  env.RATE_LIMIT_WINDOW_MS,
  env.RATE_LIMIT_MAX_REQUESTS
);

/**
 * Stricter rate limiter for login/register/demo endpoints to deter brute force.
 */
export const authRateLimiter = createLimiter(
  'auth',
  60_000,
  10
);
