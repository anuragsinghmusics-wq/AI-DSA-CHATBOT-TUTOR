import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../config/database.js';
import { submissionRepository } from '../repositories/submission.repository.js';

const TEST_EMAIL = `sub_test_${Date.now()}@deebug.io`;
const TEST_PROBLEM_ID = 'test_non_uuid_8adae4';
let testUserId = '';

afterAll(async () => {
  if (testUserId) {
    await prisma.user.deleteMany({ where: { id: testUserId } });
  }
  await prisma.$disconnect();
});

describe('submissionRepository', () => {
  it('persists and queries submissions for non-UUID LeetCode CSV problem IDs', async () => {
    const user = await prisma.user.create({
      data: {
        email: TEST_EMAIL,
        name: 'Submission Test User',
      },
    });
    testUserId = user.id;

    const ac = await submissionRepository.create({
      userId: user.id,
      problemId: TEST_PROBLEM_ID,
      problemTitle: 'Test Problem',
      difficulty: 'EASY',
      language: 'python',
      runtimeVersion: '3.12.0',
      code: 'class Solution:\n    pass',
      status: 'ACCEPTED',
      mode: 'harness',
      passedTests: 3,
      totalTests: 3,
      runtimeMs: 42,
      memoryKb: null,
      testResults: [
        { index: 1, input: 'a = 1', expected: '1', actual: '1', passed: true },
      ],
    });

    const wa = await submissionRepository.create({
      userId: user.id,
      problemId: TEST_PROBLEM_ID,
      problemTitle: 'Test Problem',
      difficulty: 'EASY',
      language: 'cpp',
      runtimeVersion: '10.2.0',
      code: 'class Solution {};',
      status: 'WRONG_ANSWER',
      mode: 'harness',
      passedTests: 1,
      totalTests: 3,
      runtimeMs: 4,
      failedTestInput: 'a = 2',
      failedExpected: '2',
      failedActual: '0',
    });

    const list = await submissionRepository.findByUserAndProblem(user.id, TEST_PROBLEM_ID);
    expect(list).toHaveLength(2);
    expect(list.map((s) => s.id)).toContain(wa.id);

    const fetched = await submissionRepository.findById(ac.id, user.id);
    expect(fetched?.testResults).toHaveLength(1);
    expect(fetched?.memoryKb).toBeNull();

    // Cross-user isolation
    expect(await submissionRepository.findById(ac.id, 'other-user-id')).toBeNull();

    const stats = await submissionRepository.getStats(user.id);
    expect(stats.solvedProblemIds).toContain(TEST_PROBLEM_ID);
    expect(stats.acceptedSubmissions).toBe(1);
  });
});
