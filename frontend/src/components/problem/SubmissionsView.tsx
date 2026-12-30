'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Cpu,
  History,
  Loader2,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import Link from 'next/link';
import { getSubmissions, ApiError } from '@/lib/api';
import type { ExecutionStatus, Submission } from '@/types';

interface SubmissionsViewProps {
  problemId: string;
  refreshKey?: number;
  onLoadCode?: (code: string, language: string) => void;
}

const STATUS_META: Record<
  ExecutionStatus,
  { label: string; className: string }
> = {
  ACCEPTED: {
    label: 'Accepted',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  WRONG_ANSWER: {
    label: 'Wrong Answer',
    className: 'bg-red-50 text-red-700 border-red-200',
  },
  COMPILE_ERROR: {
    label: 'Compile Error',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  RUNTIME_ERROR: {
    label: 'Runtime Error',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  TIME_LIMIT_EXCEEDED: {
    label: 'Time Limit Exceeded',
    className: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  MEMORY_LIMIT_EXCEEDED: {
    label: 'Memory Limit Exceeded',
    className: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  OUTPUT_LIMIT_EXCEEDED: {
    label: 'Output Limit Exceeded',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  EXECUTED: {
    label: 'Executed (Raw)',
    className: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  INTERNAL_ERROR: {
    label: 'Internal Error',
    className: 'bg-gray-100 text-gray-700 border-gray-300',
  },
};

function formatMemory(memoryKb: number | null): string | null {
  if (memoryKb === null || memoryKb === undefined) return null;
  if (memoryKb >= 1024) return `${(memoryKb / 1024).toFixed(1)} MB`;
  return `${memoryKb} KB`;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SubmissionsView({
  problemId,
  refreshKey = 0,
  onLoadCode,
}: SubmissionsViewProps) {
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requiresAuth, setRequiresAuth] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setIsLoading(true);
      setError(null);
      setRequiresAuth(false);
      try {
        const list = await getSubmissions(problemId, 50);
        if (active) {
          setSubmissions(list);
          if (list.length > 0 && !expandedId) {
            setExpandedId(list[0].id);
          }
        }
      } catch (err) {
        if (active) {
          if (err instanceof ApiError && err.status === 401) {
            setRequiresAuth(true);
          } else {
            setError(err instanceof Error ? err.message : 'Failed to load submissions');
          }
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problemId, refreshKey]);

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center text-gray-400 text-xs gap-2 py-12">
        <Loader2 className="w-4 h-4 animate-spin text-brand-500" />
        Loading submissions…
      </div>
    );
  }

  if (requiresAuth) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-14 px-6 gap-2.5">
        <History className="w-8 h-8 opacity-40 text-brand-500" />
        <p className="text-xs font-bold text-gray-800">Sign in to track submissions</p>
        <p className="text-[11px] text-gray-500 max-w-[240px]">
          Submissions are saved privately to your account.
        </p>
        <Link
          href="/login"
          className="mt-1 px-4 py-1.5 rounded-lg bg-gradient-to-r from-brand-500 to-brand-600 text-white text-xs font-bold shadow-sm shadow-brand-500/20 hover:from-brand-600 hover:to-brand-700 transition-all"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (error) {
    return (
      <div className="px-5 py-6 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl m-4">
        {error}
      </div>
    );
  }

  if (submissions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-14 px-6 text-gray-400">
        <History className="w-8 h-8 mb-2 opacity-40" />
        <p className="text-xs font-semibold text-gray-600">No submissions yet</p>
        <p className="text-[11px] text-gray-400 mt-1">
          Click <span className="font-semibold text-emerald-700">Submit</span> in the code editor to compile, evaluate, and track your attempts.
        </p>
      </div>
    );
  }

  const acceptedCount = submissions.filter((s) => s.status === 'ACCEPTED').length;
  const acceptanceRate = Math.round((acceptedCount / submissions.length) * 100);

  return (
    <div className="px-4 py-4 space-y-3 animate-fade-in">
      {/* Summary bar */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Total</div>
          <div className="text-sm font-bold text-gray-900">{submissions.length}</div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Accepted</div>
          <div className="text-sm font-bold text-emerald-800">{acceptedCount}</div>
        </div>
        <div className="rounded-xl border border-orange-200 bg-orange-50/60 px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-brand-700">Rate</div>
          <div className="text-sm font-bold text-brand-800">{acceptanceRate}%</div>
        </div>
      </div>

      {/* Submission rows */}
      <div className="space-y-2">
        {submissions.map((sub) => {
          const meta = STATUS_META[sub.status] || STATUS_META.INTERNAL_ERROR;
          const isExpanded = expandedId === sub.id;
          const memStr = formatMemory(sub.memoryKb);
          const StatusIcon =
            sub.status === 'ACCEPTED'
              ? CheckCircle2
              : sub.status === 'COMPILE_ERROR' || sub.status === 'TIME_LIMIT_EXCEEDED'
              ? AlertTriangle
              : XCircle;

          return (
            <div
              key={sub.id}
              className="rounded-xl border border-gray-200 bg-white overflow-hidden shadow-xs"
            >
              <button
                onClick={() => setExpandedId(isExpanded ? null : sub.id)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-gray-50 transition-colors text-left"
              >
                <div className="min-w-0 flex flex-col gap-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.className}`}
                    >
                      <StatusIcon className="w-3 h-3" />
                      {meta.label}
                    </span>
                    <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 border border-gray-200">
                      {sub.language}
                      {sub.runtimeVersion ? ` ${sub.runtimeVersion}` : ''}
                    </span>
                    {sub.totalTests > 0 && (
                      <span className="text-[10px] font-medium text-gray-500">
                        {sub.passedTests}/{sub.totalTests} passed
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-[10px] text-gray-500">
                    <span>{formatTime(sub.createdAt)}</span>
                    {sub.runtimeMs !== null && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-2.5 h-2.5" />
                        {sub.runtimeMs} ms
                      </span>
                    )}
                    {memStr && (
                      <span className="inline-flex items-center gap-1">
                        <Cpu className="w-2.5 h-2.5" />
                        {memStr}
                      </span>
                    )}
                  </div>
                </div>
                {isExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                )}
              </button>

              {isExpanded && (
                <div className="border-t border-gray-200 bg-gray-50/60 px-3.5 py-3 space-y-2.5 text-xs">
                  {sub.compileOutput && (
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 mb-1">
                        Compiler Output
                      </div>
                      <pre className="text-[11px] font-mono text-amber-950 bg-amber-50 border border-amber-200 rounded-lg p-2.5 whitespace-pre-wrap break-all">
                        {sub.compileOutput}
                      </pre>
                    </div>
                  )}

                  {sub.stderr && (
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-red-700 mb-1">
                        Stderr
                      </div>
                      <pre className="text-[11px] font-mono text-red-800 bg-red-50 border border-red-200 rounded-lg p-2.5 whitespace-pre-wrap break-all">
                        {sub.stderr}
                      </pre>
                    </div>
                  )}

                  {sub.failedTestInput && (
                    <div className="grid grid-cols-1 gap-1.5 text-[11px]">
                      <div className="bg-white border border-gray-200 rounded-lg p-2">
                        <span className="text-[10px] font-bold uppercase text-gray-500 block">Input</span>
                        <code className="font-mono text-gray-800 break-all">{sub.failedTestInput}</code>
                      </div>
                      <div className="bg-red-50/70 border border-red-200 rounded-lg p-2">
                        <span className="text-[10px] font-bold uppercase text-red-700 block">Output</span>
                        <code className="font-mono text-red-900 break-all">{sub.failedActual || '(empty)'}</code>
                      </div>
                      <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-2">
                        <span className="text-[10px] font-bold uppercase text-emerald-700 block">Expected</span>
                        <code className="font-mono text-emerald-900 break-all">{sub.failedExpected}</code>
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                        Submitted Code
                      </span>
                      {onLoadCode && (
                        <button
                          onClick={() => onLoadCode(sub.code, sub.language)}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-brand-700 hover:text-brand-800 px-2 py-0.5 rounded-md bg-orange-50 border border-orange-200 hover:bg-orange-100 transition-colors"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          Load into Editor
                        </button>
                      )}
                    </div>
                    <pre className="text-[11px] font-mono text-slate-800 bg-white border border-slate-200 rounded-lg p-2.5 overflow-x-auto max-h-56">
                      {sub.code}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
