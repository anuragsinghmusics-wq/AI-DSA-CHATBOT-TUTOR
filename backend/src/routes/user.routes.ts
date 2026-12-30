import { Router } from 'express';
import { z } from 'zod';
import { userController } from '../controllers/user.controller.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { validateBody, validateParams } from '../middleware/validation.js';
import { rateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

// All profile & memory routes require authentication
router.use(requireAuth);

const ALLOWED_LANGUAGES = [
  'cpp', 'java', 'python', 'javascript', 'typescript',
  'c', 'csharp', 'go', 'rust', 'kotlin', 'swift', 'ruby',
] as const;

const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  skillLevel: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).optional(),
  preferredLanguage: z.enum(ALLOWED_LANGUAGES).optional(),
  learningGoals: z.string().trim().max(500).optional(),
});

const createMemorySchema = z.object({
  category: z.enum(['WEAKNESS', 'STRENGTH', 'LEARNING_STYLE', 'MILESTONE']).optional(),
  content: z.string().trim().min(1, 'Memory content cannot be empty').max(500),
  sourceProblem: z.string().trim().max(200).optional(),
});

const memoryIdSchema = z.object({
  id: z.string().uuid('Invalid memory ID'),
});

// GET /api/user/profile — Get authenticated learner profile & memories
router.get('/profile', (req, res) => userController.getProfile(req, res));

// PUT /api/user/profile — Update authenticated learner preferences
router.put('/profile', rateLimiter, validateBody(updateProfileSchema), (req, res) =>
  userController.updateProfile(req, res)
);

// POST /api/user/memories — Add a custom learning note/memory
router.post('/memories', rateLimiter, validateBody(createMemorySchema), (req, res) =>
  userController.addMemory(req, res)
);

// DELETE /api/user/memories/:id — Delete a specific memory owned by the user
router.delete('/memories/:id', validateParams(memoryIdSchema), (req, res) =>
  userController.deleteMemory(req, res)
);

// DELETE /api/user/memories — Clear all memories owned by the user
router.delete('/memories', (req, res) => userController.clearMemories(req, res));

export default router;
