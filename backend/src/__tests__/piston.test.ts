import { describe, it, expect } from 'vitest';
import { classifyPistonResult, matchRuntime } from '../services/piston.service.js';
import type { RuntimeInfo } from '../types/index.js';

const MOCK_RUNTIMES: RuntimeInfo[] = [
  { language: 'c++', version: '10.2.0', aliases: ['cpp', 'g++'] },
  { language: 'python', version: '3.12.0', aliases: ['py', 'python3'] },
  { language: 'javascript', version: '20.11.1', aliases: ['node-javascript', 'js'] },
  { language: 'csharp.net', version: '5.0.201', aliases: ['csharp', 'cs'] },
];

describe('piston.service', () => {
  it('matches runtimes dynamically by language and alias', () => {
    expect(matchRuntime(MOCK_RUNTIMES, 'cpp')?.version).toBe('10.2.0');
    expect(matchRuntime(MOCK_RUNTIMES, 'python')?.version).toBe('3.12.0');
    expect(matchRuntime(MOCK_RUNTIMES, 'javascript')?.version).toBe('20.11.1');
    expect(matchRuntime(MOCK_RUNTIMES, 'csharp')?.language).toBe('csharp.net');
    expect(matchRuntime(MOCK_RUNTIMES, 'nonexistent')).toBeNull();
  });

  it('classifies compile, runtime, timeout, output limit, memory limit, and ok', () => {
    expect(classifyPistonResult({ compile: { code: 1, stderr: 'error' } })).toBe('COMPILE_ERROR');
    expect(classifyPistonResult({ run: { code: null, signal: 'SIGKILL', status: 'TO' } })).toBe('TIME_LIMIT_EXCEEDED');
    expect(classifyPistonResult({ run: { code: null, signal: 'SIGKILL', status: 'OL' } })).toBe('OUTPUT_LIMIT_EXCEEDED');
    expect(classifyPistonResult({ run: { code: 1, stderr: 'std::bad_alloc' } })).toBe('MEMORY_LIMIT_EXCEEDED');
    expect(classifyPistonResult({ run: { code: 139, signal: 'SIGSEGV' } })).toBe('RUNTIME_ERROR');
    expect(classifyPistonResult({ compile: { code: 0 }, run: { code: 0, stdout: '42' } })).toBe('OK');
  });
});
