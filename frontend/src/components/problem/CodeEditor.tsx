'use client';

import React, { useState, useEffect } from 'react';
import Editor from '@monaco-editor/react';
import {
  Play,
  Send,
  Terminal,
  Loader2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Cpu,
  FlaskConical,
} from 'lucide-react';
import { runCode, submitCode, getRuntimes } from '@/lib/api';
import type {
  ExecutionResponse,
  ExecutionStatus,
  ProblemExample,
  RuntimeInfo,
  Submission,
} from '@/types';

// Maps our frontend language ID → LeetCode's langSlug for code snippets
const LC_SLUG_MAP: Record<string, string> = {
  javascript: 'javascript',
  typescript: 'typescript',
  python: 'python3',
  java: 'java',
  cpp: 'cpp',
  c: 'c',
  csharp: 'csharp',
  go: 'golang',
  rust: 'rust',
  kotlin: 'kotlin',
  swift: 'swift',
  ruby: 'ruby',
  dart: 'dart',
  php: 'php',
  bash: 'bash',
};

const LANGUAGES = [
  { id: 'cpp',        name: 'C++' },
  { id: 'java',       name: 'Java' },
  { id: 'python',     name: 'Python' },
  { id: 'javascript', name: 'JavaScript' },
  { id: 'typescript', name: 'TypeScript' },
  { id: 'c',          name: 'C' },
  { id: 'csharp',     name: 'C#' },
  { id: 'go',         name: 'Go' },
  { id: 'rust',       name: 'Rust' },
  { id: 'kotlin',     name: 'Kotlin' },
  { id: 'swift',      name: 'Swift' },
  { id: 'ruby',       name: 'Ruby' },
  { id: 'dart',       name: 'Dart' },
  { id: 'php',        name: 'PHP' },
  { id: 'bash',       name: 'Bash' },
];

const RUNTIME_MATCH_MAP: Record<string, string[]> = {
  cpp: ['c++', 'cpp'],
  c: ['c', 'gcc'],
  python: ['python', 'python3', 'py'],
  javascript: ['javascript', 'node'],
  typescript: ['typescript', 'ts'],
  java: ['java'],
  csharp: ['csharp.net', 'csharp', 'dotnet'],
  go: ['go', 'golang'],
  rust: ['rust', 'rs'],
  kotlin: ['kotlin', 'kt'],
  swift: ['swift'],
  ruby: ['ruby', 'rb'],
  dart: ['dart'],
  php: ['php'],
  bash: ['bash', 'sh'],
};

const DEFAULT_CODE = '// Select a problem to load the starter code\n';

