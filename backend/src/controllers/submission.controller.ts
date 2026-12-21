import { Request, Response } from 'express';
import { executionService } from '../services/execution.service.js';
import { submissionRepository } from '../repositories/submission.repository.js';
import {
  PistonUnavailableError,
  UnsupportedLanguageError,
} from '../services/piston.service.js';
import { getDevUser } from './user.controller.js';
import { logger } from '../utils/logger.js';
import type { ProblemExample } from '../types/index.js';

export class SubmissionController {
  /**
   * POST /api/submissions
   * Compiles, runs against all available test cases, and persists submission record.
   */
  async create(req: Request, res: Response): Promise<void> {
    const body = req.body as {
      problemId: string;
      problemTitle?: string;
      difficulty?: string;
      code: string;
      language: string;
      stdin?: string;
      forceRaw?: boolean;
      examples?: ProblemExample[];
      codeSnippets?: Record<string, string>;
    };

    try {
      const user = await getDevUser(req);
      logger.info('Submitting code via local Piston', {
        userId: user.id,
        problemId: body.problemId,
        language: body.language,
      });

      const { submission, execution } = await executionService.submit({
        userId: user.id,
        problemId: body.problemId,
        problemTitle: body.problemTitle,
        difficulty: body.difficulty,
        code: body.code,
        language: body.language,
        stdin: body.stdin,
        forceRaw: body.forceRaw,
        examples: body.examples,
        codeSnippets: body.codeSnippets,
      });

      res.status(201).json({
        success: true,
        data: {
          submission,
          execution,
        },
      });
    } catch (error) {
      if (error instanceof UnsupportedLanguageError) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      if (error instanceof PistonUnavailableError) {
        res.status(503).json({ success: false, error: error.message });
        return;
      }
      logger.error('Submission error', { error });
      res.status(500).json({ success: false, error: 'Failed to submit code' });
    }
  }

  /**
   * GET /api/submissions?problemId=...&limit=...
   */
  async list(req: Request, res: Response): Promise<void> {
    try {
      const user = await getDevUser(req);
      const problemId = typeof req.query.problemId === 'string' ? req.query.problemId.trim() : '';
      const rawLimit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 30;
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 30;

      const submissions = problemId
        ? await submissionRepository.findByUserAndProblem(user.id, problemId, limit)
        : await submissionRepository.findRecentByUser(user.id, limit);

      res.json({
        success: true,
        data: submissions,
      });
    } catch (error) {
      logger.error('Failed to list submissions', { error });
      res.status(500).json({ success: false, error: 'Failed to fetch submissions' });
    }
  }

  /**
   * GET /api/submissions/stats
   */
  async stats(req: Request, res: Response): Promise<void> {
    try {
      const user = await getDevUser(req);
      const stats = await submissionRepository.getStats(user.id);
      res.json({
        success: true,
        data: stats,
      });
    } catch (error) {
      logger.error('Failed to fetch submission stats', { error });
      res.status(500).json({ success: false, error: 'Failed to fetch submission stats' });
    }
  }

  /**
   * GET /api/submissions/:id
   */
  async getById(req: Request, res: Response): Promise<void> {
    try {
      const user = await getDevUser(req);
      const id = req.params.id as string;
      const submission = await submissionRepository.findById(id, user.id);

      if (!submission) {
        res.status(404).json({ success: false, error: 'Submission not found' });
        return;
      }

      res.json({
        success: true,
        data: submission,
      });
    } catch (error) {
      logger.error('Failed to get submission', { error });
      res.status(500).json({ success: false, error: 'Failed to fetch submission' });
    }
  }
}

export const submissionController = new SubmissionController();
