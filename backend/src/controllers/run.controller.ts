import { Request, Response } from 'express';
import { executionService } from '../services/execution.service.js';
import {
  pistonService,
  PistonUnavailableError,
  UnsupportedLanguageError,
} from '../services/piston.service.js';
import { logger } from '../utils/logger.js';
import type { ProblemExample } from '../types/index.js';

/**
 * GET /api/run/runtimes
 * Reports local Docker Piston reachability and installed language runtimes.
 */
export async function getRuntimes(_req: Request, res: Response): Promise<void> {
  try {
    const runtimes = await pistonService.getRuntimes();
    res.json({
      success: true,
      available: true,
      runtimes,
    });
  } catch (error) {
    logger.warn('Piston runtimes check unavailable', {
      error: error instanceof Error ? error.message : String(error),
    });
    res.status(503).json({
      success: false,
      available: false,
      runtimes: [],
      error: error instanceof Error ? error.message : 'Piston service unavailable',
    });
  }
}

/**
 * POST /api/run
 * Compiles and executes code via local Docker Piston (ephemeral — not stored as a submission).
 */
export async function runCode(req: Request, res: Response): Promise<void> {
  const { code, language, stdin, problemId, forceRaw, examples, codeSnippets } = req.body as {
    code: string;
    language: string;
    stdin?: string;
    problemId?: string;
    forceRaw?: boolean;
    examples?: ProblemExample[];
    codeSnippets?: Record<string, string>;
  };

  try {
    logger.info('Running code via local Piston', {
      language,
      problemId: problemId || null,
      forceRaw: Boolean(forceRaw),
    });

    const result = await executionService.run({
      code,
      language,
      stdin,
      problemId,
      forceRaw,
      examples,
      codeSnippets,
    });

    res.json(result);
  } catch (error) {
    if (error instanceof UnsupportedLanguageError) {
      res.status(400).json({ error: error.message });
      return;
    }
    if (error instanceof PistonUnavailableError) {
      res.status(503).json({ error: error.message });
      return;
    }
    logger.error('Run code error', { error });
    res.status(500).json({ error: 'Failed to execute code' });
  }
}
