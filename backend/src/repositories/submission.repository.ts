import { prisma } from '../config/database.js';
import type {
  ExecutionStatus,
  SubmissionData,
  SubmissionStats,
  TestCaseResult,
} from '../types/index.js';

function toSubmissionData(row: any): SubmissionData {
  let testResults: TestCaseResult[] = [];
  if (row.testResultsJson) {
    try {
      testResults = JSON.parse(row.testResultsJson) as TestCaseResult[];
    } catch {
      testResults = [];
    }
  }

  return {
    id: row.id,
    userId: row.userId,
    problemId: row.problemId,
    problemTitle: row.problemTitle,
    difficulty: row.difficulty,
    language: row.language,
    runtimeVersion: row.runtimeVersion,
    code: row.code,
    status: row.status as ExecutionStatus,
    mode: (row.mode === 'raw' ? 'raw' : 'harness'),
    passedTests: row.passedTests,
    totalTests: row.totalTests,
    runtimeMs: row.runtimeMs,
    wallTimeMs: row.wallTimeMs,
    memoryKb: row.memoryKb,
    compileOutput: row.compileOutput,
    stdout: row.stdout,
    stderr: row.stderr,
    failedTestInput: row.failedTestInput,
    failedExpected: row.failedExpected,
    failedActual: row.failedActual,
    testResults,
    createdAt: row.createdAt,
  };
}

export class SubmissionRepository {
  async create(data: {
    userId: string;
    problemId: string;
    problemTitle: string;
    difficulty: string;
    language: string;
    runtimeVersion?: string | null;
    code: string;
    status: ExecutionStatus;
    mode: 'harness' | 'raw';
    passedTests: number;
    totalTests: number;
    runtimeMs?: number | null;
    wallTimeMs?: number | null;
    memoryKb?: number | null;
    compileOutput?: string | null;
    stdout?: string | null;
    stderr?: string | null;
    failedTestInput?: string | null;
    failedExpected?: string | null;
    failedActual?: string | null;
    testResults?: TestCaseResult[];
  }): Promise<SubmissionData> {
    const row = await prisma.submission.create({
      data: {
        userId: data.userId,
        problemId: data.problemId,
        problemTitle: data.problemTitle,
        difficulty: data.difficulty,
        language: data.language,
        runtimeVersion: data.runtimeVersion ?? null,
        code: data.code,
        status: data.status,
        mode: data.mode,
        passedTests: data.passedTests,
        totalTests: data.totalTests,
        runtimeMs: data.runtimeMs ?? null,
        wallTimeMs: data.wallTimeMs ?? null,
        memoryKb: data.memoryKb ?? null,
        compileOutput: data.compileOutput ?? null,
        stdout: data.stdout ?? null,
        stderr: data.stderr ?? null,
        failedTestInput: data.failedTestInput ?? null,
        failedExpected: data.failedExpected ?? null,
        failedActual: data.failedActual ?? null,
        testResultsJson: data.testResults ? JSON.stringify(data.testResults) : null,
      },
    });
    return toSubmissionData(row);
  }

  async findByUserAndProblem(
    userId: string,
    problemId: string,
    limit = 30
  ): Promise<SubmissionData[]> {
    const rows = await prisma.submission.findMany({
      where: { userId, problemId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map(toSubmissionData);
  }

  async findRecentByUser(userId: string, limit = 50): Promise<SubmissionData[]> {
    const rows = await prisma.submission.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map(toSubmissionData);
  }

  async findById(id: string, userId: string): Promise<SubmissionData | null> {
    const row = await prisma.submission.findFirst({
      where: { id, userId },
    });
    return row ? toSubmissionData(row) : null;
  }

  async getStats(userId: string): Promise<SubmissionStats> {
    const rows = await prisma.submission.findMany({
      where: { userId },
      select: {
        problemId: true,
        difficulty: true,
        language: true,
        status: true,
      },
    });

    const totalSubmissions = rows.length;
    let acceptedSubmissions = 0;
    const byStatus: Record<string, number> = {};
    const byLanguage: Record<string, number> = {};
    const solvedMap = new Map<string, string>();

    for (const row of rows) {
      byStatus[row.status] = (byStatus[row.status] || 0) + 1;
      byLanguage[row.language] = (byLanguage[row.language] || 0) + 1;
      if (row.status === 'ACCEPTED') {
        acceptedSubmissions++;
        solvedMap.set(row.problemId, (row.difficulty || 'MEDIUM').toUpperCase());
      }
    }

    const byDifficulty = { EASY: 0, MEDIUM: 0, HARD: 0 };
    for (const diff of solvedMap.values()) {
      if (diff === 'EASY') byDifficulty.EASY++;
      else if (diff === 'HARD') byDifficulty.HARD++;
      else byDifficulty.MEDIUM++;
    }

    return {
      totalSubmissions,
      acceptedSubmissions,
      acceptanceRate:
        totalSubmissions > 0
          ? Math.round((acceptedSubmissions / totalSubmissions) * 1000) / 10
          : 0,
      solvedProblemCount: solvedMap.size,
      solvedProblemIds: Array.from(solvedMap.keys()),
      byStatus,
      byLanguage,
      byDifficulty,
    };
  }
}

export const submissionRepository = new SubmissionRepository();
