import type {
  ProblemContext,
  ProblemListItem,
  Message,
  FeedbackRequest,
  LearnerProfileData,
  UserProfile,
  UserMemory,
  MemoryCategory,
  ProblemExample,
  ExecutionResponse,
  RuntimeInfo,
  Submission,
  SubmissionStats,
  AuthUser,
} from '@/types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'https://deebug-chatbot.embarko.app/api';

/**
 * API client for communicating with the Deebug Chatbot backend.
 */

/**
 * Send a chat message and receive a streaming SSE response.
 * Accepts an AbortSignal so the caller can cancel the in-flight request
 * when the user navigates away or clears the chat.
 */
export async function sendChatMessage(
  problemId: string | undefined,
  message: string,
  problemContext: ProblemContext,
  userCode: string,
  language: string,
  sessionId?: string,
  onToken: (token: string) => void = () => {},
  onDone: (data: { messageId: string; intent: string; wasSafe: boolean }) => void = () => {},
  onError: (error: string) => void = () => {},
  onMetadata: (data: { sessionId: string }) => void = () => {},
  signal?: AbortSignal  // ✅ FIX: Accept AbortSignal to properly cancel SSE connections
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        problemId,
        message,
        userCode,
        language,
        problemContext,
        sessionId,
      }),
      signal, // ✅ Pass signal to fetch so the connection is cancelled server-side too
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return; // Silently ignore aborts — they are intentional
    }
    onError(err instanceof Error ? err.message : 'Request failed');
    return;
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Request failed' }));
    onError(errorData.error || `HTTP ${response.status}`);
    return;
  }

  if (!response.body) {
    onError('No response body');
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      // If aborted, stop reading
      if (signal?.aborted) break;

      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Parse SSE events from buffer
      const lines = buffer.split('\n');
      buffer = lines.pop() || ''; // Keep incomplete line in buffer

      let eventType = '';
      for (const line of lines) {
        if (line.startsWith('event: ')) {
          eventType = line.slice(7).trim();
        } else if (line.startsWith('data: ')) {
          const data = line.slice(6);

          switch (eventType) {
            case 'token':
              try {
                onToken(JSON.parse(data));
              } catch {
                onToken(data);
              }
              break;
            case 'done':
              try {
                const parsed = JSON.parse(data);
                onDone(parsed);
              } catch {
                onDone({ messageId: '', intent: 'unknown', wasSafe: true });
              }
              break;
            case 'error':
              onError(data);
              break;
            case 'metadata':
              try {
                const parsed = JSON.parse(data);
                onMetadata(parsed);
              } catch {
                // ignore metadata parse errors
              }
              break;
          }
          eventType = '';
        }
      }
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return; // Intentional abort — don't report as error
    }
    onError(err instanceof Error ? err.message : 'Stream read error');
  } finally {
    reader.releaseLock();
  }
}

/**
 * Get chat history for a session.
 */
export async function getChatHistory(sessionId: string): Promise<Message[]> {
  const res = await fetch(`${API_BASE}/chat/history/${sessionId}`);
  if (!res.ok) throw new Error('Failed to fetch chat history');
  const data = await res.json();
  return data.data.messages;
}

/**
 * Delete chat history for a session.
 */
export async function deleteChatHistory(sessionId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/chat/history/${sessionId}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete chat history');
}

/**
 * Submit feedback for a message.
 */
