import type { ProblemExample, TestCaseResult } from '../types/index.js';

export const HARNESS_MARKER = '__DEEBUG_HARNESS_RESULT__:';

export interface ParsedTestCase {
  index: number;
  rawInput: string;
  rawExpected: string;
  args: unknown[];
}

export interface MethodSignature {
  language: 'python' | 'javascript' | 'typescript' | 'cpp' | 'java';
  methodName: string;
  paramNames: string[];
  paramTypes: string[];
  returnType: string;
}

export interface PreparedExecution {
  mode: 'harness' | 'raw';
  code: string;
  fileName?: string;
  stdin: string;
  testCases: ParsedTestCase[];
  note?: string;
}

const HARNESS_LANGS = new Set(['python', 'javascript', 'typescript', 'cpp', 'java']);

/**
 * Checks whether user code already provides a standalone program entry point.
 */
export function hasStandaloneEntryPoint(code: string, language: string): boolean {
  switch (language) {
    case 'cpp':
    case 'c':
      return /\bint\s+main\s*\(/.test(code) || /\bvoid\s+main\s*\(/.test(code);
    case 'java':
      return /\bpublic\s+static\s+void\s+main\s*\(/.test(code);
    case 'python':
      return /if\s+__name__\s*==\s*['"]__main__['"]/.test(code) || /\binput\s*\(/.test(code);
    case 'javascript':
    case 'typescript':
      return /\bfs\.readFileSync\s*\(\s*0/.test(code) || /\bprocess\.stdin\b/.test(code);
    default:
      return true;
  }
}

/**
 * Checks for LeetCode special wrapper types that cannot be serialized as plain JSON.
 */
function usesSpecialLeetCodeTypes(snippet: string): boolean {
  return /\b(ListNode|TreeNode|Node)\s*[\*\&\?]?(\s|,|\)|>)/.test(snippet);
}

/**
 * Parses a JSON-like literal safely (handles LeetCode single quotes and Python True/False/None).
 */
export function parseLiteralValue(raw: string): { ok: boolean; value: unknown } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, value: undefined };

  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    // Try normalizing Python-style booleans/null or single-quoted strings
    const normalized = trimmed
      .replace(/\bTrue\b/g, 'true')
      .replace(/\bFalse\b/g, 'false')
      .replace(/\bNone\b/g, 'null');
    try {
      return { ok: true, value: JSON.parse(normalized) };
    } catch {
      return { ok: false, value: trimmed };
    }
  }
}

/**
 * Splits a comma-separated LeetCode input assignment string like:
 * `nums = [2,7,11,15], target = 9` or `s = "a, b", k = 2`
 */
export function parseInputAssignments(input: string): Array<{ name?: string; value: unknown }> | null {
  const text = input.trim();
  if (!text) return [];

  const parts: string[] = [];
  let current = '';
  let depthBracket = 0;
  let depthBrace = 0;
  let depthParen = 0;
  let inString: '"' | "'" | null = null;
  let escape = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escape) {
      current += ch;
      escape = false;
      continue;
    }
    if (inString) {
      current += ch;
      if (ch === '\\') {
        escape = true;
      } else if (ch === inString) {
        inString = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = ch;
      current += ch;
      continue;
    }
    if (ch === '[') depthBracket++;
    else if (ch === ']') depthBracket--;
    else if (ch === '{') depthBrace++;
    else if (ch === '}') depthBrace--;
    else if (ch === '(') depthParen++;
    else if (ch === ')') depthParen--;

    if (ch === ',' && depthBracket === 0 && depthBrace === 0 && depthParen === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());

  const args: Array<{ name?: string; value: unknown }> = [];
  for (const part of parts) {
    const eqIdx = findTopLevelEquals(part);
    if (eqIdx !== -1) {
      const name = part.slice(0, eqIdx).trim();
      const valRaw = part.slice(eqIdx + 1).trim();
      const parsed = parseLiteralValue(valRaw);
      if (!parsed.ok) return null;
      args.push({ name, value: parsed.value });
    } else {
      const parsed = parseLiteralValue(part);
      if (!parsed.ok) return null;
      args.push({ value: parsed.value });
    }
  }
  return args;
}

function findTopLevelEquals(text: string): number {
  let inString: '"' | "'" | null = null;
  let escape = false;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escape) { escape = false; continue; }
    if (inString) {
      if (ch === '\\') escape = true;
      else if (ch === inString) inString = null;
      continue;
    }
    if (ch === '"' || ch === "'") { inString = ch; continue; }
    if (ch === '[' || ch === '{' || ch === '(') depth++;
    else if (ch === ']' || ch === '}' || ch === ')') depth--;
    else if (ch === '=' && depth === 0 && text[i + 1] !== '=' && text[i - 1] !== '!' && text[i - 1] !== '<' && text[i - 1] !== '>') {
      return i;
    }
  }
  return -1;
}

