import { describe, it, expect } from 'vitest';
import { parseExamplesFromHtml } from '../repositories/problem.repository.js';

describe('parseExamplesFromHtml', () => {
  it('parses newer LeetCode <div class="example-block"> format and decodes entities', () => {
    const html = `
      <p><strong class="example">Example 1:</strong></p>
      <div class="example-block">
      <p><strong>Input:</strong> <span class="example-io">word = &quot;aaAbcBC&quot;</span></p>
      <p><strong>Output:</strong> <span class="example-io">3</span></p>
      <p><strong>Explanation:</strong></p>
      <p>The special characters in <code>word</code> are <code>&#39;a&#39;</code>, <code>&#39;b&#39;</code>, and <code>&#39;c&#39;</code>.</p>
      </div>
      <div class="example-block">
      <p><strong>Input:</strong> <span class="example-io">word = &quot;abc&quot;</span></p>
      <p><strong>Output:</strong> 0</p>
      </div>
    `;
    const examples = parseExamplesFromHtml(html);
    expect(examples).toHaveLength(2);
    expect(examples[0].input).toBe('word = "aaAbcBC"');
    expect(examples[0].output).toBe('3');
    expect(examples[0].explanation).toContain("'a'");
    expect(examples[1].input).toBe('word = "abc"');
    expect(examples[1].output).toBe('0');
  });

  it('parses legacy LeetCode <pre> format', () => {
    const html = `
      <pre>
      <strong>Input:</strong> nums = [2,7,11,15], target = 9
      <strong>Output:</strong> [0,1]
      <strong>Explanation:</strong> Because nums[0] + nums[1] == 9, we return [0, 1].
      </pre>
    `;
    const examples = parseExamplesFromHtml(html);
    expect(examples).toHaveLength(1);
    expect(examples[0].input).toBe('nums = [2,7,11,15], target = 9');
    expect(examples[0].output).toBe('[0,1]');
  });

  it('returns empty array for empty or non-example HTML', () => {
    expect(parseExamplesFromHtml('')).toEqual([]);
    expect(parseExamplesFromHtml('<p>Table: books</p><pre>+---+</pre>')).toEqual([]);
  });
});
