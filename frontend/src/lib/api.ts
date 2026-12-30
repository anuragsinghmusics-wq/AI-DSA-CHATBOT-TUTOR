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

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export class ApiError extends Error {
  public readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * Send a chat message and receive a streaming SSE response.
 * Includes session cookie so chats and memory stay strictly scoped to the signed-in user.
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
  signal?: AbortSignal
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/chat`, {
      method: 'POST',
      credentials: 'include',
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
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return;
    }
    onError(err instanceof Error ? err.message : 'Request failed');
    return;
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Request failed' }));
    if (response.status === 401) {
      onError('Please sign in to chat with your AI tutor.');
      return;
    }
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
      if (signal?.aborted) break;

      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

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
      return;
    }
    onError(err instanceof Error ? err.message : 'Stream read error');
  } finally {
    reader.releaseLock();
  }
}

export async function getChatHistory(sessionId: string): Promise<Message[]> {
  const res = await fetch(`${API_BASE}/chat/history/${sessionId}`, {
    credentials: 'include',
  });
  if (!res.ok) throw new ApiError('Failed to fetch chat history', res.status);
  const data = await res.json();
  return data.data.messages;
}

export async function deleteChatHistory(sessionId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/chat/history/${sessionId}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new ApiError('Failed to delete chat history', res.status);
}

export async function submitFeedback(feedback: FeedbackRequest): Promise<void> {
  const res = await fetch(`${API_BASE}/chat/feedback`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(feedback),
  });
  if (!res.ok) throw new ApiError('Failed to submit feedback', res.status);
}

export async function getProblems(): Promise<ProblemListItem[]> {
  const res = await fetch(`${API_BASE}/problems`);
  if (!res.ok) throw new ApiError('Failed to fetch problems', res.status);
  const data = await res.json();
  return data.data;
}

export async function getProblemById(id: string): Promise<ProblemContext> {
  const res = await fetch(`${API_BASE}/problems/${id}`);
  if (!res.ok) throw new ApiError('Failed to fetch problem', res.status);
  const data = await res.json();
  return data.data.context || data.data;
}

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
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Run failed' }));
    throw new ApiError(
      res.status === 401 ? 'Please sign in to run code.' : (err.error || `HTTP ${res.status}`),
      res.status
    );
  }
  return res.json();
}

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
    throw new ApiError(
      res.status === 401 ? 'Please sign in to submit code.' : (json.error || `HTTP ${res.status}`),
      res.status
    );
  }
  return json.data;
}

export async function getSubmissions(problemId?: string, limit = 30): Promise<Submission[]> {
  const qs = new URLSearchParams();
  if (problemId) qs.set('problemId', problemId);
  qs.set('limit', String(limit));
  const res = await fetch(`${API_BASE}/submissions?${qs.toString()}`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new ApiError(
      res.status === 401 ? 'Sign in to view your submissions.' : 'Failed to fetch submissions',
      res.status
    );
  }
  const json = await res.json();
  return json.data || [];
}

export async function getSubmissionStats(): Promise<SubmissionStats> {
  const res = await fetch(`${API_BASE}/submissions/stats`, {
    credentials: 'include',
  });
  if (!res.ok) throw new ApiError('Failed to fetch submission stats', res.status);
  const json = await res.json();
  return json.data;
}

export async function getSubmissionById(id: string): Promise<Submission> {
  const res = await fetch(`${API_BASE}/submissions/${id}`, {
    credentials: 'include',
  });
  if (!res.ok) throw new ApiError('Failed to fetch submission', res.status);
  const json = await res.json();
  return json.data;
}

export async function getUserProfile(): Promise<LearnerProfileData> {
  const res = await fetch(`${API_BASE}/user/profile`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new ApiError(
      res.status === 401 ? 'Sign in to manage your profile and AI memories.' : 'Failed to fetch user profile',
      res.status
    );
  }
  const json = await res.json();
  return json.data;
}

export async function updateUserProfile(data: Partial<UserProfile>): Promise<UserProfile> {
  const res = await fetch(`${API_BASE}/user/profile`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new ApiError('Failed to update user profile', res.status);
  const json = await res.json();
  return json.data;
}

export async function addUserMemory(data: {
  category: MemoryCategory;
  content: string;
  sourceProblem?: string;
}): Promise<UserMemory> {
  const res = await fetch(`${API_BASE}/user/memories`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new ApiError('Failed to add memory', res.status);
  const json = await res.json();
  return json.data;
}

export async function deleteUserMemory(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/user/memories/${id}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new ApiError('Failed to delete memory', res.status);
}

export async function clearUserMemories(): Promise<void> {
  const res = await fetch(`${API_BASE}/user/memories`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new ApiError('Failed to clear memories', res.status);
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
  if (!res.ok) throw new ApiError(json.error || `HTTP ${res.status}`, res.status);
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
  if (!res.ok) throw new ApiError(json.error || `HTTP ${res.status}`, res.status);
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
  if (!res.ok) throw new ApiError(json.error || `HTTP ${res.status}`, res.status);
  return json.data.user;
}

export async function logoutUser(): Promise<void> {
  await fetch(`${API_BASE}/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  }).catch(() => {});
}
