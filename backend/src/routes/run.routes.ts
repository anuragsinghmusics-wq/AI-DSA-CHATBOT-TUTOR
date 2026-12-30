import { Router } from 'express';
import { z } from 'zod';
import { getRuntimes, runCode } from '../controllers/run.controller.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { validateBody } from '../middleware/validation.js';
import { rateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

const exampleSchema = z.object({
  input: z.string().max(5000),
  output: z.string().max(5000),
  explanation: z.string().max(5000).optional(),
});

const runRequestSchema = z.object({
  code: z.string().min(1, 'Code cannot be empty').max(100000, 'Code too long'),
  language: z.string().min(1, 'Language is required').max(40),
  stdin: z.string().max(20000).optional(),
  problemId: z.string().min(1).max(100).optional(),
  forceRaw: z.boolean().optional(),
  examples: z.array(exampleSchema).max(20).optional(),
  codeSnippets: z.record(z.string()).optional(),
});

// GET /api/run/runtimes — Public read-only runtime availability
router.get('/runtimes', (req, res) => getRuntimes(req, res));

// POST /api/run — Requires auth to prevent anonymous Docker Piston compute abuse
router.post(
  '/',
  requireAuth,
  rateLimiter,
  validateBody(runRequestSchema),
  (req, res) => runCode(req, res)
);

export default router;
