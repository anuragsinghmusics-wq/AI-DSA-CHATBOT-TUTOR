import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../config/database.js';
import { submissionRepository } from '../repositories/submission.repository.js';
import { getDevUser } from '../controllers/user.controller.js';

const TEST_PROBLEM_ID = 'test_non_uuid_8adae4';
const createdIds: string[] = [];

afterAll(async () => {
  if (createdIds.length > 0) {
    await prisma.submission.deleteMany({
      where: { id: { in: createdIds } },
    });
  }
  await prisma.$disconnect();
});

describe('submissionRepository', () => {
  it('persists and queries submissions for non-UUID LeetCode CSV problem IDs', async () => {
    const user = await getDevUser();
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
    createdIds.push(ac.id);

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
    createdIds.push(wa.id);

    const list = await submissionRepository.findByUserAndProblem(user.id, TEST_PROBLEM_ID);
    expect(list.length).toBeGreaterThanOrEqual(2);
    const fetched = await submissionRepository.findById(ac.id, user.id);
    expect(fetched?.testResults).toHaveLength(1);
    expect(fetched?.memoryKb).toBeNull();

    const stats = await submissionRepository.getStats(user.id);
    expect(stats.solvedProblemIds).toContain(TEST_PROBLEM_ID);
    expect(stats.acceptedSubmissions).toBeGreaterThanOrEqual(1);
  });
});
