import { problemRepository } from '../repositories/problem.repository.js';
import { submissionRepository } from '../repositories/submission.repository.js';
import { pistonService } from './piston.service.js';
import { parseHarnessOutput, prepareExecution } from './harness.service.js';
import type {
  ExecutionResponse,
  ExecutionStatus,
  ProblemExample,
  SubmissionData,
} from '../types/index.js';

export interface RunInput {
  code: string;
  language: string;
  stdin?: string;
  problemId?: string;
  forceRaw?: boolean;
  examples?: ProblemExample[];
  codeSnippets?: Record<string, string>;
}

export interface SubmitInput {
  userId: string;
  problemId: string;
  problemTitle?: string;
  difficulty?: string;
  code: string;
  language: string;
  stdin?: string;
  forceRaw?: boolean;
  examples?: ProblemExample[];
  codeSnippets?: Record<string, string>;
}

export class ExecutionService {
  private async resolveProblemContext(input: {
    problemId?: string;
    examples?: ProblemExample[];
    codeSnippets?: Record<string, string>;
  }): Promise<{
    title?: string;
    difficulty?: string;
    examples?: ProblemExample[];
    codeSnippets?: Record<string, string>;
  }> {
    if (!input.problemId) {
      return {
        examples: input.examples,
        codeSnippets: input.codeSnippets,
      };
    }

    const problem = await problemRepository.findById(input.problemId);
    if (!problem) {
      return {
        examples: input.examples,
        codeSnippets: input.codeSnippets,
      };
    }

    return {
      title: problem.title,
      difficulty: problem.difficulty,
      examples: input.examples?.length ? input.examples : problem.examples,
      codeSnippets: input.codeSnippets && Object.keys(input.codeSnippets).length > 0
        ? input.codeSnippets
        : problem.codeSnippets,
    };
  }

  async run(input: RunInput): Promise<ExecutionResponse> {
    const ctx = await this.resolveProblemContext(input);
    const prepared = prepareExecution({
      code: input.code,
      language: input.language,
      stdin: input.stdin,
      forceRaw: input.forceRaw,
      examples: ctx.examples,
      codeSnippets: ctx.codeSnippets,
    });

    const result = await pistonService.execute({
      code: prepared.code,
      language: input.language,
      stdin: prepared.stdin,
      fileName: prepared.fileName,
    });

    if (result.verdict !== 'OK') {
      return {
        status: result.verdict,
        mode: prepared.mode,
        language: result.language,
        version: result.version,
        compileOutput: result.compileOutput,
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        signal: result.signal,
        runtimeMs: result.runtimeMs,
        wallTimeMs: result.wallTimeMs,
        memoryKb: result.memoryKb,
        passedTests: 0,
        totalTests: prepared.testCases.length,
        testResults: [],
        note: prepared.note,
      };
    }

    if (prepared.mode === 'harness') {
      const parsed = parseHarnessOutput(result.stdout, prepared.testCases);
      if (parsed) {
        const passedTests = parsed.testResults.filter((t) => t.passed).length;
        const totalTests = parsed.testResults.length;
        const hasCaseRuntimeError = parsed.testResults.some((t) => Boolean(t.error));
        const firstFailed = parsed.testResults.find((t) => !t.passed);

        let status: ExecutionStatus = 'ACCEPTED';
        if (passedTests < totalTests) {
          status = hasCaseRuntimeError ? 'RUNTIME_ERROR' : 'WRONG_ANSWER';
        }

        return {
          status,
          mode: 'harness',
          language: result.language,
          version: result.version,
          compileOutput: result.compileOutput,
          stdout: parsed.userStdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
          signal: result.signal,
          runtimeMs: result.runtimeMs,
          wallTimeMs: result.wallTimeMs,
          memoryKb: result.memoryKb,
          passedTests,
          totalTests,
          testResults: parsed.testResults,
          failedTestInput: firstFailed?.input ?? null,
          failedExpected: firstFailed?.expected ?? null,
          failedActual: firstFailed?.actual ?? null,
          note: prepared.note,
        };
      }
    }

    return {
      status: 'EXECUTED',
      mode: 'raw',
      language: result.language,
      version: result.version,
      compileOutput: result.compileOutput,
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
      signal: result.signal,
      runtimeMs: result.runtimeMs,
      wallTimeMs: result.wallTimeMs,
      memoryKb: result.memoryKb,
      passedTests: 0,
      totalTests: 0,
      testResults: [],
      note: prepared.note,
    };
  }

  async submit(input: SubmitInput): Promise<{
    submission: SubmissionData;
    execution: ExecutionResponse;
  }> {
    const ctx = await this.resolveProblemContext(input);
    const execution = await this.run({
      code: input.code,
      language: input.language,
      stdin: input.stdin,
      problemId: input.problemId,
      forceRaw: input.forceRaw,
      examples: ctx.examples,
      codeSnippets: ctx.codeSnippets,
    });

    const submission = await submissionRepository.create({
      userId: input.userId,
      problemId: input.problemId,
      problemTitle: input.problemTitle || ctx.title || input.problemId,
      difficulty: (input.difficulty || ctx.difficulty || 'MEDIUM').toUpperCase(),
      language: input.language,
      runtimeVersion: execution.version,
      code: input.code,
      status: execution.status,
      mode: execution.mode,
      passedTests: execution.passedTests,
      totalTests: execution.totalTests,
      runtimeMs: execution.runtimeMs,
      wallTimeMs: execution.wallTimeMs,
      memoryKb: execution.memoryKb,
      compileOutput: execution.compileOutput || null,
      stdout: execution.stdout || null,
      stderr: execution.stderr || null,
      failedTestInput: execution.failedTestInput ?? null,
      failedExpected: execution.failedExpected ?? null,
      failedActual: execution.failedActual ?? null,
      testResults: execution.testResults,
    });

    return { submission, execution };
  }
}

export const executionService = new ExecutionService();
