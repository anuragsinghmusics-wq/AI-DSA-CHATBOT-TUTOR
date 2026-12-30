import { Router } from 'express';
import { z } from 'zod';
import { chatController } from '../controllers/chat.controller.js';
import { validateBody, validateParams } from '../middleware/validation.js';
import { rateLimiter } from '../middleware/rateLimiter.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();

// All chat endpoints require an authenticated session
router.use(requireAuth);

// ---- Validation Schemas ----

const chatRequestSchema = z.object({
  sessionId: z.string().uuid().optional(),
  problemId: z.string().max(100).optional(),
  message: z.string().min(1, 'Message cannot be empty').max(5000, 'Message too long'),
  userCode: z.string().max(20000, 'Code too long').optional(),
  language: z.string().max(40).optional(),
  problemContext: z.object({
    id: z.string().max(100),
    title: z.string().max(300),
    description: z.string().max(50000),
    constraints: z.array(z.string().max(1000)).max(100),
    examples: z.array(
      z.object({
        input: z.string().max(5000),
        output: z.string().max(5000),
        explanation: z.string().max(5000).optional(),
      })
    ).max(20),
    difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']),
    tags: z.array(z.string().max(100)).max(50),
  }),
});

const sessionIdSchema = z.object({
  sessionId: z.string().uuid('Invalid session ID'),
});

const feedbackSchema = z.object({
  messageId: z.string().uuid('Invalid message ID'),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(1000).optional(),
});

// ---- Routes ----

// POST /api/chat — Send message (SSE streaming)
router.post(
  '/',
  rateLimiter,
  validateBody(chatRequestSchema),
  (req, res) => chatController.chat(req, res)
);

// GET /api/chat/history/:sessionId — Get own chat history
router.get(
  '/history/:sessionId',
  validateParams(sessionIdSchema),
  (req, res) => chatController.getHistory(req, res)
);

// DELETE /api/chat/history/:sessionId — Delete own chat history
router.delete(
  '/history/:sessionId',
  validateParams(sessionIdSchema),
  (req, res) => chatController.deleteHistory(req, res)
);

// POST /api/chat/feedback — Submit feedback on own message
router.post(
  '/feedback',
  rateLimiter,
  validateBody(feedbackSchema),
  (req, res) => chatController.submitFeedback(req, res)
);

export default router;
