import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { basename, dirname, join } from 'node:path';

const LOCK = '.ybih-build-lock';
const OWNER = 'owner.json';
const INTENT = 'publish.json';
const CLEANUP = 'cleanup.json';
const PREVIOUS = 'previous-dist';
const RECOVERY_COMMAND = 'node tools/build.mjs --recover';
const STAGE_NAME = /^stage-[a-zA-Z0-9]+$/;
const CLAIM_NAME = /^claim-(\d+)-([a-f0-9]+)-[a-f0-9-]+$/;
const DIR_ID = /^\d+:\d+$/;
const HOST = Buffer.from(hostname()).toString('hex');

function entry(path) {
  return lstatSync(path, { throwIfNoEntry: false, bigint: true });
}

function directoryId(path) {
  const info = entry(path);
  if (!info) return null;
  if (!info.isDirectory() || info.ino === 0n) throw new Error(`无法确认普通目录身份：${path}`);
  return `${info.dev}:${info.ino}`;
}

function validId(value) {
  return typeof value === 'string' && DIR_ID.test(value);
}

function readRecord(path) {
  const info = entry(path);
  if (!info) return null;
  if (!info.isFile()) throw new Error(`恢复记录不是普通文件：${path}`);
  return JSON.parse(readFileSync(path, 'utf8'));
}

function remove(path, recursive = false) {
  rmSync(path, { recursive, force: true, maxRetries: 7, retryDelay: 40 });
}

function writeRecord(lock, name, value) {
  const temporary = join(lock, `${name}.tmp`);
  remove(temporary);
  writeFileSync(temporary, JSON.stringify(value), { flag: 'wx' });
  renameSync(temporary, join(lock, name));
}

function processIsAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0 || pid > 0x7fffffff) throw new Error(`无效的构建进程号：${pid}`);
  try {
    process.kill(pid, 0);
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    throw error;
  }
  return true;
}

function withClaim(root, run) {
  const lock = join(root, LOCK);
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  directoryId(lock);
  if (entry(`${lock}-recover`)) throw new Error(`旧版恢复锁仍存在，请先人工检查：${lock}-recover`);
  // 先登记再扫描；若两个竞争者重叠，后登记者必能看到仍在操作的先登记者。
  const claim = `claim-${process.pid}-${HOST}-${randomUUID()}`;
  mkdirSync(join(lock, claim));
  const staleClaims = [];
  try {
    for (const name of readdirSync(lock)) {
      if (name === claim) continue;
      const owner = CLAIM_NAME.exec(name);
      if (!owner) continue;
      if (owner[2] !== HOST || processIsAlive(Number(owner[1]))) {
        throw new Error(`其他构建或恢复进程仍在运行，无法安全操作；若已中断，请使用 ${RECOVERY_COMMAND}`);
      }
      staleClaims.push(name);
    }
    for (const name of staleClaims) rmdirSync(join(lock, name));
    return run(lock, join(root, 'dist'));
  } finally {
    rmdirSync(join(lock, claim));
  }
}

function pendingEntries(lock) {
  return readdirSync(lock).filter((name) => !CLAIM_NAME.test(name));
}

function requireStoppedOwner(lock) {
  const owner = readRecord(join(lock, OWNER));
  if (owner?.version !== 1 || owner.host !== hostname() || !Number.isSafeInteger(owner.pid) || owner.pid <= 0) {
    throw new Error(`无法确认构建锁所有者，未改动旧批次。请人工检查：${lock}`);
  }
  if (processIsAlive(owner.pid)) throw new Error(`进程 ${owner.pid} 仍在运行，无法安全恢复构建`);
}

function completeCleanup(lock, dist, keptId, message, existingDirectories = null) {
  if (directoryId(dist) !== keptId) throw new Error(`正式目录身份已经改变，停止清理：${dist}`);
  const pending = pendingEntries(lock);
  const records = [OWNER, INTENT, CLEANUP].flatMap((name) => [name, `${name}.tmp`]);
  const directories = {};
  for (const name of pending) {
    const path = join(lock, name);
    if (name === PREVIOUS || STAGE_NAME.test(name)) {
      directories[name] = directoryId(path);
      if (existingDirectories !== null && directories[name] !== existingDirectories[name]) {
        throw new Error(`暂存目录身份已经改变，停止清理：${path}`);
      }
    } else if (!records.includes(name) || !entry(path)?.isFile()) {
      throw new Error(`构建锁内有未知项目，停止清理：${path}`);
    }
  }
  if (existingDirectories === null) writeRecord(lock, CLEANUP, { version: 1, keptId, message, directories });
  for (const name of pending) {
    if (name === CLEANUP || name === `${CLEANUP}.tmp`) continue;
    remove(join(lock, name), Object.hasOwn(directories, name));
  }
  remove(join(lock, `${CLEANUP}.tmp`));
  // 最后一项才删除清理记录；此后即使中断，也只留下可重新领取的空锁。
  remove(join(lock, CLEANUP));
  return message;
}

