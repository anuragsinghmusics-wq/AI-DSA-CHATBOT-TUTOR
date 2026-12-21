// ============================
// Frontend TypeScript Types
// ============================

export enum Difficulty {
  EASY = 'EASY',
  MEDIUM = 'MEDIUM',
  HARD = 'HARD',
}

export interface ProblemExample {
  input: string;
  output: string;
  explanation?: string;
}

export interface ProblemContext {
  id: string;
  title: string;
  description: string;
  constraints: string[];
  examples: ProblemExample[];
  difficulty: Difficulty;
  tags: string[];
  companies?: string[];
  category?: string;
  acceptanceRate?: number;
  likes?: number;
  dislikes?: number;
  /** Map of language slug → starter function snippet (from LeetCode) */
  codeSnippets?: Record<string, string>;
  /** Raw example test cases string from LeetCode */
  exampleTestcases?: string;
}

export interface ProblemListItem {
  id: string;
  title: string;
  difficulty: Difficulty;
  tags: string[];
  companies?: string[];
}

export interface Message {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  intent?: string;
  wasSafe?: boolean;
  createdAt: Date;
  isStreaming?: boolean;
}

export interface ChatSession {
  id: string;
  messages: Message[];
}

export interface FeedbackRequest {
  messageId: string;
  rating: number;
  comment?: string;
}

export interface SSEEvent {
  type: 'token' | 'done' | 'error' | 'metadata';
  data: string;
}

// ---------- User Profile & Long-Term Memory ----------

export type MemoryCategory = 'WEAKNESS' | 'STRENGTH' | 'LEARNING_STYLE' | 'MILESTONE';

export interface UserProfile {
  id: string;
  userId: string;
  name?: string;
  skillLevel: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  preferredLanguage: string;
  learningGoals: string;
}

export interface UserMemory {
  id: string;
  userId: string;
  category: MemoryCategory;
  content: string;
  sourceProblem?: string | null;
  confidence: number;
  createdAt: string;
  updatedAt: string;
}

export interface LearnerProfileData {
  user: {
    id: string;
    name: string;
    email: string;
  };
  profile: UserProfile;
  memories: UserMemory[];
}

// ---------- Code Execution & Submissions ----------

export type ExecutionStatus =
  | 'ACCEPTED'
  | 'WRONG_ANSWER'
  | 'COMPILE_ERROR'
  | 'RUNTIME_ERROR'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'OUTPUT_LIMIT_EXCEEDED'
  | 'EXECUTED'
  | 'INTERNAL_ERROR';

export interface RuntimeInfo {
  language: string;
  version: string;
  aliases: string[];
  runtime?: string;
}

export interface TestCaseResult {
  index: number;
  input: string;
  expected: string;
  actual: string;
  passed: boolean;
  stdout?: string;
  error?: string;
  runtimeMs?: number | null;
}

export interface ExecutionResponse {
  status: ExecutionStatus;
  mode: 'harness' | 'raw';
  language: string;
  version: string;
  compileOutput: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
  runtimeMs: number | null;
  wallTimeMs: number | null;
  memoryKb: number | null;
  passedTests: number;
  totalTests: number;
  testResults: TestCaseResult[];
  failedTestInput?: string | null;
  failedExpected?: string | null;
  failedActual?: string | null;
  note?: string;
}

export interface Submission {
  id: string;
  userId: string;
  problemId: string;
  problemTitle: string;
  difficulty: string;
  language: string;
  runtimeVersion: string | null;
  code: string;
  status: ExecutionStatus;
  mode: 'harness' | 'raw';
  passedTests: number;
  totalTests: number;
  runtimeMs: number | null;
  wallTimeMs: number | null;
  memoryKb: number | null;
  compileOutput: string | null;
  stdout: string | null;
  stderr: string | null;
  failedTestInput: string | null;
  failedExpected: string | null;
  failedActual: string | null;
  testResults: TestCaseResult[];
  createdAt: string;
}

export interface SubmissionStats {
  totalSubmissions: number;
  acceptedSubmissions: number;
  acceptanceRate: number;
  solvedProblemCount: number;
  solvedProblemIds: string[];
  byStatus: Record<string, number>;
  byLanguage: Record<string, number>;
  byDifficulty: {
    EASY: number;
    MEDIUM: number;
    HARD: number;
  };
}

// ---------- Auth ----------

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  profile?: {
    skillLevel: string;
    preferredLanguage: string;
    learningGoals: string;
  } | null;
}
