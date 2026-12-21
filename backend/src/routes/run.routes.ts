import { Router } from 'express';
import { z } from 'zod';
import { getRuntimes, runCode } from '../controllers/run.controller.js';
import { validateBody } from '../middleware/validation.js';
import { rateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

const exampleSchema = z.object({
  input: z.string(),
  output: z.string(),
  explanation: z.string().optional(),
});

const runRequestSchema = z.object({
  code: z.string().min(1, 'Code cannot be empty').max(100000, 'Code too long'),
  language: z.string().min(1, 'Language is required'),
  stdin: z.string().max(20000).optional(),
  problemId: z.string().min(1).optional(),
  forceRaw: z.boolean().optional(),
  examples: z.array(exampleSchema).optional(),
  codeSnippets: z.record(z.string()).optional(),
});

// GET /api/run/runtimes — List installed runtimes in local Docker Piston
router.get('/runtimes', (req, res) => getRuntimes(req, res));

// POST /api/run — Compile and execute code via local Docker Piston
router.post(
  '/',
  rateLimiter,
  validateBody(runRequestSchema),
  (req, res) => runCode(req, res)
);

export default router;
