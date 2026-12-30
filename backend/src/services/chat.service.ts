import { chatRepository } from '../repositories/chat.repository.js';
import { memoryService } from './memory.service.js';
import { runTutorPipeline } from '../ai/graph/workflow.js';
import { logger } from '../utils/logger.js';
import { createError } from '../middleware/errorHandler.js';
import type { ChatRequest, ChatMessageData } from '../types/index.js';
import { prisma } from '../config/database.js';

/**
 * Safely decode a JSON-encoded token.
 * Handles edge cases where the token might already be decoded.
 */
function decodeToken(jsonToken: string): string {
  try {
    const decoded = JSON.parse(jsonToken);
    return typeof decoded === 'string' ? decoded : String(decoded);
  } catch {
    return jsonToken;
  }
}

/**
 * Chat service — orchestrates the AI pipeline and persists messages strictly
 * scoped to the authenticated user.
 */
export class ChatService {
  /**
   * Process a chat message through the AI pipeline.
   * Returns an async generator that yields SSE tokens for streaming.
   */
  async *processMessage(
    request: ChatRequest,
    userId: string
  ): AsyncGenerator<{
    type: 'token' | 'done' | 'error' | 'metadata';
    data: string;
    messageId?: string;
  }> {
    const { problemId, message, userCode, language, problemContext, sessionId: existingSessionId } = request;

    try {
      // 1. Verify ownership if resuming an existing session, otherwise create a new one for this user
      let sessionId: string;
      if (existingSessionId) {
        const owned = await chatRepository.findSessionByIdAndUser(existingSessionId, userId);
        if (!owned) {
          yield { type: 'error', data: 'Chat session not found' };
          return;
        }
        sessionId = owned.id;
      } else {
        sessionId = await chatRepository.findOrCreateSession(userId, problemId);
      }

      // Emit session metadata immediately so the frontend can track the session
      yield { type: 'metadata', data: JSON.stringify({ sessionId }) };

      // 2. Save user message to DB
      await chatRepository.saveUserMessage(sessionId, message);

      // 3. Get recent chat history for context window
      const recentMessages = await chatRepository.getRecentMessages(sessionId, 10);
      const chatHistory: ChatMessageData[] = recentMessages.map((msg: any) => ({
        id: msg.id,
        sessionId: msg.sessionId,
        role: msg.role as ChatMessageData['role'],
        content: msg.content,
        intent: msg.intent ?? undefined,
        wasSafe: msg.wasSafe,
        createdAt: msg.createdAt,
      }));

      // 4. Load the signed-in user's profile & long-term memories
      const userProfile = await memoryService.getUserProfile(userId);

      // Fast immediate student name detection scoped strictly to this authenticated user
      const nameIntroMatch = message.match(/(?:my name is|i am|i'm|call me|myself)\s+([a-zA-Z]{2,20})/i);
      if (nameIntroMatch && nameIntroMatch[1]) {
        const candidate = nameIntroMatch[1].trim();
        const stopWords = new Set(['stuck', 'confused', 'trying', 'solving', 'getting', 'ready', 'happy', 'new', 'writing', 'learning', 'coding', 'asking', 'wondering', 'thinking', 'here', 'back', 'just', 'sure', 'fine', 'good', 'bad', 'done', 'looking', 'not', 'very']);
        if (!stopWords.has(candidate.toLowerCase())) {
          const capitalized = candidate.charAt(0).toUpperCase() + candidate.slice(1);
          try {
            await prisma.user.update({
              where: { id: userId },
              data: { name: capitalized },
            });
            userProfile.name = capitalized;
            await memoryService.addUserMemory(userId, {
              category: 'LEARNING_STYLE',
              content: `Student's name is ${capitalized}`,
              sourceProblem: problemContext.title,
            });
            logger.info('Immediate user name detected and saved to LTM', { userId, name: capitalized });
          } catch (err) {
            logger.warn('Could not auto-save user name to database', { error: err });
          }
        }
      }

      const userMemories = await memoryService.getUserMemories(userId, 8);

      // 5. Run the LangGraph AI pipeline
      logger.info('Running AI pipeline with LTM', {
        userId,
        sessionId,
        problemTitle: problemContext.title,
        skillLevel: userProfile.skillLevel,
        memoriesCount: userMemories.length,
      });

      let fullResponse = '';
      let intent = 'unknown';
      let wasSafe = true;

      const pipeline = runTutorPipeline({
        userMessage: message,
        userCode,
        language: language || userProfile.preferredLanguage,
        problemContext,
        chatHistory,
        userProfile,
        userMemories,
      });

      for await (const event of pipeline) {
        if (event.type === 'token') {
          const decodedChar = decodeToken(event.data);
          fullResponse += decodedChar;
          yield { type: 'token', data: event.data };
        } else if (event.type === 'intent') {
          intent = event.data;
        } else if (event.type === 'safety') {
          wasSafe = event.data === 'safe';
        } else if (event.type === 'error') {
          logger.error('Pipeline error', { error: event.data });
          yield { type: 'error', data: event.data };
          return;
        }
      }

      if (!fullResponse) {
        throw new Error('AI pipeline returned empty response');
      }

      // 6. Save the complete assistant response to DB
      const savedMessage = await chatRepository.saveAssistantMessage(
        sessionId,
        fullResponse,
        intent,
        wasSafe
      );

      // 7. Emit done event with metadata
      yield {
        type: 'done',
        data: JSON.stringify({ messageId: savedMessage.id, intent, wasSafe }),
        messageId: savedMessage.id,
      };

      // 8. Fire-and-forget background reflection scoped strictly to this authenticated user
      memoryService
        .reflectAndStoreMemory(
          userId,
          problemContext.title,
          [
            ...chatHistory,
            {
              id: savedMessage.id,
              sessionId,
              role: 'ASSISTANT' as any,
              content: fullResponse,
              wasSafe,
              createdAt: new Date(),
            },
          ],
          userCode
        )
        .catch((err) => {
          logger.error('Background memory reflection failed', { error: err });
        });

      logger.info('Chat response completed', {
        userId,
        sessionId,
        intent,
        wasSafe,
        responseLength: fullResponse.length,
      });
    } catch (error) {
      logger.error('Chat service error', {
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
      yield {
        type: 'error',
        data: 'An unexpected error occurred',
      };
    }
  }

  /** Get chat history for a session owned by userId. */
  async getHistory(sessionId: string, userId: string) {
    const messages = await chatRepository.getHistoryForUser(sessionId, userId);
    if (!messages) {
      throw createError('Chat session not found', 404);
    }
    return messages;
  }

  /** Delete a chat session owned by userId (and all its messages). */
  async deleteHistory(sessionId: string, userId: string) {
    const deleted = await chatRepository.deleteSessionForUser(sessionId, userId);
    if (!deleted) {
      throw createError('Chat session not found', 404);
    }
  }

  /** Submit feedback for a message owned by userId. */
  async submitFeedback(messageId: string, userId: string, rating: number, comment?: string) {
    const feedback = await chatRepository.saveFeedbackForUser(messageId, userId, rating, comment);
    if (!feedback) {
      throw createError('Message not found', 404);
    }
    return feedback;
  }
}

export const chatService = new ChatService();
