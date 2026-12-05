import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { recoverBuild, withBuildLock } from '../tools/build-publish.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const LOCK = '.ybih-build-lock';

function temporary(t) {
  const root = mkdtempSync(join(tmpdir(), 'ybih-测试-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function sample(root) {
  cpSync(join(ROOT, 'src'), join(root, 'src'), { recursive: true });
  mkdirSync(join(root, 'tools'));
  for (const file of ['build.mjs', 'build-publish.mjs']) {
    cpSync(join(ROOT, 'tools', file), join(root, 'tools', file));
  }
  return (...args) => spawnSync(process.execPath, [join(root, 'tools/build.mjs'), ...args], { encoding: 'utf8' });
}

function existingBatch(root) {
  const dist = join(root, 'dist');
  mkdirSync(dist);
  writeFileSync(join(dist, '旧包.zip'), '旧产物');
  return () => assert.deepEqual(readdirSync(dist), ['旧包.zip']);
}

function stoppedPid() {
  const child = spawnSync(process.execPath, ['-e', ''], { encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  return child.pid;
}

function directoryId(path) {
  const { dev, ino } = lstatSync(path, { bigint: true });
  return `${dev}:${ino}`;
}

function interruption(t, phase, withOld = true) {
  const root = temporary(t);
  if (withOld) existingBatch(root);
  const lock = join(root, LOCK);
  const dist = join(root, 'dist');
  const stage = 'stage-fixture';
  const next = join(lock, stage, 'dist');
  const previous = join(lock, 'previous-dist');
  mkdirSync(next, { recursive: true });
  writeFileSync(join(next, '新包.zip'), '新产物');
  writeFileSync(join(lock, 'owner.json'), JSON.stringify({ version: 1, host: hostname(), pid: stoppedPid() }));
  if (phase !== '暂存') {
    writeFileSync(join(lock, 'publish.json'), JSON.stringify({
      version: 1, oldId: withOld ? directoryId(dist) : null, nextId: directoryId(next), stage,
    }));
  }
  if (withOld && ['移走旧批次', '新批次切入', '身份冲突'].includes(phase)) renameSync(dist, previous);
  if (phase === '新批次切入') renameSync(next, dist);
  if (phase === '身份冲突') mkdirSync(dist);
  return { root, lock, dist, next, previous };
}

for (const [phase, remaining] of [
  ['暂存', '旧包.zip'], ['准备切换', '旧包.zip'], ['移走旧批次', '旧包.zip'], ['新批次切入', '新包.zip'],
]) {
  test(`显式恢复：${phase}`, (t) => {
    const { root, lock, dist } = interruption(t, phase);
    assert.match(recoverBuild(root), /已/);
    assert.deepEqual(readdirSync(lock), []);
    assert.deepEqual(readdirSync(dist), [remaining]);
    assert.match(recoverBuild(root), /没有待恢复/);
  });
}

test('正式目录身份冲突时保留两个批次及证据', (t) => {
  const { root, lock, dist, next, previous } = interruption(t, '身份冲突');
  assert.throws(() => recoverBuild(root), /目录身份与发布记录不符/);
  assert.deepEqual(readdirSync(dist), []);
  assert.deepEqual(readdirSync(previous), ['旧包.zip']);
  assert.deepEqual(readdirSync(next), ['新包.zip']);
  assert.ok(existsSync(join(lock, 'publish.json')));
});

test('初次发布完成后中断，不要求存在旧批次', (t) => {
  const { root, lock, dist } = interruption(t, '新批次切入', false);
  assert.match(recoverBuild(root), /新批次已完整切换/);
  assert.deepEqual(readdirSync(dist), ['新包.zip']);
  assert.deepEqual(readdirSync(lock), []);
});

test('已验证批次清理到一半时可续做，保留正式目录', (t) => {
  const { root, lock, dist, previous, next } = interruption(t, '新批次切入');
  const stage = join(next, '..');
  writeFileSync(join(lock, 'cleanup.json'), JSON.stringify({
    version: 1, keptId: directoryId(dist), message: '继续清理已完成的新批次',
    directories: { 'previous-dist': directoryId(previous), 'stage-fixture': directoryId(stage) },
  }));
  rmSync(previous, { recursive: true });
  rmSync(join(lock, 'owner.json'));
  const deadClaim = join(lock, `claim-${stoppedPid()}-${Buffer.from(hostname()).toString('hex')}-beef`);
  mkdirSync(deadClaim);
  assert.match(recoverBuild(root), /继续清理/);
  assert.equal(existsSync(deadClaim), false);
  assert.deepEqual(readdirSync(lock), []);
  assert.deepEqual(readdirSync(dist), ['新包.zip']);
});

test('清理记录存在时拒绝处理身份变化的暂存目录', (t) => {
  const { root, lock, dist, previous } = interruption(t, '新批次切入');
  writeFileSync(join(lock, 'cleanup.json'), JSON.stringify({
    version: 1, keptId: directoryId(dist), message: '已经确认正式批次',
    directories: { 'previous-dist': '1:2', 'stage-fixture': directoryId(join(lock, 'stage-fixture')) },
  }));
  assert.throws(() => recoverBuild(root), /暂存目录身份已经改变/);
  assert.deepEqual(readdirSync(previous), ['旧包.zip']);
  assert.deepEqual(readdirSync(dist), ['新包.zip']);
});

test('拒绝回收活跃构建锁', (t) => {
  const root = temporary(t);
  withBuildLock(root, (lock) => {
    assert.throws(() => recoverBuild(root), /仍在运行/);
    assert.ok(existsSync(join(lock, 'owner.json')));
    assert.throws(() => withBuildLock(root, () => {}), /--recover/);
  });
  assert.deepEqual(readdirSync(join(root, LOCK)), []);
});

test('未知所有者的历史锁不移动或删除旧批次', (t) => {
  const root = temporary(t);
  const oldBatchUnchanged = existingBatch(root);
  const lock = join(root, LOCK);
  mkdirSync(join(lock, 'previous-dist'), { recursive: true });
  writeFileSync(join(lock, 'previous-dist', '历史包.zip'), '历史产物');
  assert.throws(() => recoverBuild(root), /无法确认构建锁所有者/);
  assert.deepEqual(readdirSync(join(lock, 'previous-dist')), ['历史包.zip']);
  oldBatchUnchanged();
});

test('白名单输入报源文件和条目索引，原批次不变', (t) => {
  const root = temporary(t);
  const run = sample(root);
  const oldBatchUnchanged = existingBatch(root);
  writeFileSync(join(root, 'src/data/ybih/tags/block/placeable_surfaces.json'), '{"values":[null]}');
  const result = run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /src\/data\/ybih\/tags\/block\/placeable_surfaces\.json 的 values\[0\]/);
  oldBatchUnchanged();
});

test('拒绝资源目录内的文件系统链接，原批次不变', (t) => {
  const root = temporary(t);
  const run = sample(root);
  const oldBatchUnchanged = existingBatch(root);
  const fixtureDir = join(root, '普通夹具');
  mkdirSync(fixtureDir);
  try {
    symlinkSync(fixtureDir, join(root, 'src/data/普通链接'), process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (error.code === 'EPERM' || error.code === 'EACCES') return t.skip('当前账户无法创建文件系统链接');
    throw error;
  }
  const result = run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /拒绝资源链接/);
  oldBatchUnchanged();
});

test('构建拒绝遗漏放置奖励，并保留现有批次', (t) => {
  const root = temporary(t);
  const run = sample(root);
  const oldBatchUnchanged = existingBatch(root);
  const file = join(root, 'src/data/ybih/advancement/button_placed.json');
  const original = readFileSync(file, 'utf8');
  const changed = original.replace(/,\s*"rewards":\s*\{[^}]*\}/u, '');
  assert.notEqual(changed, original);
  writeFileSync(file, changed);
  const result = run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /rewards\.function 必须为 ybih:button\/on_place/);
  oldBatchUnchanged();
});

test('顺序读取五包的 ZIP 本地头和每个条目', (t) => {
  const root = temporary(t);
  const run = sample(root);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(join(root, LOCK)), [], result.stderr);
  const specsResult = run('--list-artifacts');
  assert.equal(specsResult.status, 0, specsResult.stderr);
  const specs = JSON.parse(specsResult.stdout);
  assert.equal(specs.length, 5);
  assert.deepEqual(readdirSync(join(root, 'dist')).sort(), specs.map(({ name }) => name).sort());
  for (const { name } of specs) {
    const zip = readFileSync(join(root, 'dist', name));
    let offset = 0;
    let directories = 0;
    let metadata = false;
    while (zip.readUInt32LE(offset) === 0x04034b50) {
      const method = zip.readUInt16LE(offset + 8);
      const size = zip.readUInt32LE(offset + 18);
      const rawSize = zip.readUInt32LE(offset + 22);
      const nameSize = zip.readUInt16LE(offset + 26);
      const extraSize = zip.readUInt16LE(offset + 28);
      const file = zip.toString('utf8', offset + 30, offset + 30 + nameSize);
      const data = offset + 30 + nameSize + extraSize;
      if (file.endsWith('/')) {
        assert.deepEqual([method, size, rawSize], [0, 0, 0], file);
        directories++;
      } else {
        assert.equal(method, 8, file);
        assert.equal(inflateRawSync(zip.subarray(data, data + size)).length, rawSize, file);
      }
      if (file === 'pack.mcmeta') metadata = true;
      offset = data + size;
    }
    assert.equal(zip.readUInt32LE(offset), 0x02014b50);
    assert.ok(directories > 0 && metadata);
  }
});