const VERDICT_STYLE: Record<ExecutionStatus, { label: string; className: string }> = {
  ACCEPTED:              { label: 'Accepted',              className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  WRONG_ANSWER:          { label: 'Wrong Answer',          className: 'bg-red-50 text-red-700 border-red-200' },
  COMPILE_ERROR:         { label: 'Compile Error',         className: 'bg-amber-50 text-amber-800 border-amber-200' },
  RUNTIME_ERROR:         { label: 'Runtime Error',         className: 'bg-rose-50 text-rose-700 border-rose-200' },
  TIME_LIMIT_EXCEEDED:   { label: 'Time Limit Exceeded',   className: 'bg-orange-50 text-orange-700 border-orange-200' },
  MEMORY_LIMIT_EXCEEDED: { label: 'Memory Limit Exceeded', className: 'bg-purple-50 text-purple-700 border-purple-200' },
  OUTPUT_LIMIT_EXCEEDED: { label: 'Output Limit Exceeded', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  EXECUTED:              { label: 'Executed',              className: 'bg-sky-50 text-sky-700 border-sky-200' },
  INTERNAL_ERROR:        { label: 'Internal Error',        className: 'bg-gray-100 text-gray-700 border-gray-300' },
};

function formatMemory(memoryKb: number | null): string | null {
  if (memoryKb === null || memoryKb === undefined) return null;
  if (memoryKb >= 1024) return `${(memoryKb / 1024).toFixed(1)} MB`;
  return `${memoryKb} KB`;
}

function matchInstalledVersion(runtimes: RuntimeInfo[], langId: string): string | null {
  const candidates = RUNTIME_MATCH_MAP[langId] || [langId];
  for (const c of candidates) {
    const exact = runtimes.find((r) => r.language.toLowerCase() === c);
    if (exact) return exact.version;
  }
  for (const c of candidates) {
    const byAlias = runtimes.find((r) => (r.aliases || []).some((a) => a.toLowerCase() === c));
    if (byAlias) return byAlias.version;
  }
  return null;
}

interface CodeEditorProps {
  code: string;
  onChange: (value: string | undefined) => void;
  language: string;
  onLanguageChange: (lang: string) => void;
  problemId?: string;
  problemTitle?: string;
  difficulty?: string;
  examples?: ProblemExample[];
  codeSnippets?: Record<string, string>;
  exampleTestcases?: string;
  onSubmissionComplete?: (submission: Submission) => void;
}

export function CodeEditor({
  code,
  onChange,
  language,
  onLanguageChange,
  problemId,
  problemTitle,
  difficulty,
  examples,
  codeSnippets,
  exampleTestcases,
  onSubmissionComplete,
}: CodeEditorProps) {
  const [isRunning, setIsRunning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [execResult, setExecResult] = useState<ExecutionResponse | null>(null);
  const [execAction, setExecAction] = useState<'run' | 'submit' | null>(null);
  const [execError, setExecError] = useState<string | null>(null);
  const [showPanel, setShowPanel] = useState(false);
  const [panelTab, setPanelTab] = useState<'testcase' | 'result'>('testcase');
  const [selectedCaseIdx, setSelectedCaseIdx] = useState(0);
  const [stdin, setStdin] = useState('');
  const [forceRaw, setForceRaw] = useState(false);

  const [pistonAvailable, setPistonAvailable] = useState<boolean | null>(null);
  const [pistonError, setPistonError] = useState<string | null>(null);
  const [runtimes, setRuntimes] = useState<RuntimeInfo[]>([]);

  useEffect(() => {
    let active = true;
    getRuntimes().then((res) => {
      if (!active) return;
      setPistonAvailable(res.available);
      setRuntimes(res.runtimes);
      setPistonError(res.error || null);
    });
    return () => {
      active = false;
    };
  }, []);

  // Auto-fill stdin from example test cases when problem changes
  useEffect(() => {
    if (exampleTestcases) {
      setStdin(exampleTestcases);
    }
    setSelectedCaseIdx(0);
    setExecResult(null);
    setExecError(null);
  }, [problemId, exampleTestcases]);

  const activeVersion = matchInstalledVersion(runtimes, language);
  const isBusy = isRunning || isSubmitting;

  const handleRun = async () => {
    if (isBusy || !code.trim()) return;
    setIsRunning(true);
    setExecAction('run');
    setShowPanel(true);
    setPanelTab('result');
    setExecResult(null);
    setExecError(null);
    setSelectedCaseIdx(0);

    try {
      const result = await runCode({
        code,
        language,
        stdin,
        problemId,
        forceRaw,
        examples,
        codeSnippets,
      });
      setExecResult(result);
    } catch (err) {
      setExecError(err instanceof Error ? err.message : 'Execution failed');
    } finally {
      setIsRunning(false);
    }
  };

  const handleSubmit = async () => {
    if (isBusy || !code.trim() || !problemId) return;
    setIsSubmitting(true);
    setExecAction('submit');
    setShowPanel(true);
    setPanelTab('result');
    setExecResult(null);
    setExecError(null);
    setSelectedCaseIdx(0);

    try {
      const { submission, execution } = await submitCode({
        problemId,
        problemTitle,
        difficulty,
        code,
        language,
        stdin,
        forceRaw,
        examples,
        codeSnippets,
      });
      setExecResult(execution);
      onSubmissionComplete?.(submission);
    } catch (err) {
      setExecError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const verdictMeta = execResult
    ? VERDICT_STYLE[execResult.status] || VERDICT_STYLE.INTERNAL_ERROR
    : null;
  const VerdictIcon = execResult?.status === 'ACCEPTED'
    ? CheckCircle2
    : execResult?.status === 'COMPILE_ERROR' || execResult?.status === 'TIME_LIMIT_EXCEEDED'
    ? AlertTriangle
    : XCircle;
  const activeCase = execResult?.testResults?.[selectedCaseIdx] ?? null;
  const memLabel = execResult ? formatMemory(execResult.memoryKb) : null;

  return (
    <div className="h-full flex flex-col bg-white border-x border-gray-200">
      {/* Toolbar */}
      <div className="px-4 py-2 bg-white border-b border-gray-200 flex justify-between items-center z-10 gap-2 shadow-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-gray-800 tracking-wider uppercase flex-shrink-0">
            Code Editor
          </span>
          {activeVersion && (
            <span
              className="hidden sm:inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200"
              title="Installed local Docker Piston runtime version"
            >
              v{activeVersion}
            </span>
          )}
        </div>

        <div className="flex gap-1.5 items-center ml-auto">
          {/* Language Selector */}
          <select
            value={language}
            onChange={(e) => onLanguageChange(e.target.value)}
            className="px-2 py-1 rounded-lg bg-white text-xs text-gray-700 font-medium border border-gray-200 focus:outline-none focus:border-brand-500 cursor-pointer hover:bg-gray-50 transition-colors shadow-xs"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.id} value={lang.id}>
                {lang.name}
              </option>
            ))}
          </select>

          {/* Testcase Panel Toggle */}
          <button
            onClick={() => {
              setShowPanel((prev) => (panelTab === 'testcase' ? !prev : true));
              setPanelTab('testcase');
            }}
            title="Toggle testcases / custom stdin"
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-xs text-gray-600 hover:text-gray-900 hover:bg-gray-50 transition-colors shadow-xs"
          >
            <Terminal className="w-3 h-3 text-gray-500" />
            <span className="hidden md:inline">Cases</span>
          </button>

          {/* Run Button */}
          <button
            onClick={handleRun}
            disabled={isBusy}
            className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed text-gray-800 border border-gray-300 text-xs font-bold transition-all duration-150 active:scale-95"
          >
            {isRunning ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Play className="w-3 h-3 fill-gray-700" />
            )}
            {isRunning ? 'Running…' : 'Run'}
          </button>

          {/* Submit Button */}
          <button
            onClick={handleSubmit}
            disabled={isBusy || !problemId}
            className="flex items-center gap-1.5 px-3.5 py-1 rounded-lg bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold transition-all duration-150 shadow-sm shadow-emerald-500/25 active:scale-95"
          >
            {isSubmitting ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Send className="w-3 h-3" />
            )}
            {isSubmitting ? 'Submitting…' : 'Submit'}
          </button>
        </div>
      </div>

      {/* Offline Piston notice */}
      {pistonAvailable === false && (
        <div className="px-4 py-1.5 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-800 flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="truncate">
            Local Docker Piston unreachable{pistonError ? `: ${pistonError}` : '.'}
          </span>
        </div>
      )}

      {/* Monaco Editor */}
      <div className="flex-1 min-h-0 relative bg-white">
        <Editor
          height="100%"
          language={language}
          theme="vs"
          value={code}
          onChange={onChange}
          options={{
            minimap: { enabled: false },
            fontSize: 13,
            lineHeight: 22,
            padding: { top: 14, bottom: 14 },
            scrollBeyondLastLine: false,
            smoothScrolling: true,
            cursorBlinking: 'smooth',
            cursorSmoothCaretAnimation: 'on',
            formatOnPaste: true,
            fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
          }}
        />
      </div>

      {/* Bottom Drawer — Testcase / Test Result */}
      {showPanel && (
        <div
          className="border-t border-gray-200 bg-white flex flex-col animate-fade-in shadow-md"
          style={{ height: '42%', minHeight: '190px' }}
        >
          {/* Drawer Tabs */}
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-gray-200 bg-gray-50 flex-shrink-0">
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPanelTab('testcase')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                  panelTab === 'testcase'
                    ? 'bg-white text-gray-900 border border-gray-200 shadow-xs'
                    : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                <FlaskConical className="w-3 h-3 text-brand-500" />
                Testcase
              </button>
              <button
                onClick={() => setPanelTab('result')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                  panelTab === 'result'
                    ? 'bg-white text-gray-900 border border-gray-200 shadow-xs'
                    : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                <Terminal className="w-3 h-3 text-emerald-600" />
                Test Result
              </button>
            </div>
            <button
              onClick={() => setShowPanel(false)}
              className="text-gray-400 hover:text-gray-600 text-xs transition-colors px-1.5 py-0.5"
              title="Close panel"
            >
              ✕
            </button>
          </div>

          {/* Drawer Body */}
          <div className="overflow-y-auto scrollbar-thin px-4 py-3 flex-1 text-xs bg-white space-y-3">
            {panelTab === 'testcase' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">
                    Execution Mode
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={forceRaw}
                      onChange={(e) => setForceRaw(e.target.checked)}
                      className="rounded border-gray-300 text-brand-500 focus:ring-brand-500"
                    />
                    Raw stdin/stdout mode
                  </label>
                </div>

                {!forceRaw && examples && examples.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">
                      Public Example Cases ({examples.length})
                    </div>
                    <div className="space-y-1.5">
                      {examples.map((ex, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-[11px]"
                        >
                          <div className="text-[10px] font-sans font-bold text-gray-500 mb-1">
                            Case {i + 1}
                          </div>
                          <div className="text-gray-800 break-all">
                            <span className="text-gray-500">Input: </span>
                            {ex.input}
                          </div>
                          <div className="text-emerald-800 break-all mt-0.5">
                            <span className="text-gray-500">Expected: </span>
                            {ex.output}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">
                    Custom Input (stdin — used in raw mode)
                  </span>
                  <textarea
                    value={stdin}
                    onChange={(e) => setStdin(e.target.value)}
                    placeholder="Enter custom stdin here..."
                    rows={3}
                    className="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-xs font-mono text-gray-800 placeholder-gray-400 focus:outline-none focus:border-brand-500 resize-none"
                  />
                </div>
              </div>
            ) : isBusy ? (
              <div className="flex items-center gap-2 text-gray-500 py-4">
                <Loader2 className="w-4 h-4 animate-spin text-brand-500" />
                <span>
                  {execAction === 'submit'
                    ? 'Compiling, evaluating test cases, and saving submission…'
                    : 'Compiling and running your code…'}
                </span>
              </div>
            ) : execError ? (
              <pre className="text-red-700 bg-red-50 border border-red-200 p-3 rounded-lg whitespace-pre-wrap break-all font-mono">
                {execError}
              </pre>
            ) : execResult ? (
              <div className="space-y-3">
                {/* Verdict Header */}
                <div className="flex flex-wrap items-center gap-2">
                  {verdictMeta && (
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-0.5 rounded-full border ${verdictMeta.className}`}
                    >
                      <VerdictIcon className="w-3.5 h-3.5" />
                      {verdictMeta.label}
                    </span>
                  )}
                  {execResult.totalTests > 0 && (
                    <span className="text-[11px] font-semibold text-gray-700">
                      {execResult.passedTests}/{execResult.totalTests} testcases passed
                    </span>
                  )}
                  {execResult.runtimeMs !== null && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-gray-600 bg-gray-100 px-2 py-0.5 rounded-md border border-gray-200">
                      <Clock className="w-3 h-3" />
                      {execResult.runtimeMs} ms
                    </span>
                  )}
                  {memLabel && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-gray-600 bg-gray-100 px-2 py-0.5 rounded-md border border-gray-200">
                      <Cpu className="w-3 h-3" />
                      {memLabel}
                    </span>
                  )}
                  <span className="text-[10px] text-gray-400 ml-auto">
                    {execResult.language} {execResult.version} · {execResult.mode}
                  </span>
                </div>

                {execResult.note && (
                  <div className="text-[11px] text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-3 py-1.5">
                    {execResult.note}
                  </div>
                )}

                {execResult.compileOutput && (
                  <div>
                    <span className="text-[10px] font-bold text-amber-800 uppercase tracking-widest block mb-1">
                      Compiler Output
                    </span>
                    <pre className="text-amber-950 bg-amber-50 border border-amber-200 p-3 rounded-lg whitespace-pre-wrap break-all font-mono text-[11px]">
                      {execResult.compileOutput}
                    </pre>
                  </div>
                )}

                {/* Per-case pills (harness mode) */}
                {execResult.testResults.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {execResult.testResults.map((tc, idx) => (
                        <button
                          key={tc.index}
                          onClick={() => setSelectedCaseIdx(idx)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                            selectedCaseIdx === idx
                              ? 'ring-2 ring-brand-500/30 border-gray-400 bg-white text-gray-900'
                              : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              tc.passed ? 'bg-emerald-500' : 'bg-red-500'
                            }`}
                          />
                          Case {tc.index}
                        </button>
                      ))}
                    </div>

                    {activeCase && (
                      <div className="space-y-2 font-mono text-[11px]">
                        <div>
                          <span className="text-[10px] font-sans font-bold text-gray-500 uppercase tracking-wider block mb-0.5">
                            Input
                          </span>
                          <pre className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 whitespace-pre-wrap break-all">
                            {activeCase.input}
                          </pre>
                        </div>
                        {activeCase.stdout && (
                          <div>
                            <span className="text-[10px] font-sans font-bold text-gray-500 uppercase tracking-wider block mb-0.5">
                              Stdout
                            </span>
                            <pre className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-700 whitespace-pre-wrap break-all">
                              {activeCase.stdout}
                            </pre>
                          </div>
                        )}
                        {activeCase.error ? (
                          <div>
                            <span className="text-[10px] font-sans font-bold text-red-600 uppercase tracking-wider block mb-0.5">
                              Runtime Error
                            </span>
                            <pre className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-red-800 whitespace-pre-wrap break-all">
                              {activeCase.error}
                            </pre>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            <div>
                              <span className="text-[10px] font-sans font-bold text-gray-500 uppercase tracking-wider block mb-0.5">
                                Output
                              </span>
                              <pre
                                className={`rounded-lg px-3 py-2 border whitespace-pre-wrap break-all ${
                                  activeCase.passed
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                    : 'bg-red-50 border-red-200 text-red-900'
                                }`}
                              >
                                {activeCase.actual || '(empty)'}
                              </pre>
                            </div>
                            <div>
                              <span className="text-[10px] font-sans font-bold text-gray-500 uppercase tracking-wider block mb-0.5">
                                Expected
                              </span>
                              <pre className="bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2 text-emerald-900 whitespace-pre-wrap break-all">
                                {activeCase.expected}
                              </pre>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Raw stdout / stderr */}
                {execResult.testResults.length === 0 && execResult.stdout && (
                  <div>
                    <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest block mb-1">
                      Stdout
                    </span>
                    <pre className="text-gray-800 bg-slate-50 border border-slate-200 p-3 rounded-lg whitespace-pre-wrap break-all font-mono">
                      {execResult.stdout}
                    </pre>
                  </div>
                )}
                {execResult.stderr && (
                  <div>
                    <span className="text-[10px] font-bold text-red-600 uppercase tracking-widest block mb-1">
                      Stderr
                    </span>
                    <pre className="text-red-700 bg-red-50 border border-red-200 p-3 rounded-lg whitespace-pre-wrap break-all font-mono">
                      {execResult.stderr}
                    </pre>
                  </div>
                )}
                {execResult.testResults.length === 0 &&
                  !execResult.stdout &&
                  !execResult.stderr &&
                  !execResult.compileOutput && (
                    <span className="text-gray-400">(no output)</span>
                  )}
              </div>
            ) : (
              <div className="text-gray-400 text-xs py-6 text-center">
                Run or submit your code to see compiler output, verdicts, and test results.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Returns the correct starter snippet for a given language, or a default */
export function getStarterCode(codeSnippets: Record<string, string> | undefined, language: string): string {
  if (!codeSnippets) return DEFAULT_CODE;
  const slug = LC_SLUG_MAP[language] || language;
  return codeSnippets[slug] || DEFAULT_CODE;
}
