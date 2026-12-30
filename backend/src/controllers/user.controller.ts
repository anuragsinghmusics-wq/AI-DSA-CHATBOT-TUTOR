import { Response } from 'express';
import { memoryService } from '../services/memory.service.js';
import { logger } from '../utils/logger.js';
import type { AuthenticatedRequest } from '../middleware/requireAuth.js';
import type { UpdateProfileRequest, CreateMemoryRequest } from '../types/index.js';

export class UserController {
  /**
   * GET /api/user/profile
   * Return the authenticated learner's profile and long-term memories.
   */
  async getProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const user = req.user!;
      const profile = await memoryService.getUserProfile(user.id);
      const memories = await memoryService.getUserMemories(user.id, 50);

      res.json({
        success: true,
        data: {
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
          },
          profile,
          memories,
        },
      });
    } catch (error) {
      logger.error('Failed to get user profile', { error });
      res.status(500).json({ success: false, error: 'Failed to retrieve profile' });
    }
  }

  /**
   * PUT /api/user/profile
   * Update the authenticated learner's preferences.
   */
  async updateProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const user = req.user!;
      const body = req.body as UpdateProfileRequest;
      const updated = await memoryService.updateUserProfile(user.id, body);

      res.json({
        success: true,
        data: updated,
      });
    } catch (error) {
      logger.error('Failed to update user profile', { error });
      res.status(500).json({ success: false, error: 'Failed to update profile' });
    }
  }

  /**
   * POST /api/user/memories
   * Add a manual memory note for the authenticated user.
   */
  async addMemory(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const user = req.user!;
      const body = req.body as CreateMemoryRequest;

      const memory = await memoryService.addUserMemory(user.id, {
        category: body.category || 'WEAKNESS',
        content: body.content.trim(),
        sourceProblem: body.sourceProblem,
      });

      res.json({
        success: true,
        data: memory,
      });
    } catch (error) {
      logger.error('Failed to add user memory', { error });
      res.status(500).json({ success: false, error: 'Failed to add memory' });
    }
  }

  /**
   * DELETE /api/user/memories/:id
   * Delete an individual memory owned by the authenticated user.
   */
  async deleteMemory(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const user = req.user!;
      const memoryId = req.params.id as string;
      const deleted = await memoryService.deleteUserMemory(memoryId, user.id);

      if (!deleted) {
        res.status(404).json({ success: false, error: 'Memory not found' });
        return;
      }

      res.json({
        success: true,
        data: { deleted: true },
      });
    } catch (error) {
      logger.error('Failed to delete memory', { error });
      res.status(500).json({ success: false, error: 'Failed to delete memory' });
    }
  }

  /**
   * DELETE /api/user/memories
   * Clear all memories for the authenticated user.
   */
  async clearMemories(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const user = req.user!;
      const count = await memoryService.clearUserMemories(user.id);

      res.json({
        success: true,
        data: { clearedCount: count },
      });
    } catch (error) {
      logger.error('Failed to clear memories', { error });
      res.status(500).json({ success: false, error: 'Failed to clear memories' });
    }
  }
}

export const userController = new UserController();
