import { describe, it, expect } from 'vitest';
import {
  extractMethodSignature,
  parseInputAssignments,
  outputsEqual,
  prepareExecution,
  parseHarnessOutput,
  HARNESS_MARKER,
} from '../services/harness.service.js';

describe('harness.service', () => {
  it('parses LeetCode input assignments including arrays and strings with commas', () => {
    expect(parseInputAssignments('nums = [2,7,11,15], target = 9')).toEqual([
      { name: 'nums', value: [2, 7, 11, 15] },
      { name: 'target', value: 9 },
    ]);
    expect(parseInputAssignments('s = "a, b", k = 2')).toEqual([
      { name: 's', value: 'a, b' },
      { name: 'k', value: 2 },
    ]);
  });

  it('extracts method signatures across Python, JS, TS, C++, and Java', () => {
    expect(
      extractMethodSignature('class Solution:\n    def numberOfSpecialChars(self, word: str) -> int:', 'python')?.methodName
    ).toBe('numberOfSpecialChars');
    expect(
      extractMethodSignature('var twoSum = function(nums, target) {};', 'javascript')?.paramNames
    ).toEqual(['nums', 'target']);
    expect(
      extractMethodSignature('function twoSum(nums: number[], target: number): number[] {}', 'typescript')?.methodName
    ).toBe('twoSum');
    expect(
      extractMethodSignature('class Solution {\npublic:\n    vector<int> twoSum(vector<int>& nums, int target) {}\n};', 'cpp')
    ).toMatchObject({ methodName: 'twoSum', paramTypes: ['vector<int>', 'int'], returnType: 'vector<int>' });
    expect(
      extractMethodSignature('class Solution {\n    public int[] twoSum(int[] nums, int target) {}\n}', 'java')
    ).toMatchObject({ methodName: 'twoSum', paramTypes: ['int[]', 'int'], returnType: 'int[]' });
  });

  it('returns null signature for special ListNode/TreeNode types', () => {
    expect(
      extractMethodSignature('class Solution {\npublic:\n    ListNode* reverseList(ListNode* head) {}\n};', 'cpp')
    ).toBeNull();
  });

  it('falls back to raw mode for standalone main() or forceRaw', () => {
    const cppMain = '#include <iostream>\nint main() { std::cout << 1; }';
    expect(
      prepareExecution({
        code: cppMain,
        language: 'cpp',
        examples: [{ input: 'x = 1', output: '1' }],
      }).mode
    ).toBe('raw');

    expect(
      prepareExecution({
        code: 'class Solution:\n    def f(self, x: int) -> int:\n        return x',
        language: 'python',
        forceRaw: true,
        examples: [{ input: 'x = 1', output: '1' }],
      }).mode
    ).toBe('raw');
  });

  it('compares normalized JSON outputs accurately', () => {
    expect(outputsEqual('[0,1]', '[0, 1]')).toBe(true);
    expect(outputsEqual('3', '3\n')).toBe(true);
    expect(outputsEqual('true', 'true')).toBe(true);
    expect(outputsEqual('[1,2]', '[2,1]')).toBe(false);
  });

  it('parses structured harness output while separating user stdout', () => {
    const stdout = `debug line\n${HARNESS_MARKER}[{"index":1,"actual":"[0, 1]","stdout":"hi","error":null,"runtimeMs":1}]`;
    const parsed = parseHarnessOutput(stdout, [
      { index: 1, rawInput: 'nums=[2,7],target=9', rawExpected: '[0,1]', args: [[2, 7], 9] },
    ]);
    expect(parsed).not.toBeNull();
    expect(parsed!.userStdout).toBe('debug line');
    expect(parsed!.testResults[0].passed).toBe(true);
    expect(parsed!.testResults[0].stdout).toBe('hi');
  });
});
