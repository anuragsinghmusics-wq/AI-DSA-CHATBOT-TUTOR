import { env } from '../config/env.js';
import type { RuntimeInfo } from '../types/index.js';
import { logger } from '../utils/logger.js';

export type PistonStageVerdict =
  | 'OK'
  | 'COMPILE_ERROR'
  | 'RUNTIME_ERROR'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'OUTPUT_LIMIT_EXCEEDED';

export interface PistonStageResult {
  stdout: string;
  stderr: string;
  output: string;
  code: number | null;
  signal: string | null;
  status: string | null;
  message: string | null;
  memory: number | null;     // bytes
  cpu_time: number | null;   // ms
  wall_time: number | null;  // ms
}

export interface PistonExecuteResult {
  language: string;
  version: string;
  compile?: PistonStageResult;
  run?: PistonStageResult;
  verdict: PistonStageVerdict;
  compileOutput: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
  runtimeMs: number | null;
  wallTimeMs: number | null;
  memoryKb: number | null;
}

export class PistonUnavailableError extends Error {
  public readonly statusCode = 503;
  constructor(message: string) {
    super(message);
    this.name = 'PistonUnavailableError';
  }
}

export class UnsupportedLanguageError extends Error {
  public readonly statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedLanguageError';
  }
}

// Maps frontend/Monaco language IDs to candidate Piston runtime names/aliases
const LANGUAGE_ALIASES: Record<string, string[]> = {
  cpp: ['c++', 'cpp', 'g++'],
  c: ['c', 'gcc'],
  python: ['python', 'python3', 'py'],
  javascript: ['javascript', 'node', 'js'],
  typescript: ['typescript', 'ts', 'tsc'],
  java: ['java'],
  csharp: ['csharp.net', 'csharp', 'cs', 'dotnet'],
  go: ['go', 'golang'],
  rust: ['rust', 'rs'],
  kotlin: ['kotlin', 'kt'],
  swift: ['swift'],
  ruby: ['ruby', 'rb'],
  dart: ['dart'],
  php: ['php'],
  bash: ['bash', 'sh'],
  perl: ['perl', 'pl'],
  haskell: ['haskell', 'hs'],
  sqlite3: ['sqlite3', 'sqlite', 'sql'],
};

const FILE_NAME_MAP: Record<string, string> = {
  java: 'Main.java',
  cpp: 'main.cpp',
  c: 'main.c',
  python: 'main.py',
  javascript: 'main.js',
  typescript: 'main.ts',
  go: 'main.go',
  rust: 'main.rs',
  csharp: 'Program.cs',
  kotlin: 'Main.kt',
  swift: 'main.swift',
  ruby: 'main.rb',
  dart: 'main.dart',
  php: 'main.php',
  bash: 'main.sh',
  perl: 'main.pl',
  haskell: 'main.hs',
  sqlite3: 'query.sql',
};

const CACHE_TTL_MS = 60_000;

export function classifyPistonResult(raw: {
  compile?: Partial<PistonStageResult>;
  run?: Partial<PistonStageResult>;
}): PistonStageVerdict {
  const compile = raw.compile;
  if (compile) {
    const compileFailed =
      (compile.code !== null && compile.code !== undefined && compile.code !== 0) ||
      Boolean(compile.signal) ||
      (compile.status !== null && compile.status !== undefined && compile.status !== '' && compile.status !== 'OK');
    if (compileFailed) return 'COMPILE_ERROR';
  }

  const run = raw.run;
  if (!run) return 'RUNTIME_ERROR';

  const msg = (run.message || '').toLowerCase();
  const stderr = (run.stderr || '').toLowerCase();

  if (
    run.status === 'TO' ||
    msg.includes('time limit') ||
    msg.includes('timed out')
  ) {
    return 'TIME_LIMIT_EXCEEDED';
  }

  if (
    run.status === 'OL' ||
    msg.includes('output limit')
  ) {
    return 'OUTPUT_LIMIT_EXCEEDED';
  }

  if (
    run.status === 'XX' ||
    msg.includes('out of memory') ||
    msg.includes('memory limit') ||
    stderr.includes('bad_alloc') ||
    stderr.includes('outofmemoryerror')
  ) {
    return 'MEMORY_LIMIT_EXCEEDED';
  }

  if (
    (run.code !== null && run.code !== undefined && run.code !== 0) ||
    Boolean(run.signal)
  ) {
    return 'RUNTIME_ERROR';
  }

  return 'OK';
}

export function matchRuntime(
  runtimes: RuntimeInfo[],
  requestedLanguage: string
): RuntimeInfo | null {
  const normalized = requestedLanguage.toLowerCase().trim();
  const candidates = LANGUAGE_ALIASES[normalized] || [normalized];

  // Prefer exact language name match first, then alias match
  for (const candidate of candidates) {
    const exact = runtimes.find((r) => r.language.toLowerCase() === candidate);
    if (exact) return exact;
  }
  for (const candidate of candidates) {
    const byAlias = runtimes.find((r) =>
      (r.aliases || []).some((a) => a.toLowerCase() === candidate)
    );
    if (byAlias) return byAlias;
  }
  return null;
}