export async function submitFeedback(feedback: FeedbackRequest): Promise<void> {
  const res = await fetch(`${API_BASE}/chat/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(feedback),
  });
  if (!res.ok) throw new Error('Failed to submit feedback');
}

/**
 * Get all problems.
 */
export async function getProblems(): Promise<ProblemListItem[]> {
  const res = await fetch(`${API_BASE}/problems`);
  if (!res.ok) throw new Error('Failed to fetch problems');
  const data = await res.json();
  return data.data;
}

/**
 * Get a single problem by ID.
 */
export async function getProblemById(id: string): Promise<ProblemContext> {
  const res = await fetch(`${API_BASE}/problems/${id}`);
  if (!res.ok) throw new Error('Failed to fetch problem');
  const data = await res.json();
  return data.data.context || data.data;
}

/**
 * Check installed runtimes in the local Docker Piston execution engine.
 */
export async function getRuntimes(): Promise<{
  available: boolean;
  runtimes: RuntimeInfo[];
  error?: string;
}> {
  try {
    const res = await fetch(`${API_BASE}/run/runtimes`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        available: false,
        runtimes: [],
        error: data.error || `Piston unavailable (HTTP ${res.status})`,
      };
    }
    return {
      available: Boolean(data.available),
      runtimes: Array.isArray(data.runtimes) ? data.runtimes : [],
    };
  } catch (err) {
    return {
      available: false,
      runtimes: [],
      error: err instanceof Error ? err.message : 'Backend unreachable',
    };
  }
}

/**
 * Compile and run code via the local Docker Piston execution engine (ephemeral).
 */
export async function runCode(params: {
  code: string;
  language: string;
  stdin?: string;
  problemId?: string;
  forceRaw?: boolean;
  examples?: ProblemExample[];
  codeSnippets?: Record<string, string>;
}): Promise<ExecutionResponse> {
  const res = await fetch(`${API_BASE}/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Run failed' }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

/**
 * Compile, execute against test cases, and persist submission in SQLite.
 */
export async function submitCode(params: {
  problemId: string;
  problemTitle?: string;
  difficulty?: string;
  code: string;
  language: string;
  stdin?: string;
  forceRaw?: boolean;
  examples?: ProblemExample[];
  codeSnippets?: Record<string, string>;
}): Promise<{ submission: Submission; execution: ExecutionResponse }> {
  const res = await fetch(`${API_BASE}/submissions`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const json = await res.json().catch(() => ({ error: 'Submission failed' }));
  if (!res.ok) {
    throw new Error(json.error || `HTTP ${res.status}`);
  }
  return json.data;
}

/**
 * Fetch saved submissions (optionally filtered by problemId).
 */
export async function getSubmissions(problemId?: string, limit = 30): Promise<Submission[]> {
  const qs = new URLSearchParams();
  if (problemId) qs.set('problemId', problemId);
  qs.set('limit', String(limit));
  const res = await fetch(`${API_BASE}/submissions?${qs.toString()}`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Failed to fetch submissions');
  const json = await res.json();
  return json.data || [];
}

/**
 * Fetch aggregate submission stats.
 */
export async function getSubmissionStats(): Promise<SubmissionStats> {
  const res = await fetch(`${API_BASE}/submissions/stats`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Failed to fetch submission stats');
  const json = await res.json();
  return json.data;
}

/**
 * Fetch a single submission by ID.
 */
export async function getSubmissionById(id: string): Promise<Submission> {
  const res = await fetch(`${API_BASE}/submissions/${id}`);
  if (!res.ok) throw new Error('Failed to fetch submission');
  const json = await res.json();
  return json.data;
}

/**
 * Get the current learner profile and long-term memories.
 */
export async function getUserProfile(): Promise<LearnerProfileData> {
  const res = await fetch(`${API_BASE}/user/profile`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Failed to fetch user profile');
  const json = await res.json();
  return json.data;
}

/**
 * Update learner preferences (skill level, language, goals).
 */
export async function updateUserProfile(data: Partial<UserProfile>): Promise<UserProfile> {
  const res = await fetch(`${API_BASE}/user/profile`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to update user profile');
  const json = await res.json();
  return json.data;
}

/**
 * Manually add a learning note / memory for the AI.
 */
export async function addUserMemory(data: {
  category: MemoryCategory;
  content: string;
  sourceProblem?: string;
}): Promise<UserMemory> {
  const res = await fetch(`${API_BASE}/user/memories`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to add memory');
  const json = await res.json();
  return json.data;
}

/**
 * Delete a specific memory by ID.
 */
export async function deleteUserMemory(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/user/memories/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete memory');
}

/**
 * Clear all memories.
 */
export async function clearUserMemories(): Promise<void> {
  const res = await fetch(`${API_BASE}/user/memories`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Failed to clear memories');
}

// ---------- Authentication ----------

export async function getAuthMe(): Promise<AuthUser | null> {
  try {
    const res = await fetch(`${API_BASE}/auth/me`, {
      credentials: 'include',
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.data?.user || null;
  } catch {
    return null;
  }
}

export async function loginUser(params: {
  email: string;
  password: string;
  rememberMe?: boolean;
}): Promise<AuthUser> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const json = await res.json().catch(() => ({ error: 'Sign in failed' }));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json.data.user;
}

export async function registerUser(params: {
  name: string;
  email: string;
  password: string;
  preferredLanguage?: string;
  rememberMe?: boolean;
}): Promise<AuthUser> {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const json = await res.json().catch(() => ({ error: 'Registration failed' }));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json.data.user;
}

export async function demoLoginUser(rememberMe = true): Promise<AuthUser> {
  const res = await fetch(`${API_BASE}/auth/demo`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rememberMe }),
  });
  const json = await res.json().catch(() => ({ error: 'Demo sign in failed' }));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json.data.user;
}

export async function logoutUser(): Promise<void> {
  await fetch(`${API_BASE}/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  }).catch(() => {});
}

