import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../config/database.js';
import { authService, hashPassword, verifyPassword, AuthError } from '../services/auth.service.js';

const TEST_EMAIL = `auth_test_${Date.now()}@deebug.io`;

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: TEST_EMAIL } });
  await prisma.$disconnect();
});

describe('auth.service', () => {
  it('hashes and verifies passwords with scrypt + timingSafeEqual', () => {
    const hash = hashPassword('MySecurePass!1');
    expect(hash).toContain(':');
    expect(verifyPassword('MySecurePass!1', hash)).toBe(true);
    expect(verifyPassword('WrongPassword', hash)).toBe(false);
  });

  it('registers, rejects duplicates, logs in, resolves session, and logs out', async () => {
    const reg = await authService.register({
      name: 'Auth Test User',
      email: TEST_EMAIL,
      password: 'Password123!',
      preferredLanguage: 'python',
    });
    expect(reg.user.email).toBe(TEST_EMAIL);
    expect(reg.user.profile?.preferredLanguage).toBe('python');
    expect((reg.user as any).passwordHash).toBeUndefined();

    // Duplicate email rejected
    await expect(
      authService.register({
        name: 'Dup User',
        email: TEST_EMAIL,
        password: 'Password123!',
      })
    ).rejects.toThrow(AuthError);

    // Wrong password rejected
    await expect(
      authService.login({ email: TEST_EMAIL, password: 'wrong' })
    ).rejects.toThrow(AuthError);

    // Valid login + session resolve + logout
    const login = await authService.login({ email: TEST_EMAIL, password: 'Password123!' });
    const me = await authService.getUserByToken(login.session.rawToken);
    expect(me?.id).toBe(reg.user.id);

    await authService.logout(login.session.rawToken);
    const afterLogout = await authService.getUserByToken(login.session.rawToken);
    expect(afterLogout).toBeNull();
  });
});
