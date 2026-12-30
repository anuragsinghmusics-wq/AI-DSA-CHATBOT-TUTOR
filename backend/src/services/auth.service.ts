import crypto from 'crypto';
import { prisma } from '../config/database.js';

export const SESSION_COOKIE_NAME = 'deebug_session';
const SHORT_SESSION_MS = 24 * 60 * 60 * 1000;      // 1 day
const LONG_SESSION_MS = 7 * 24 * 60 * 60 * 1000;   // 7 days

export class AuthError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 401) {
    super(message);
    this.name = 'AuthError';
    this.statusCode = statusCode;
  }
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  createdAt: Date;
  profile?: {
    skillLevel: string;
    preferredLanguage: string;
    learningGoals: string;
  } | null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

function toSafeUser(user: any): SafeUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
    profile: user.profile
      ? {
          skillLevel: user.profile.skillLevel,
          preferredLanguage: user.profile.preferredLanguage,
          learningGoals: user.profile.learningGoals,
        }
      : null,
  };
}

export class AuthService {
  private async createSession(userId: string, rememberMe = true) {
    // Opportunistically purge expired sessions
    await prisma.authSession.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    }).catch(() => {});

    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(rawToken);
    const ttlMs = rememberMe ? LONG_SESSION_MS : SHORT_SESSION_MS;
    const expiresAt = new Date(Date.now() + ttlMs);

    await prisma.authSession.create({
      data: {
        tokenHash,
        userId,
        expiresAt,
      },
    });

    return { rawToken, expiresAt, maxAgeSeconds: Math.floor(ttlMs / 1000) };
  }

  async register(input: {
    name: string;
    email: string;
    password: string;
    preferredLanguage?: string;
    rememberMe?: boolean;
  }) {
    const email = input.email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AuthError('An account with this email already exists.', 409);
    }

    const user = await prisma.user.create({
      data: {
        name: input.name.trim(),
        email,
        passwordHash: hashPassword(input.password),
        profile: {
          create: {
            skillLevel: 'INTERMEDIATE',
            preferredLanguage: input.preferredLanguage || 'cpp',
            learningGoals: 'Master algorithm patterns and problem solving',
          },
        },
      },
      include: { profile: true },
    });

    const session = await this.createSession(user.id, input.rememberMe ?? true);
    return { user: toSafeUser(user), session };
  }

  async login(input: {
    email: string;
    password: string;
    rememberMe?: boolean;
  }) {
    const email = input.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      include: { profile: true },
    });

    if (!user || !user.passwordHash) {
      throw new AuthError('Invalid email or password.', 401);
    }

    if (!verifyPassword(input.password, user.passwordHash)) {
      throw new AuthError('Invalid email or password.', 401);
    }

    const session = await this.createSession(user.id, input.rememberMe ?? true);
    return { user: toSafeUser(user), session };
  }

  async demoLogin(rememberMe = true) {
    const email = 'dev@deebug.io';
    let user = await prisma.user.findUnique({
      where: { email },
      include: { profile: true },
    });

    if (!user) {
      user = await prisma.user.create({
        data: {
          email,
          name: 'Alex (DSA Learner)',
          profile: {
            create: {
              skillLevel: 'INTERMEDIATE',
              preferredLanguage: 'cpp',
              learningGoals: 'Master algorithm patterns and problem solving',
            },
          },
        },
        include: { profile: true },
      });
    }

    const session = await this.createSession(user.id, rememberMe);
    return { user: toSafeUser(user), session };
  }

  async getUserByToken(rawToken: string | null): Promise<SafeUser | null> {
    if (!rawToken) return null;
    const tokenHash = hashToken(rawToken);
    const session = await prisma.authSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: { profile: true },
        },
      },
    });

    if (!session) return null;
    if (session.expiresAt.getTime() < Date.now()) {
      await prisma.authSession.delete({ where: { id: session.id } }).catch(() => {});
      return null;
    }

    return toSafeUser(session.user);
  }

  async logout(rawToken: string | null): Promise<void> {
    if (!rawToken) return;
    const tokenHash = hashToken(rawToken);
    await prisma.authSession.deleteMany({ where: { tokenHash } });
  }
}

export const authService = new AuthService();
