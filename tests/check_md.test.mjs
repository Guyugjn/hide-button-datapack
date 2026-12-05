import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const checker = fileURLToPath(new URL('../tools/check_md.js', import.meta.url));
const root = fileURLToPath(new URL('../', import.meta.url));

function runChecker(args) {
  const result = spawnSync(process.execPath, [checker, ...args], { cwd: root, encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return result;
}

function checkSample(lines) {
  const dir = mkdtempSync(join(tmpdir(), 'ybih-md-'));
  try {
    const file = join(dir, '示例.md');
    writeFileSync(file, lines.join('\n') + '\n', 'utf8');
    return runChecker([file]);
  } finally {
    rmSync(dir, { recursive: true });
  }
}

test('四个反引号围栏可包含三个反引号示例，且可用更长的标记关闭', () => {
  const result = checkSample(['````markdown', '```text', '** 未配对的代码内容', '```', '`````  ', '**合法正文**']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /格式检查通过/);
});

test('波浪线围栏不被反引号或带说明的同种标记提前关闭', () => {
  const result = checkSample(['~~~~markdown', '`````', '~~~~中文说明', '** 未配对的代码内容', '~~~~\t', '**合法正文**']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

for (const attemptedClose of [null, '```', '~~~~', '````  尾部说明']) {
  test(`未闭合围栏退出非零（关闭行：${attemptedClose ?? '无'}）`, () => {
    const sample = ['````markdown', '** 未配对的代码内容'];
    if (attemptedClose) sample.push(attemptedClose);
    const result = checkSample(sample);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /代码围栏未闭合/);
    assert.doesNotMatch(result.stdout, /加粗标记不成对/);
  });
}

test('有效关闭后继续检查正文', () => {
  const result = checkSample(['~~~text', '** 围栏内不检查', '~~~', '** 正文问题']);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /第 4 行/);
});

test('省略文件参数时默认说明文档仍通过', () => {
  const result = runChecker([]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /格式检查通过/);
});