function settleBuild(lock, dist, checkOwner) {
  const cleanup = readRecord(join(lock, CLEANUP));
  if (cleanup !== null) {
    if (cleanup.version !== 1 || (cleanup.keptId !== null && !validId(cleanup.keptId)) || typeof cleanup.message !== 'string' ||
        !cleanup.directories || typeof cleanup.directories !== 'object' || Array.isArray(cleanup.directories) ||
        Object.values(cleanup.directories).some((id) => !validId(id))) {
      throw new Error(`构建清理记录无效，未改动任何产物：${lock}`);
    }
    return completeCleanup(lock, dist, cleanup.keptId, cleanup.message, cleanup.directories);
  }
  if (!pendingEntries(lock).length) return '没有待恢复的构建。';
  const currentId = directoryId(dist);
  const previous = join(lock, PREVIOUS);
  const previousId = directoryId(previous);
  const intent = readRecord(join(lock, INTENT));
  if (checkOwner && (entry(join(lock, OWNER)) || previousId !== null || intent !== null)) requireStoppedOwner(lock);
  let keptId = currentId;
  let message;
  if (intent === null && previousId === null) {
    message = '已清理中断的暂存构建；未改动正式产物。';
  } else if (intent?.version === 1 && typeof intent.stage === 'string' && STAGE_NAME.test(intent.stage) &&
      validId(intent.nextId) && (intent.oldId === null || validId(intent.oldId))) {
    const stage = join(lock, intent.stage);
    const nextId = directoryId(stage) ? directoryId(join(stage, 'dist')) : null;
    if (currentId === null && previousId !== null && previousId === intent.oldId && nextId === intent.nextId) {
      renameSync(previous, dist);
      keptId = previousId;
      message = '已恢复上一批正式产物。';
    } else if (currentId === intent.oldId && previousId === null && nextId === intent.nextId) {
      message = '批次切换未完成；已保留原正式产物。';
    } else if (currentId === intent.nextId && previousId === intent.oldId && nextId === null) {
      message = '新批次已完整切换；已保留当前正式产物。';
    }
  }
  if (!message) throw new Error(`目录身份与发布记录不符，未改动任何产物。请人工检查：${lock}`);
  return completeCleanup(lock, dist, keptId, message);
}

export function withBuildLock(root, run) {
  return withClaim(root, (lock, dist) => {
    if (pendingEntries(lock).length) throw new Error(`构建锁内有待恢复内容：${lock}。请运行 ${RECOVERY_COMMAND}`);
    try {
      writeRecord(lock, OWNER, { version: 1, host: hostname(), pid: process.pid });
      run(lock);
    } finally {
      try {
        settleBuild(lock, dist, false);
      } catch (error) {
        console.warn(`无法清理构建锁 ${lock}：${error.message}。请运行 ${RECOVERY_COMMAND}`);
      }
    }
  });
}

export function publishBatch(lock, dist, next) {
  const previous = join(lock, PREVIOUS);
  const oldId = directoryId(dist);
  const nextId = directoryId(next);
  if (!nextId || entry(previous)) throw new Error('发布暂存目录不完整，停止切换');
  const stage = basename(dirname(next));
  writeRecord(lock, INTENT, { version: 1, oldId, nextId, stage });
  if (oldId) renameSync(dist, previous);
  try {
    renameSync(next, dist);
  } catch (error) {
    if (oldId) {
      try {
        if (entry(dist) || directoryId(previous) !== oldId) throw new Error('正式路径状态与发布意图不符');
        renameSync(previous, dist);
      } catch (restoreError) {
        throw new Error(`切换失败：${error.message}；旧批次恢复失败：${restoreError.message}。不要删除 ${lock}；请运行 ${RECOVERY_COMMAND}`);
      }
    }
    throw error;
  }
}

export function recoverBuild(root) {
  if (!entry(join(root, LOCK))) return '没有待恢复的构建。';
  return withClaim(root, (lock, dist) => settleBuild(lock, dist, true));
}