function splitTopLevelCommas(text: string): string[] {
  const result: string[] = [];
  let cur = '';
  let depth = 0;
  for (const ch of text) {
    if (ch === '<' || ch === '[' || ch === '(') depth++;
    else if (ch === '>' || ch === ']' || ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      if (cur.trim()) result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) result.push(cur.trim());
  return result;
}

export function extractMethodSignature(snippet: string, language: string): MethodSignature | null {
  if (!snippet || usesSpecialLeetCodeTypes(snippet)) return null;

  if (language === 'python') {
    const match = snippet.match(/class\s+Solution[\s\S]*?def\s+([A-Za-z_]\w*)\s*\(\s*self(?:\s*,\s*([^)]*))?\)\s*(?:->\s*([^:]+))?:/);
    if (!match) return null;
    const methodName = match[1];
    const paramsRaw = (match[2] || '').trim();
    const returnType = (match[3] || '').trim();
    const paramNames: string[] = [];
    const paramTypes: string[] = [];
    if (paramsRaw) {
      for (const p of splitTopLevelCommas(paramsRaw)) {
        const [namePart, typePart] = p.split(':').map((s) => s.trim());
        paramNames.push(namePart);
        paramTypes.push(typePart || 'Any');
      }
    }
    return { language: 'python', methodName, paramNames, paramTypes, returnType };
  }

  if (language === 'javascript') {
    const match = snippet.match(/var\s+([A-Za-z_]\w*)\s*=\s*function\s*\(([^)]*)\)/)
      || snippet.match(/function\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/);
    if (!match) return null;
    const params = match[2].trim() ? splitTopLevelCommas(match[2]).map((p) => p.trim()) : [];
    return {
      language: 'javascript',
      methodName: match[1],
      paramNames: params,
      paramTypes: params.map(() => 'any'),
      returnType: 'any',
    };
  }

  if (language === 'typescript') {
    const match = snippet.match(/function\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:\s*([^{]+)/);
    if (!match) return null;
    const paramNames: string[] = [];
    const paramTypes: string[] = [];
    if (match[2].trim()) {
      for (const p of splitTopLevelCommas(match[2])) {
        const [namePart, typePart] = p.split(':').map((s) => s.trim());
        paramNames.push(namePart);
        paramTypes.push(typePart || 'any');
      }
    }
    return {
      language: 'typescript',
      methodName: match[1],
      paramNames,
      paramTypes,
      returnType: match[3].trim(),
    };
  }

  if (language === 'cpp') {
    const match = snippet.match(/class\s+Solution\s*\{[\s\S]*?public:\s*([\w:<>\s,&*]+?)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/);
    if (!match) return null;
    const returnType = match[1].trim();
    const methodName = match[2].trim();
    const paramNames: string[] = [];
    const paramTypes: string[] = [];
    if (match[3].trim()) {
      for (const p of splitTopLevelCommas(match[3])) {
        const pm = p.trim().match(/^([\w:<>\s*&]+?)\s+([A-Za-z_]\w*)$/);
        if (!pm) return null;
        paramTypes.push(pm[1].replace(/\s*&\s*/g, '').replace(/\bconst\s+/g, '').trim());
        paramNames.push(pm[2].trim());
      }
    }
    return { language: 'cpp', methodName, paramNames, paramTypes, returnType };
  }

  if (language === 'java') {
    const match = snippet.match(/class\s+Solution\s*\{[\s\S]*?public\s+([\w<>\[\],\s]+?)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/);
    if (!match) return null;
    const returnType = match[1].trim();
    const methodName = match[2].trim();
    const paramNames: string[] = [];
    const paramTypes: string[] = [];
    if (match[3].trim()) {
      for (const p of splitTopLevelCommas(match[3])) {
        const pm = p.trim().match(/^([\w<>\[\],\s]+?)\s+([A-Za-z_]\w*)$/);
        if (!pm) return null;
        paramTypes.push(pm[1].trim());
        paramNames.push(pm[2].trim());
      }
    }
    return { language: 'java', methodName, paramNames, paramTypes, returnType };
  }

  return null;
}

function cppLiteral(value: unknown, type: string): string | null {
  const t = type.replace(/\s+/g, '');
  if (t === 'int' || t === 'long' || t === 'longlong' || t === 'int64_t') {
    return typeof value === 'number' ? String(value) : null;
  }
  if (t === 'double' || t === 'float') {
    return typeof value === 'number' ? String(value) : null;
  }
  if (t === 'bool') {
    return typeof value === 'boolean' ? (value ? 'true' : 'false') : null;
  }
  if (t === 'char') {
    if (typeof value !== 'string' || value.length !== 1) return null;
    return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  }
  if (t === 'string' || t === 'std::string') {
    return typeof value === 'string' ? `std::string(${JSON.stringify(value)})` : null;
  }
  if (t.startsWith('vector<') && t.endsWith('>')) {
    if (!Array.isArray(value)) return null;
    const inner = t.slice(7, -1);
    const items: string[] = [];
    for (const v of value) {
      const lit = cppLiteral(v, inner);
      if (lit === null) return null;
      items.push(lit);
    }
    return `std::vector<${inner}>{${items.join(', ')}}`;
  }
  return null;
}

function javaLiteral(value: unknown, type: string): string | null {
  const t = type.replace(/\s+/g, '');
  if (t === 'int' || t === 'Integer') return typeof value === 'number' ? String(value) : null;
  if (t === 'long' || t === 'Long') return typeof value === 'number' ? `${value}L` : null;
  if (t === 'double' || t === 'Double') return typeof value === 'number' ? `${value}d` : null;
  if (t === 'float' || t === 'Float') return typeof value === 'number' ? `${value}f` : null;
  if (t === 'boolean' || t === 'Boolean') return typeof value === 'boolean' ? (value ? 'true' : 'false') : null;
  if (t === 'char' || t === 'Character') {
    if (typeof value !== 'string' || value.length !== 1) return null;
    return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  }
  if (t === 'String') return typeof value === 'string' ? JSON.stringify(value) : null;
  if (t.endsWith('[]')) {
    if (!Array.isArray(value)) return null;
    const inner = t.slice(0, -2);
    const items: string[] = [];
    for (const v of value) {
      const lit = javaLiteral(v, inner);
      if (lit === null) return null;
      items.push(lit);
    }
    return `new ${inner}[]{${items.join(', ')}}`;
  }
  if (t.startsWith('List<') && t.endsWith('>')) {
    if (!Array.isArray(value)) return null;
    const inner = t.slice(5, -1);
    const items: string[] = [];
    for (const v of value) {
      const lit = javaLiteral(v, inner);
      if (lit === null) return null;
      items.push(lit);
    }
    return `new ArrayList<>(Arrays.asList(${items.join(', ')}))`;
  }
  return null;
}

function buildPythonHarness(userCode: string, sig: MethodSignature, testCases: ParsedTestCase[]): string {
  const casesJson = JSON.stringify(testCases.map((tc) => ({ index: tc.index, args: tc.args })));
  return `import json, io, contextlib, time
from typing import *
from collections import *
import math, heapq, bisect, itertools, functools

${userCode}

def __deebug_run():
    sol = Solution()
    fn = getattr(sol, ${JSON.stringify(sig.methodName)})
    cases = json.loads(${JSON.stringify(casesJson)})
    results = []
    for c in cases:
        buf = io.StringIO()
        t0 = time.perf_counter()
        try:
            with contextlib.redirect_stdout(buf):
                val = fn(*c["args"])
            ms = int((time.perf_counter() - t0) * 1000)
            results.append({"index": c["index"], "actual": json.dumps(val), "stdout": buf.getvalue(), "error": None, "runtimeMs": ms})
        except Exception as e:
            ms = int((time.perf_counter() - t0) * 1000)
            results.append({"index": c["index"], "actual": "", "stdout": buf.getvalue(), "error": f"{type(e).__name__}: {e}", "runtimeMs": ms})
    print(${JSON.stringify(HARNESS_MARKER)} + json.dumps(results))

if __name__ == "__main__":
    __deebug_run()
`;
}

function buildJsHarness(userCode: string, sig: MethodSignature, testCases: ParsedTestCase[]): string {
  const casesJson = JSON.stringify(testCases.map((tc) => ({ index: tc.index, args: tc.args })));
  return `${userCode}

(() => {
  const cases = JSON.parse(${JSON.stringify(casesJson)});
  const results = [];
  const origLog = console.log;
  for (const c of cases) {
    const logs = [];
    console.log = (...a) => logs.push(a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' '));
    const t0 = Date.now();
    try {
      const val = ${sig.methodName}(...c.args);
      const ms = Date.now() - t0;
      console.log = origLog;
      results.push({ index: c.index, actual: JSON.stringify(val), stdout: logs.join('\\n'), error: null, runtimeMs: ms });
    } catch (e) {
      const ms = Date.now() - t0;
      console.log = origLog;
      results.push({ index: c.index, actual: '', stdout: logs.join('\\n'), error: String(e), runtimeMs: ms });
    }
  }
  console.log = origLog;
  console.log(${JSON.stringify(HARNESS_MARKER)} + JSON.stringify(results));
})();
`;
}

function buildTsHarness(userCode: string, sig: MethodSignature, testCases: ParsedTestCase[]): string {
  const casesJson = JSON.stringify(testCases.map((tc) => ({ index: tc.index, args: tc.args })));
  return `${userCode}

(() => {
  const cases: Array<{ index: number; args: any[] }> = JSON.parse(${JSON.stringify(casesJson)});
  const results: any[] = [];
  const origLog = console.log;
  for (const c of cases) {
    const logs: string[] = [];
    console.log = (...a: any[]) => logs.push(a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' '));
    const t0 = Date.now();
    try {
      const val = (${sig.methodName} as any)(...c.args);
      const ms = Date.now() - t0;
      console.log = origLog;
      results.push({ index: c.index, actual: JSON.stringify(val), stdout: logs.join('\\n'), error: null, runtimeMs: ms });
    } catch (e: any) {
      const ms = Date.now() - t0;
      console.log = origLog;
      results.push({ index: c.index, actual: '', stdout: logs.join('\\n'), error: String(e), runtimeMs: ms });
    }
  }
  console.log = origLog;
  console.log(${JSON.stringify(HARNESS_MARKER)} + JSON.stringify(results));
})();
`;
}

function buildCppHarness(userCode: string, sig: MethodSignature, testCases: ParsedTestCase[]): string | null {
  const caseBlocks: string[] = [];
  for (const tc of testCases) {
    if (tc.args.length !== sig.paramTypes.length) return null;
    const decls: string[] = [];
    const callArgs: string[] = [];
    for (let i = 0; i < sig.paramTypes.length; i++) {
      const lit = cppLiteral(tc.args[i], sig.paramTypes[i]);
      if (lit === null) return null;
      decls.push(`auto __arg${i} = ${lit};`);
      callArgs.push(`__arg${i}`);
    }
    const callExpr = `sol.${sig.methodName}(${callArgs.join(', ')})`;
    const isVoid = sig.returnType === 'void';
    caseBlocks.push(`
    {
      std::ostringstream __cap;
      std::streambuf* __old = std::cout.rdbuf(__cap.rdbuf());
      auto __t0 = std::chrono::steady_clock::now();
      std::string __actual;
      std::string __err;
      try {
        ${decls.join('\n        ')}
        ${isVoid ? `${callExpr}; __actual = "null";` : `auto __res = ${callExpr}; __actual = __deebug_to_json(__res);`}
      } catch (const std::exception& e) {
        __err = e.what();
      } catch (...) {
        __err = "Unknown exception";
      }
      auto __ms = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - __t0).count();
      std::cout.rdbuf(__old);
      if (!__first) std::cout << ",";
      __first = false;
      std::cout << "{\\"index\\":${tc.index},\\"actual\\":" << __deebug_quote(__actual)
                << ",\\"stdout\\":" << __deebug_quote(__cap.str())
                << ",\\"error\\":" << (__err.empty() ? "null" : __deebug_quote(__err))
                << ",\\"runtimeMs\\":" << __ms << "}";
    }`);
  }

  return `#include <iostream>
#include <vector>
#include <string>
#include <sstream>
#include <chrono>
#include <algorithm>
#include <unordered_map>
#include <unordered_set>
#include <map>
#include <set>
#include <queue>
#include <stack>
#include <cmath>
#include <climits>
#include <numeric>
#include <stdexcept>
using namespace std;

${userCode}

static std::string __deebug_quote(const std::string& s) {
  std::ostringstream o;
  o << '"';
  for (unsigned char c : s) {
    switch (c) {
      case '"': o << "\\\\\\""; break;
      case '\\\\': o << "\\\\\\\\"; break;
      case '\\b': o << "\\\\b"; break;
      case '\\f': o << "\\\\f"; break;
      case '\\n': o << "\\\\n"; break;
      case '\\r': o << "\\\\r"; break;
      case '\\t': o << "\\\\t"; break;
      default:
        if (c < 0x20) {
          o << "\\\\u00";
          const char* hex = "0123456789abcdef";
          o << hex[(c >> 4) & 0xf] << hex[c & 0xf];
        } else {
          o << c;
        }
    }
  }
  o << '"';
  return o.str();
}

static std::string __deebug_to_json(int v) { return std::to_string(v); }
static std::string __deebug_to_json(long v) { return std::to_string(v); }
static std::string __deebug_to_json(long long v) { return std::to_string(v); }
static std::string __deebug_to_json(unsigned int v) { return std::to_string(v); }
static std::string __deebug_to_json(unsigned long long v) { return std::to_string(v); }
static std::string __deebug_to_json(bool v) { return v ? "true" : "false"; }
static std::string __deebug_to_json(char v) { return __deebug_quote(std::string(1, v)); }
static std::string __deebug_to_json(double v) { std::ostringstream o; o << v; return o.str(); }
static std::string __deebug_to_json(float v) { std::ostringstream o; o << v; return o.str(); }
static std::string __deebug_to_json(const std::string& v) { return __deebug_quote(v); }
template <typename T>
static std::string __deebug_to_json(const std::vector<T>& v) {
  std::ostringstream o;
  o << "[";
  for (size_t i = 0; i < v.size(); ++i) {
    if (i) o << ",";
    o << __deebug_to_json(v[i]);
  }
  o << "]";
  return o.str();
}

int main() {
  Solution sol;
  bool __first = true;
  std::cout << ${JSON.stringify(HARNESS_MARKER)} << "[";
  ${caseBlocks.join('\n')}
  std::cout << "]" << std::endl;
  return 0;
}
`;
}

function buildJavaHarness(userCode: string, sig: MethodSignature, testCases: ParsedTestCase[]): string | null {
  const caseBlocks: string[] = [];
  for (const tc of testCases) {
    if (tc.args.length !== sig.paramTypes.length) return null;
    const decls: string[] = [];
    const callArgs: string[] = [];
    for (let i = 0; i < sig.paramTypes.length; i++) {
      const lit = javaLiteral(tc.args[i], sig.paramTypes[i]);
      if (lit === null) return null;
      decls.push(`${sig.paramTypes[i]} __arg${i} = ${lit};`);
      callArgs.push(`__arg${i}`);
    }
    const callExpr = `sol.${sig.methodName}(${callArgs.join(', ')})`;
    const isVoid = sig.returnType === 'void';
    caseBlocks.push(`
        {
            ByteArrayOutputStream __cap = new ByteArrayOutputStream();
            PrintStream __old = System.out;
            System.setOut(new PrintStream(__cap));
            long __t0 = System.currentTimeMillis();
            String __actual = "";
            String __err = null;
            try {
                ${decls.join('\n                ')}
                ${isVoid ? `${callExpr}; __actual = "null";` : `Object __res = ${callExpr}; __actual = __toJson(__res);`}
            } catch (Throwable t) {
                __err = t.toString();
            }
            long __ms = System.currentTimeMillis() - __t0;
            System.setOut(__old);
            if (!__first) System.out.print(",");
            __first = false;
            System.out.print("{\\"index\\":${tc.index},\\"actual\\":" + __quote(__actual)
                + ",\\"stdout\\":" + __quote(__cap.toString())
                + ",\\"error\\":" + (__err == null ? "null" : __quote(__err))
                + ",\\"runtimeMs\\":" + __ms + "}");
        }`);
  }

  return `import java.util.*;
import java.io.*;

public class Main {
    private static String __quote(String s) {
        if (s == null) return "null";
        StringBuilder sb = new StringBuilder("\\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': sb.append("\\\\\\""); break;
                case '\\\\': sb.append("\\\\\\\\"); break;
                case '\\b': sb.append("\\\\b"); break;
                case '\\f': sb.append("\\\\f"); break;
                case '\\n': sb.append("\\\\n"); break;
                case '\\r': sb.append("\\\\r"); break;
                case '\\t': sb.append("\\\\t"); break;
                default:
                    if (c < 0x20) sb.append(String.format("\\\\u%04x", (int) c));
                    else sb.append(c);
            }
        }
        sb.append("\\"");
        return sb.toString();
    }

    private static String __toJson(Object v) {
        if (v == null) return "null";
        if (v instanceof String) return __quote((String) v);
        if (v instanceof Character) return __quote(String.valueOf(v));
        if (v instanceof Number || v instanceof Boolean) return String.valueOf(v);
        if (v instanceof int[]) return Arrays.toString((int[]) v).replace(" ", "");
        if (v instanceof long[]) return Arrays.toString((long[]) v).replace(" ", "");
        if (v instanceof double[]) return Arrays.toString((double[]) v).replace(" ", "");
        if (v instanceof boolean[]) return Arrays.toString((boolean[]) v).replace(" ", "");
        if (v instanceof char[]) {
            char[] a = (char[]) v;
            StringBuilder sb = new StringBuilder("[");
            for (int i = 0; i < a.length; i++) {
                if (i > 0) sb.append(",");
                sb.append(__quote(String.valueOf(a[i])));
            }
            return sb.append("]").toString();
        }
        if (v instanceof Object[]) {
            Object[] a = (Object[]) v;
            StringBuilder sb = new StringBuilder("[");
            for (int i = 0; i < a.length; i++) {
                if (i > 0) sb.append(",");
                sb.append(__toJson(a[i]));
            }
            return sb.append("]").toString();
        }
        if (v instanceof List<?>) {
            List<?> list = (List<?>) v;
            StringBuilder sb = new StringBuilder("[");
            for (int i = 0; i < list.size(); i++) {
                if (i > 0) sb.append(",");
                sb.append(__toJson(list.get(i)));
            }
            return sb.append("]").toString();
        }
        return __quote(String.valueOf(v));
    }

    public static void main(String[] args) {
        Solution sol = new Solution();
        boolean __first = true;
        System.out.print(${JSON.stringify(HARNESS_MARKER)} + "[");
        ${caseBlocks.join('\n')}
        System.out.println("]");
    }
}

${userCode}
`;
}

/**
 * Normalizes and compares actual vs expected output strings.
 */
export function outputsEqual(actual: string, expected: string): boolean {
  const aTrim = actual.trim();
  const eTrim = expected.trim();
  if (aTrim === eTrim) return true;

  const aParsed = parseLiteralValue(aTrim);
  const eParsed = parseLiteralValue(eTrim);
  if (aParsed.ok && eParsed.ok) {
    return JSON.stringify(canonicalize(aParsed.value)) === JSON.stringify(canonicalize(eParsed.value));
  }
  return false;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonicalize((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

/**
 * Builds either a LeetCode-style harness execution or falls back cleanly to raw stdin/stdout.
 */
export function prepareExecution(params: {
  code: string;
  language: string;
  stdin?: string;
  forceRaw?: boolean;
  examples?: ProblemExample[];
  codeSnippets?: Record<string, string>;
}): PreparedExecution {
  const lang = params.language.toLowerCase();

  if (params.forceRaw || !HARNESS_LANGS.has(lang)) {
    return {
      mode: 'raw',
      code: params.code,
      stdin: params.stdin ?? '',
      testCases: [],
      note: !HARNESS_LANGS.has(lang)
        ? `Raw stdin/stdout mode (auto-harness supports Python, JavaScript, TypeScript, C++, Java).`
        : undefined,
    };
  }

  if (hasStandaloneEntryPoint(params.code, lang)) {
    return {
      mode: 'raw',
      code: params.code,
      stdin: params.stdin ?? '',
      testCases: [],
    };
  }

  const examples = (params.examples || []).filter((e) => e.input && e.output);
  if (examples.length === 0) {
    return {
      mode: 'raw',
      code: params.code,
      stdin: params.stdin ?? '',
      testCases: [],
      note: 'No structured example test cases available for this problem — ran in raw stdin/stdout mode.',
    };
  }

  const snippetKeyMap: Record<string, string> = {
    python: 'python3',
    javascript: 'javascript',
    typescript: 'typescript',
    cpp: 'cpp',
    java: 'java',
  };
  const snippet = params.codeSnippets?.[snippetKeyMap[lang]] || params.code;
  const sig = extractMethodSignature(snippet, lang);
  if (!sig) {
    return {
      mode: 'raw',
      code: params.code,
      stdin: params.stdin ?? '',
      testCases: [],
      note: 'Could not auto-wrap this problem signature (e.g. ListNode/TreeNode/custom class) — ran in raw stdin/stdout mode.',
    };
  }

  const parsedCases: ParsedTestCase[] = [];
  for (let i = 0; i < examples.length; i++) {
    const parsedArgs = parseInputAssignments(examples[i].input);
    if (!parsedArgs || parsedArgs.length === 0) {
      return {
        mode: 'raw',
        code: params.code,
        stdin: params.stdin ?? '',
        testCases: [],
        note: 'Example inputs could not be parsed automatically — ran in raw stdin/stdout mode.',
      };
    }
    parsedCases.push({
      index: i + 1,
      rawInput: examples[i].input,
      rawExpected: examples[i].output,
      args: parsedArgs.map((a) => a.value),
    });
  }

  let wrapped: string | null = null;
  let fileName: string | undefined;

  if (lang === 'python') {
    wrapped = buildPythonHarness(params.code, sig, parsedCases);
    fileName = 'main.py';
  } else if (lang === 'javascript') {
    wrapped = buildJsHarness(params.code, sig, parsedCases);
    fileName = 'main.js';
  } else if (lang === 'typescript') {
    wrapped = buildTsHarness(params.code, sig, parsedCases);
    fileName = 'main.ts';
  } else if (lang === 'cpp') {
    wrapped = buildCppHarness(params.code, sig, parsedCases);
    fileName = 'main.cpp';
  } else if (lang === 'java') {
    wrapped = buildJavaHarness(params.code, sig, parsedCases);
    fileName = 'Main.java';
  }

  if (!wrapped) {
    return {
      mode: 'raw',
      code: params.code,
      stdin: params.stdin ?? '',
      testCases: [],
      note: 'Parameter types are not supported by the auto-harness — ran in raw stdin/stdout mode.',
    };
  }

  return {
    mode: 'harness',
    code: wrapped,
    fileName,
    stdin: '',
    testCases: parsedCases,
  };
}

/**
 * Parses harness marker JSON from Piston stdout and compares against expected outputs.
 */
export function parseHarnessOutput(
  stdout: string,
  testCases: ParsedTestCase[]
): { testResults: TestCaseResult[]; userStdout: string } | null {
  const markerIdx = stdout.lastIndexOf(HARNESS_MARKER);
  if (markerIdx === -1) return null;

  const userStdout = stdout.slice(0, markerIdx).trim();
  const payloadStr = stdout.slice(markerIdx + HARNESS_MARKER.length).trim().split('\n')[0];

  try {
    const rawResults = JSON.parse(payloadStr) as Array<{
      index: number;
      actual: string;
      stdout?: string;
      error?: string | null;
      runtimeMs?: number | null;
    }>;

    const results: TestCaseResult[] = testCases.map((tc) => {
      const found = rawResults.find((r) => r.index === tc.index);
      if (!found) {
        return {
          index: tc.index,
          input: tc.rawInput,
          expected: tc.rawExpected,
          actual: '',
          passed: false,
          error: 'No result produced for this test case',
        };
      }
      const hasError = Boolean(found.error);
      const passed = !hasError && outputsEqual(found.actual, tc.rawExpected);
      return {
        index: tc.index,
        input: tc.rawInput,
        expected: tc.rawExpected,
        actual: found.actual,
        passed,
        stdout: found.stdout?.trim() || undefined,
        error: found.error || undefined,
        runtimeMs: typeof found.runtimeMs === 'number' ? found.runtimeMs : null,
      };
    });

    return { testResults: results, userStdout };
  } catch {
    return null;
  }
}
