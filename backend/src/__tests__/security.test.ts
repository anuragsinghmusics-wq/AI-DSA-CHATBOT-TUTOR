import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../config/database.js';
import { chatRepository } from '../repositories/chat.repository.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { hashPassword } from '../services/auth.service.js';

const TS = Date.now();
const USER_A_EMAIL = `sec_a_${TS}@deebug.io`;
const USER_B_EMAIL = `sec_b_${TS}@deebug.io`;
const createdUserIds: string[] = [];

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await prisma.$disconnect();
});

function mockRes() {
  const headers: Record<string, any> = {};
  const res: any = {
    statusCode: 200,
    body: null,
    setHeader(k: string, v: any) {
      headers[k] = v;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return { res, headers };
}

describe('security & isolation', () => {
  it('requireAuth rejects missing and invalid session cookies with 401', async () => {
    const { res: res1 } = mockRes();
    let nextCalled1 = false;
    await requireAuth({ headers: {} } as any, res1, () => { nextCalled1 = true; });
    expect(nextCalled1).toBe(false);
    expect(res1.statusCode).toBe(401);

    const { res: res2 } = mockRes();
    let nextCalled2 = false;
    await requireAuth({ headers: { cookie: 'deebug_session=invalid_token_xyz' } } as any, res2, () => { nextCalled2 = true; });
    expect(nextCalled2).toBe(false);
    expect(res2.statusCode).toBe(401);
  });

  it('prevents User B from reading, deleting, or sending feedback on User A chat session', async () => {
    const userA = await prisma.user.create({
      data: { email: USER_A_EMAIL, name: 'User A', passwordHash: hashPassword('StrongPass1!') },
    });
    const userB = await prisma.user.create({
      data: { email: USER_B_EMAIL, name: 'User B', passwordHash: hashPassword('StrongPass2!') },
    });
    createdUserIds.push(userA.id, userB.id);

    const sessionId = await chatRepository.findOrCreateSession(userA.id);
    const msg = await chatRepository.saveUserMessage(sessionId, 'User A secret message');

    // User A can read own session
    const ownHistory = await chatRepository.getHistoryForUser(sessionId, userA.id);
    expect(ownHistory).toHaveLength(1);

    // User B cannot read, give feedback on, or delete User A's session
    expect(await chatRepository.getHistoryForUser(sessionId, userB.id)).toBeNull();
    expect(await chatRepository.saveFeedbackForUser(msg.id, userB.id, 5, 'hijack')).toBeNull();
    expect(await chatRepository.deleteSessionForUser(sessionId, userB.id)).toBe(false);

    // Confirm session still intact for User A, then User A can delete it
    expect(await chatRepository.getHistoryForUser(sessionId, userA.id)).toHaveLength(1);
    expect(await chatRepository.deleteSessionForUser(sessionId, userA.id)).toBe(true);
  });

  it('rate limiter ignores spoofed x-user-id headers', async () => {
    let lastStatus = 200;
    for (let i = 0; i < 12; i++) {
      const { res } = mockRes();
      const req: any = {
        headers: { 'x-user-id': `spoofed-${i}` },
        ip: '203.0.113.99',
        socket: { remoteAddress: '203.0.113.99' },
      };
      await authRateLimiter(req, res, () => {});
      lastStatus = res.statusCode;
    }
    expect(lastStatus).toBe(429);
  });
});