export class PistonService {
  private cachedRuntimes: RuntimeInfo[] | null = null;
  private cacheTimestamp = 0;

  private get baseUrl(): string {
    return env.PISTON_URL.replace(/\/+$/, '');
  }

  async getRuntimes(forceRefresh = false): Promise<RuntimeInfo[]> {
    const now = Date.now();
    if (!forceRefresh && this.cachedRuntimes && now - this.cacheTimestamp < CACHE_TTL_MS) {
      return this.cachedRuntimes;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${this.baseUrl}/api/v2/runtimes`, {
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new PistonUnavailableError(`Piston runtimes check failed (HTTP ${res.status})`);
      }
      const data = (await res.json()) as RuntimeInfo[];
      this.cachedRuntimes = Array.isArray(data) ? data : [];
      this.cacheTimestamp = now;
      return this.cachedRuntimes;
    } catch (err) {
      if (err instanceof PistonUnavailableError) throw err;
      throw new PistonUnavailableError(
        `Cannot reach Docker Piston API at ${this.baseUrl}. Make sure deebug_piston_api is running.`
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async resolveRuntime(language: string): Promise<RuntimeInfo> {
    const runtimes = await this.getRuntimes();
    const matched = matchRuntime(runtimes, language);
    if (!matched) {
      throw new UnsupportedLanguageError(
        `Language "${language}" is not installed in Piston. Installed: ${runtimes.map((r) => `${r.language}@${r.version}`).join(', ')}`
      );
    }
    return matched;
  }

  async execute(params: {
    code: string;
    language: string;
    stdin?: string;
    fileName?: string;
    compileTimeoutMs?: number;
    runTimeoutMs?: number;
  }): Promise<PistonExecuteResult> {
    const runtime = await this.resolveRuntime(params.language);
    const fileName = params.fileName || FILE_NAME_MAP[params.language.toLowerCase()] || 'main';
    const compileTimeout = params.compileTimeoutMs ?? 60000;
    const runTimeout = params.runTimeoutMs ?? 30000;
    const runCpuTime = Math.min(runTimeout, 10000);

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      Math.max(env.PISTON_TIMEOUT_MS, compileTimeout + runTimeout + 10000)
    );

    const startedAt = Date.now();
    try {
      const res = await fetch(`${this.baseUrl}/api/v2/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: runtime.language,
          version: runtime.version,
          files: [{ name: fileName, content: params.code }],
          stdin: params.stdin ?? '',
          compile_timeout: compileTimeout,
          compile_cpu_time: compileTimeout,
          run_timeout: runTimeout,
          run_cpu_time: runCpuTime,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        logger.error('Piston execute error', { status: res.status, body: text });
        throw new PistonUnavailableError(
          `Piston execution failed (HTTP ${res.status})${text ? `: ${text.slice(0, 200)}` : ''}`
        );
      }

      const raw = (await res.json()) as {
        language: string;
        version: string;
        compile?: PistonStageResult;
        run?: PistonStageResult;
      };

      const elapsedMs = Date.now() - startedAt;
      const verdict = classifyPistonResult(raw);

      const compileOutput = raw.compile
        ? (raw.compile.stderr || raw.compile.output || raw.compile.stdout || '').trim()
        : '';

      const cpuTime =
        typeof raw.run?.cpu_time === 'number' ? Math.round(raw.run.cpu_time) : null;
      const wallTime =
        typeof raw.run?.wall_time === 'number' ? Math.round(raw.run.wall_time) : null;
      const memoryKb =
        typeof raw.run?.memory === 'number' ? Math.round(raw.run.memory / 1000) : null;

      return {
        language: raw.language || runtime.language,
        version: raw.version || runtime.version,
        compile: raw.compile,
        run: raw.run,
        verdict,
        compileOutput,
        stdout: raw.run?.stdout ?? '',
        stderr: raw.run?.stderr ?? '',
        exitCode:
          verdict === 'COMPILE_ERROR'
            ? (raw.compile?.code ?? -1)
            : (raw.run?.code ?? null),
        signal:
          verdict === 'COMPILE_ERROR'
            ? (raw.compile?.signal ?? null)
            : (raw.run?.signal ?? null),
        runtimeMs: cpuTime ?? wallTime ?? elapsedMs,
        wallTimeMs: wallTime,
        memoryKb,
      };
    } catch (err) {
      if (err instanceof PistonUnavailableError || err instanceof UnsupportedLanguageError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new PistonUnavailableError('Piston execution request timed out.');
      }
      throw new PistonUnavailableError(
        `Failed to communicate with Piston at ${this.baseUrl}: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

export const pistonService = new PistonService();
