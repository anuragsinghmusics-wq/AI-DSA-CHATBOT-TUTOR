import { Router } from 'express';
import { z } from 'zod';
import { submissionController } from '../controllers/submission.controller.js';
import { validateBody, validateParams } from '../middleware/validation.js';
import { rateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

const exampleSchema = z.object({
  input: z.string(),
  output: z.string(),
  explanation: z.string().optional(),
});

const submitSchema = z.object({
  problemId: z.string().min(1, 'problemId is required'),
  problemTitle: z.string().optional(),
  difficulty: z.string().optional(),
  code: z.string().min(1, 'Code cannot be empty').max(100000, 'Code too long'),
  language: z.string().min(1, 'Language is required'),
  stdin: z.string().max(20000).optional(),
  forceRaw: z.boolean().optional(),
  examples: z.array(exampleSchema).optional(),
  codeSnippets: z.record(z.string()).optional(),
});

const idParamSchema = z.object({
  id: z.string().min(1, 'Invalid submission ID'),
});

// GET /api/submissions/stats — Aggregate stats (must be defined before /:id)
router.get('/stats', (req, res) => submissionController.stats(req, res));

// GET /api/submissions — List submissions (optional ?problemId=...&limit=...)
router.get('/', (req, res) => submissionController.list(req, res));

// GET /api/submissions/:id — Single submission detail
router.get('/:id', validateParams(idParamSchema), (req, res) =>
  submissionController.getById(req, res)
);

// POST /api/submissions — Execute, evaluate, and persist submission
router.post('/', rateLimiter, validateBody(submitSchema), (req, res) =>
  submissionController.create(req, res)
);

export default router;
