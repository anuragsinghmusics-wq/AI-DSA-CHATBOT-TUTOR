import { prisma } from '../config/database.js';
import { MessageRole } from '../types/index.js';

/**
 * Repository for chat-related database operations.
 * Follows the repository pattern — pure data access, no business logic.
 */
export class ChatRepository {
  /**
   * Find or create a chat session for a user + problem combination.
   */
  async findOrCreateSession(userId: string, problemId?: string): Promise<string> {
    // Check if problemId is a valid UUID (since dynamic frontend problems might pass random strings)
    const isUuid = problemId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(problemId);
    const validProblemId = isUuid ? problemId : undefined;

    // Check for existing active session
    if (validProblemId) {
      const existing = await prisma.chatSession.findFirst({
        where: { userId, problemId: validProblemId },
        orderBy: { updatedAt: 'desc' },
      });

      if (existing) {
        return existing.id;
      }
    }

    // Create new session
    const session = await prisma.chatSession.create({
      data: { userId, problemId: validProblemId },
    });

    return session.id;
  }

  /**
   * Verify a session exists and belongs to the given user.
   */
  async findSessionByIdAndUser(sessionId: string, userId: string) {
    return prisma.chatSession.findFirst({
      where: { id: sessionId, userId },
    });
  }

  /**
   * Find a message along with its parent session owner for authorization checks.
   */
  async findMessageByIdAndUser(messageId: string, userId: string) {
    return prisma.chatMessage.findFirst({
      where: {
        id: messageId,
        session: { userId },
      },
    });
  }

  /**
   * Save a user message.
   */
  async saveUserMessage(sessionId: string, content: string) {
    return prisma.chatMessage.create({
      data: {
        sessionId,
        role: MessageRole.USER,
        content,
      },
    });
  }

  /**
   * Save an assistant message with safety metadata.
   */
  async saveAssistantMessage(
    sessionId: string,
    content: string,
    intent: string,
    wasSafe: boolean
  ) {
    return prisma.chatMessage.create({
      data: {
        sessionId,
        role: MessageRole.ASSISTANT,
        content,
        intent,
        wasSafe,
      },
    });
  }

  /**
   * Get chat history for a session (caller must verify ownership or use getHistoryForUser).
   */
  async getHistoryForUser(sessionId: string, userId: string) {
    const owned = await this.findSessionByIdAndUser(sessionId, userId);
    if (!owned) return null;

    return prisma.chatMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Get recent messages for context window (last N messages).
   */
  async getRecentMessages(sessionId: string, limit: number = 10) {
    const messages = await prisma.chatMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return messages.reverse();
  }

  /**
   * Delete a chat session owned by the given user (and cascade its messages).
   * Returns true if a session was deleted, false if not found or owned by someone else.
   */
  async deleteSessionForUser(sessionId: string, userId: string): Promise<boolean> {
    const result = await prisma.chatSession.deleteMany({
      where: { id: sessionId, userId },
    });
    return result.count > 0;
  }

  /**
   * Save feedback for a message owned by the given user.
   */
  async saveFeedbackForUser(
    messageId: string,
    userId: string,
    rating: number,
    comment?: string
  ) {
    const owned = await this.findMessageByIdAndUser(messageId, userId);
    if (!owned) return null;

    return prisma.feedback.create({
      data: {
        messageId,
        rating,
        comment,
      },
    });
  }
}

export const chatRepository = new ChatRepository();
