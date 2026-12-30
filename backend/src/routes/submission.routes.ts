import { Router } from 'express';
import { z } from 'zod';
import { submissionController } from '../controllers/submission.controller.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { validateBody, validateParams } from '../middleware/validation.js';
import { rateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

// All submission routes require an authenticated session
router.use(requireAuth);

const exampleSchema = z.object({
  input: z.string().max(5000),
  output: z.string().max(5000),
  explanation: z.string().max(5000).optional(),
});

const submitSchema = z.object({
  problemId: z.string().min(1, 'problemId is required').max(100),
  problemTitle: z.string().max(300).optional(),
  difficulty: z.string().max(20).optional(),
  code: z.string().min(1, 'Code cannot be empty').max(100000, 'Code too long'),
  language: z.string().min(1, 'Language is required').max(40),
  stdin: z.string().max(20000).optional(),
  forceRaw: z.boolean().optional(),
  examples: z.array(exampleSchema).max(20).optional(),
  codeSnippets: z.record(z.string()).optional(),
});

const idParamSchema = z.object({
  id: z.string().uuid('Invalid submission ID'),
});

// GET /api/submissions/stats — Aggregate stats for signed-in user
router.get('/stats', (req, res) => submissionController.stats(req, res));

// GET /api/submissions — List signed-in user's submissions
router.get('/', (req, res) => submissionController.list(req, res));

// GET /api/submissions/:id — Single submission owned by signed-in user
router.get('/:id', validateParams(idParamSchema), (req, res) =>
  submissionController.getById(req, res)
);

// POST /api/submissions — Execute, evaluate, and persist submission for signed-in user
router.post('/', rateLimiter, validateBody(submitSchema), (req, res) =>
  submissionController.create(req, res)
);

export default router;
