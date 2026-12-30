import { Request, Response } from 'express';
import { chatService } from '../services/chat.service.js';
import { problemService } from '../services/problem.service.js';
import { logger } from '../utils/logger.js';
import type { AuthenticatedRequest } from '../middleware/requireAuth.js';
import type { ChatRequest, FeedbackRequest } from '../types/index.js';

/**
 * Chat controller — handles HTTP layer concerns with strict authenticated user scoping.
 */
export class ChatController {
  /**
   * POST /api/chat
   * Streams AI response via Server-Sent Events (requires authentication).
   */
  async chat(req: AuthenticatedRequest, res: Response): Promise<void> {
    const body = req.body as ChatRequest;
    const userId = req.user!.id;

    // Set SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    let isClientConnected = true;
    res.on('close', () => {
      isClientConnected = false;
      logger.debug('Client disconnected from SSE stream');
    });

    try {
      const stream = chatService.processMessage(body, userId);

      for await (const event of stream) {
        if (!isClientConnected) break;

        res.write(`event: ${event.type}\n`);
        res.write(`data: ${event.data}\n\n`);
      }
    } catch (error) {
      logger.error('Chat stream error', { error });
      if (isClientConnected) {
        res.write(`event: error\n`);
        res.write(`data: Internal server error\n\n`);
      }
    } finally {
      if (isClientConnected) {
        res.end();
      }
    }
  }

  /**
   * GET /api/chat/history/:sessionId
   * Returns chat history ONLY if owned by the authenticated user.
   */
  async getHistory(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const sessionId = req.params.sessionId as string;
      const userId = req.user!.id;
      const messages = await chatService.getHistory(sessionId, userId);

      res.json({
        success: true,
        data: { sessionId, messages },
      });
    } catch (error: any) {
      const status = error?.statusCode || 500;
      res.status(status).json({
        success: false,
        error: status === 404 ? 'Chat session not found' : 'Failed to retrieve chat history',
      });
    }
  }

  /**
   * DELETE /api/chat/history/:sessionId
   * Deletes chat history ONLY if owned by the authenticated user.
   */
  async deleteHistory(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const sessionId = req.params.sessionId as string;
      const userId = req.user!.id;
      await chatService.deleteHistory(sessionId, userId);

      res.json({
        success: true,
        message: 'Chat history deleted',
      });
    } catch (error: any) {
      const status = error?.statusCode || 500;
      res.status(status).json({
        success: false,
        error: status === 404 ? 'Chat session not found' : 'Failed to delete chat history',
      });
    }
  }

  /**
   * POST /api/chat/feedback
   * Saves feedback ONLY for messages belonging to the authenticated user.
   */
  async submitFeedback(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const { messageId, rating, comment } = req.body as FeedbackRequest;
      const userId = req.user!.id;
      const feedback = await chatService.submitFeedback(messageId, userId, rating, comment);

      res.json({
        success: true,
        data: feedback,
      });
    } catch (error: any) {
      const status = error?.statusCode || 500;
      res.status(status).json({
        success: false,
        error: status === 404 ? 'Message not found' : 'Failed to submit feedback',
      });
    }
  }

  /**
   * GET /api/problems (public read-only catalog)
   */
  async getProblems(_req: Request, res: Response): Promise<void> {
    const problems = await problemService.getAllProblems();

    res.json({
      success: true,
      data: problems,
    });
  }

  /**
   * GET /api/problems/:id (public read-only problem detail)
   */
  async getProblem(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const problem = await problemService.getProblemById(id);

      if (!problem) {
        res.status(404).json({
          success: false,
          error: 'Problem not found',
        });
        return;
      }

      res.json({
        success: true,
        data: problem,
      });
    } catch (error) {
      logger.error('Failed to retrieve problem', { error });
      res.status(500).json({
        success: false,
        error: 'Failed to retrieve problem',
      });
    }
  }
}

export const chatController = new ChatController();
