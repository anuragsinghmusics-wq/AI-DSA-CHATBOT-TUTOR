// ============================
// Shared TypeScript Types
// ============================

// ---------- Enums ----------

export enum Difficulty {
  EASY = 'EASY',
  MEDIUM = 'MEDIUM',
  HARD = 'HARD',
}

export enum MessageRole {
  USER = 'USER',
  ASSISTANT = 'ASSISTANT',
}

export enum Intent {
  CONCEPT = 'concept',
  COMPLEXITY = 'complexity',
  DRY_RUN = 'dryrun',
  VISUALIZATION = 'visualization',
  DEBUGGING = 'debugging',
  THEORY = 'theory',
  CODE_REVIEW = 'code_review',
  REJECTED = 'rejected',
  OFF_TOPIC = 'off_topic',
}

// ---------- Problem ----------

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

// ---------- Chat ----------

export interface ChatMessageData {
  id: string;
  sessionId: string;
  role: MessageRole;
  content: string;
  intent?: string;
  wasSafe: boolean;
  createdAt: Date;
}

export interface ChatSessionData {
  id: string;
  userId: string;
  problemId: string;
  messages: ChatMessageData[];
  createdAt: Date;
  updatedAt: Date;
}

// ---------- API Request/Response ----------

export interface ChatRequest {
  sessionId?: string;
  problemId?: string;
  message: string;
  userCode?: string;
  language?: string;
  problemContext: ProblemContext;
}

export interface ChatHistoryResponse {
  sessionId: string;
  messages: ChatMessageData[];
}

export interface FeedbackRequest {
  messageId: string;
  rating: number;
  comment?: string;
}

// ---------- User Profile & Long-Term Memory ----------

export type MemoryCategory = 'WEAKNESS' | 'STRENGTH' | 'LEARNING_STYLE' | 'MILESTONE';

export interface UserProfileData {
  id: string;
  userId: string;
  name?: string;
  email?: string;
  skillLevel: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  preferredLanguage: string;
  learningGoals: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface UserMemoryData {
  id: string;
  userId: string;
  category: MemoryCategory;
  content: string;
  sourceProblem?: string | null;
  confidence: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface UpdateProfileRequest {
  name?: string;
  skillLevel?: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  preferredLanguage?: string;
  learningGoals?: string;
}

export interface CreateMemoryRequest {
  category: MemoryCategory;
  content: string;
  sourceProblem?: string;
}

export interface SafetyResult {
  safe: boolean;
  violations: string[];
}

export interface JudgeResult {
  approved: boolean;
  reason: string;
}

export interface GraphState {
  userMessage: string;
  userCode?: string;
  language?: string;
  problemContext: ProblemContext;
  chatHistory: ChatMessageData[];
  userProfile?: UserProfileData;
  userMemories?: UserMemoryData[];
  intent: Intent;
  constructedPrompt: string;
  ragContext: string;
  teacherResponse: string;
  safetyResult: SafetyResult;
  judgeResult: JudgeResult;
  finalResponse: string;
  error?: string;
}

// ---------- SSE Event ----------

export interface SSEEvent {
  type: 'token' | 'done' | 'error' | 'metadata';
  data: string;
  messageId?: string;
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

export interface SubmissionData {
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
  createdAt: Date;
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
