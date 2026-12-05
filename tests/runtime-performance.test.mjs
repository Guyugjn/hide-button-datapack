import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { MAX_PLAYERS } from '../src/game_rules.mjs';
import { PACKS, MATERIAL_TO_BLOCK, MATERIAL_TO_TAG } from '../src/manifest.mjs';
import { genBonusReset, genBonusEnqueue, genBonusSettle } from '../src/runtime_performance.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const source = (name) => readFileSync(join(ROOT, `src/data/ybih/function/${name}.mcfunction`), 'utf8')
  .replaceAll('{{MAX_PLAYERS}}', String(MAX_PLAYERS));
const commands = (text) => text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
const entity = (type, tags, scores = {}) => ({ type, tags: new Set(tags), scores: new Map(Object.entries(scores)), online: true });
const inRange = (value, spec) => {
  if (value === undefined) return false;
  if (!spec.includes('..')) return value === Number(spec);
  const [min, max] = spec.split('..');
  return value >= (min ? Number(min) : -Infinity) && value <= (max ? Number(max) : Infinity);
};

// 只解释这些测试直接覆盖的命令；遇到其他语法时失败，避免静默忽略新逻辑。
function runCommands(functions, entities = [], blockTags = {}) {
  const config = new Map();
  const calls = new Map();
  const traces = [];
  let visited = 0;
  const select = (raw, self) => {
    if (!raw.startsWith('@')) return [config];
    const [kind, filters] = /^@([sae])(?:\[(.*)\])?$/.exec(raw).slice(1);
    let selected = (kind === 's' ? [self] : entities).filter((item) => item?.online && (kind !== 'a' || item.type === 'player'));
    for (const token of filters?.split(/,(?![^{}]*\})/) ?? []) {
      const [key, value] = token.split(/=(.*)/s);
      if (key === 'type') selected = selected.filter((item) => item.type === value);
      else if (key === 'tag') selected = selected.filter((item) => value.startsWith('!') ? !item.tags.has(value.slice(1)) : item.tags.has(value));
      else if (key === 'limit') selected = selected.slice(0, Number(value));
      else if (key === 'scores') {
        for (const score of value.slice(1, -1).split(',')) {
          const [objective, spec] = score.split('=');
          selected = selected.filter((item) => inRange(item.scores.get(objective), spec));
        }
      } else assert.fail(`未支持的选择器条件：${token}`);
    }
    return selected.map((item) => item.scores);
  };
  const key = (who, objective) => who.startsWith('@') ? objective : `${who} ${objective}`;
  const score = (who, objective, self) => select(who, self)[0]?.get(key(who, objective));
  const set = (who, objective, value, self) => {
    for (const scores of select(who, self)) scores.set(key(who, objective), value | 0);
  };
  const exec = (name, self) => {
    calls.set(name, (calls.get(name) ?? 0) + 1);
    assert.ok(Object.hasOwn(functions, name), `未提供受测试函数：${name}`);
    if (typeof functions[name] === 'function') return functions[name](self);
    for (const command of commands(functions[name])) {
      visited++;
      line(command, self);
    }
  };
  const line = (command, self) => {
    if (command.startsWith('execute ')) {
      const [prefix, action] = command.slice(8).split(/ run (.*)/s);
      assert.ok(action, command);
      const terms = prefix.split(' ');
      let targets = [self];
      while (terms.length) {
        const branch = terms.shift();
        if (branch === 'as') {
          const selector = terms.shift();
          targets = targets.flatMap((target) => select(selector, target)
            .map((scores) => entities.find((item) => item.scores === scores)));
          continue;
        }
        assert.ok(branch === 'if' || branch === 'unless', branch);
        const cond = terms.shift();
        let predicate;
        if (cond === 'score') {
          const [who, obj, op, right] = terms.splice(0, 4);
          const rhs = op === 'matches' ? undefined : terms.shift();
          predicate = (target) => {
            const value = score(who, obj, target);
            if (op === 'matches') return inRange(value, right);
            const other = score(right, rhs, target);
            if (value === undefined || other === undefined) return false;
            if (op === '=') return value === other;
            assert.equal(op, '<');
            return value < other;
          };
        } else if (cond === 'entity') {
          const selector = terms.shift();
          predicate = (target) => select(selector, target).length > 0;
        } else if (cond === 'block') {
          const [x, y, z, block] = terms.splice(0, 4);
          assert.deepEqual([x, y, z], ['~', '~', '~']);
          const id = /^(.+)\[powered=true\]$/.exec(block)?.[1];
          assert.ok(id, block);
          predicate = (target) => target.powered && (id.startsWith('#') ? blockTags[id].includes(target.block) : id === target.block);
        } else assert.fail(`未支持的执行条件：${cond}`);
        targets = targets.filter((target) => predicate(target) === (branch === 'if'));
      }
      for (const target of targets) line(action, target);
      return;
    }
    if (command.startsWith('function ybih:')) return exec(command.slice(14), self);
    if (/^tellraw @s /.test(command)) { traces.push(self); return; }
    if (command.startsWith('tag @s ')) {
      const [, , op, tag] = command.split(' ');
      if (op === 'add') self.tags.add(tag);
      else if (op === 'remove') self.tags.delete(tag);
      else assert.fail(command);
      return;
    }
    const [action, who, objective, value, rhs, rhsObj] = /^scoreboard players (.+)$/.exec(command)?.[1].split(' ') ?? [];
    if (action === 'set') set(who, objective, Number(value), self);
    else if (action === 'add') set(who, objective, (score(who, objective, self) ?? 0) + Number(value), self);
    else if (action === 'remove') set(who, objective, (score(who, objective, self) ?? 0) - Number(value), self);
    else if (action === 'reset' && who === '*') for (const item of entities) item.scores.delete(objective);
    else if (action === 'operation') {
      const other = score(rhs, rhsObj, self);
      if (other === undefined) return;
      const prior = score(who, objective, self) ?? 0;
      const operations = { '=': () => other, '+=': () => prior + other, '-=': () => prior - other, '*=': () => prior * other, '%=': () => prior % other };
      assert.ok(operations[value], command);
      set(who, objective, operations[value](), self);
    } else assert.fail(`未支持的命令：${command}`);
  };
  return { exec, calls, traces, get visited() { return visited; },
    read: (who) => score(who, 'ybih.config'), write: (who, value) => set(who, 'ybih.config', value) };
}

test('离线保底只在修订更新后核账：跨多刻挂账、累加、重连、旧局和回绕', (t) => {
  const participants = Array.from({ length: MAX_PLAYERS }, (_, i) => entity('player', ['ybih_player'], { 'ybih.id': i + 1, 'ybih.era': 16, 'ybih.score': 0 }));
  const [debtor, ...others] = participants;
  const stale = entity('player', ['ybih_player'], { 'ybih.id': 1, 'ybih.era': 15, 'ybih.score': 0 });
  const joined = commands(source('player/on_join')).find((line) => line.endsWith('function ybih:player/bonus_settle'));
  const state = runCommands({ 'game/bonus_reset': genBonusReset(), 'game/bonus_enqueue': genBonusEnqueue(),
    'player/bonus_settle': genBonusSettle(), joined }, [...participants, stale]);
  state.exec('game/bonus_reset');
  for (const [key, value] of Object.entries({ '#state': 3, '#era': 16, '#bp_era': 16, '#bonus_owner': 1, '#bonus_credit': 4 })) state.write(key, value);
  debtor.online = false;
  state.exec('game/bonus_enqueue');
  for (const player of others) state.exec('joined', player);
  const initialCalls = state.calls.get('player/bonus_settle');
  assert.equal(initialCalls, MAX_PLAYERS - 1);
  const oldInner = (MAX_PLAYERS - 1) * (2 * MAX_PLAYERS + 4);
  const before = state.visited;
  for (let tick = 0; tick < 60; tick++) for (const player of others) state.exec('joined', player);
  assert.equal(state.calls.get('player/bonus_settle'), initialCalls);
  assert.equal(state.visited - before, 60 * (MAX_PLAYERS - 1));
  t.diagnostic(`稳定挂账每刻余额函数 ${oldInner}→0 条，外层 ${MAX_PLAYERS - 1} 条仍保留`);

  state.write('#bonus_credit', 6);
  state.exec('game/bonus_enqueue');
  assert.equal(state.read('#bp01'), 10);
  state.exec('joined', stale);
  assert.equal(stale.scores.get('ybih.score'), 0);
  assert.equal(state.read('#bp_sum'), 10);

  // 留一户仍有余额，验证清账不会推进修订、不会让无账玩家重复查账。
  others[0].online = false;
  state.write('#bonus_owner', 2);
  state.write('#bonus_credit', 7);
  state.exec('game/bonus_enqueue');
  const revision = state.read('#bp_rev');
  debtor.online = true;
  state.write('#bp_era', 15);
  state.exec('joined', debtor);
  assert.equal(debtor.scores.get('ybih.score'), 0);
  assert.equal(state.read('#bp_sum'), 17);
  state.write('#bp_era', 16);
  state.exec('joined', debtor);
  assert.equal(debtor.scores.get('ybih.score'), 10);
  assert.equal(state.read('#bp01'), 0);
  assert.equal(state.read('#bp_sum'), 7);
  assert.equal(state.read('#bp_rev'), revision);
  state.exec('joined', debtor);
  assert.deepEqual(state.traces, [debtor]);

  state.exec('game/bonus_reset');
  assert.equal(state.read('#bp_rev'), revision);
  assert.equal(state.read('#bp02'), 0);
  others[0].online = true;
  state.exec('joined', others[0]);
  assert.equal(others[0].scores.get('ybih.score'), 0);
  state.write('#era', 17);
  state.write('#bp_era', 17);
  debtor.scores.set('ybih.era', 17);
  debtor.scores.set('ybih.score', 0);
  state.write('#bonus_owner', 1);
  state.write('#bonus_credit', 8);
  state.write('#bp_rev', 2147483646);
  debtor.scores.set('ybih.bp_seen', 0);
  debtor.online = false;
  state.exec('game/bonus_enqueue');
  assert.equal(state.read('#bp_rev'), 0);
  debtor.online = true;
  state.exec('joined', debtor);
  assert.equal(debtor.scores.get('ybih.score'), 8);
  assert.equal(state.read('#bp_sum'), 0);
});

test('搜寻缓存复用位掩码，按下和重连同刻影响收官，按钮删除下一刻复核', (t) => {
  const player = (id) => entity('player', ['ybih_player'], { 'ybih.era': 16, 'ybih.id': id, 'ybih.bit': 2 ** (id - 1) });
  const button = (id) => entity('armor_stand', ['ybih_button'], { 'ybih.era': 16, 'ybih.owner_id': id, 'ybih.hit': 0, 'ybih.value': MAX_PLAYERS - 1 });
  const players = Array.from({ length: MAX_PLAYERS }, (_, i) => player(i + 1));
  const buttons = Array.from({ length: MAX_PLAYERS }, (_, i) => button(i + 1));
  const names = ['game/dynamic_prepare', 'game/dynamic_monitor', 'game/dynamic_scan', 'game/dynamic_mask_player',
    'game/dynamic_player', 'game/dynamic_button', 'button/award_dec'];
  const giveUp = commands(source('button/give_up'));
  const remove = giveUp.indexOf('kill @s');
  const dirty = giveUp.findIndex((line) => /run scoreboard players set #dyn_dirty ybih\.config 1$|^scoreboard players set #dyn_dirty ybih\.config 1$/.test(line));
  assert.ok(dirty !== -1 && dirty < remove);
  assert.ok(source('tick').indexOf('run function ybih:game/dynamic_monitor') < source('tick').indexOf('run function ybih:button/protect_tick'));
  const model = (entities) => {
    const state = runCommands({ ...Object.fromEntries(names.map((name) => [name, source(name)])),
      'button/hit_bit': (who) => state.write('#hit_bit', 2 ** (who.scores.get('ybih.id') - 1)), 'game/end_round': () => {},
      dirty: giveUp[dirty] }, entities);
    state.write('#era', 16);
    state.write('#round', 3);
    state.write('#state', 3);
    state.write('#c2', 2);
    return state;
  };
  const full = model([...players, ...buttons]);
  full.exec('game/dynamic_prepare');
  assert.equal(full.read('#dyn_remaining'), MAX_PLAYERS * (MAX_PLAYERS - 1));
  assert.equal(full.calls.get('button/hit_bit') ?? 0, 0);
  for (let tick = 1; tick < 100; tick++) full.exec('game/dynamic_monitor');
  assert.equal(full.calls.get('game/dynamic_scan'), 1);
  full.exec('game/dynamic_monitor');
  assert.equal(full.calls.get('game/dynamic_scan'), 2);
  players.at(-1).scores.delete('ybih.bit');
  full.write('#dyn_dirty', 1);
  full.exec('game/dynamic_monitor');
  assert.equal(full.calls.get('button/hit_bit'), 1);
  assert.equal(full.read('#dyn_remaining'), MAX_PLAYERS * (MAX_PLAYERS - 1));
  t.diagnostic(`满员正常复核：位掩码分派 ${MAX_PLAYERS * (MAX_PLAYERS + 3)}→0 条；周期 20→100 刻`);

  const [hider, finder, reconnect] = [player(1), player(2), player(3)];
  const placed = button(1);
  placed.tags.add('ybih_active');
  placed.scores.set('ybih.value', 2);
  reconnect.online = false;
  const change = model([hider, finder, reconnect, placed]);
  change.exec('game/dynamic_prepare');
  assert.equal(change.read('#dyn_remaining'), 1);
  reconnect.online = true;
  placed.scores.set('ybih.hit', finder.scores.get('ybih.bit'));
  change.exec('button/award_dec', finder);
  assert.equal(change.read('#dyn_remaining'), 0);
  assert.equal(placed.scores.get('ybih.value'), 1);
  change.exec('game/dynamic_monitor');
  assert.equal(change.read('#dyn_remaining'), 1);
  assert.equal(change.calls.get('game/end_round') ?? 0, 0);
  change.exec('dirty', placed);
  placed.online = false;
  assert.equal(change.read('#dyn_timer'), 100);
  change.exec('game/dynamic_monitor');
  assert.equal(change.read('#dyn_remaining'), 0);
  assert.equal(change.calls.get('game/end_round'), 1);

  const lastButton = button(1);
  const final = model([hider, finder, lastButton]);
  final.exec('game/dynamic_prepare');
  lastButton.scores.set('ybih.hit', finder.scores.get('ybih.bit'));
  final.exec('button/award_dec', finder);
  final.exec('game/dynamic_monitor');
  assert.equal(final.calls.get('game/dynamic_scan'), 1);
  assert.equal(final.calls.get('game/end_round'), 1);

  const disconnect = model([hider, finder, button(1)]);
  disconnect.exec('game/dynamic_prepare');
  finder.online = false;
  disconnect.exec('game/dynamic_monitor');
  assert.equal(disconnect.read('#dyn_remaining'), 0);
  assert.equal(disconnect.calls.get('game/dynamic_scan'), 2);
  assert.equal(disconnect.calls.get('game/end_round'), 1);
});

function zipEntries(path) {
  const zip = readFileSync(path);
  const entries = new Map();
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
    const size = zip.readUInt32LE(at + 18);
    const nameEnd = at + 30 + zip.readUInt16LE(at + 26);
    const name = zip.toString('utf8', at + 30, nameEnd);
    const data = nameEnd + zip.readUInt16LE(at + 28);
    if (!name.endsWith('/')) entries.set(name, inflateRawSync(zip.subarray(data, data + size)).toString('utf8'));
    at = data + size;
  }
  return entries;
}

test('隔离分包保留单复数标签与 26.3 杨木，未亮按压作常量检查且边沿仍严格匹配', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'ybih-性能回归-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(ROOT, 'src'), join(root, 'src'), { recursive: true });
  mkdirSync(join(root, 'tools'));
  for (const file of ['build.mjs', 'build-publish.mjs']) cpSync(join(ROOT, 'tools', file), join(root, 'tools', file));
  const result = spawnSync(process.execPath, [join(root, 'tools/build.mjs')], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  for (const pack of PACKS) {
    const files = zipEntries(join(root, 'dist', `${pack.id}.zip`));
    const verify = (variant, multi, prefix = '') => {
      const data = `${prefix}data/ybih`;
      const file = (path) => files.get(`${data}/${path}`) ?? files.get(`data/ybih/${path}`);
      const fn = (name) => file(`${multi ? 'functions' : 'function'}/button/${name}.mcfunction`);
      const values = JSON.parse(files.get(`${data}/tags/${multi ? 'blocks' : 'block'}/press_buttons.json`)).values;
      assert.deepEqual(values, variant.materials.map(MATERIAL_TO_BLOCK));
      let presses = 0;
      const mark = entity('armor_stand', ['ybih_button', MATERIAL_TO_TAG('oak')]);
      const steps = runCommands({
        scan: fn('press_scan'), 'button/press_down': fn('press_down'), 'button/press_up': fn('press_up'),
        'button/release': fn('release'), 'button/on_press': fn('on_press'),
        'button/press_begin': (who) => { who.tags.add('ybih_pressed'); presses++; },
      }, [mark], { '#ybih:press_buttons': values });
      steps.write('#state', 3);
      mark.block = 'minecraft:oak_button';
      mark.powered = false;
      steps.exec('scan', mark);
      assert.equal(steps.visited, 2);
      assert.equal(steps.calls.get('button/press_down') ?? 0, 0);
      mark.block = 'minecraft:stone_button';
      mark.powered = true;
      steps.exec('scan', mark);
      assert.equal(presses, 0);
      mark.block = 'minecraft:oak_button';
      steps.exec('scan', mark);
      steps.exec('scan', mark);
      assert.equal(presses, 1);
      assert.ok(mark.tags.has('ybih_pressed'));
      mark.powered = false;
      steps.exec('scan', mark);
      assert.ok(!mark.tags.has('ybih_pressed'));
      mark.powered = true;
      steps.exec('scan', mark);
      mark.block = 'minecraft:stone_button';
      steps.exec('scan', mark);
      assert.ok(!mark.tags.has('ybih_pressed'));
      mark.block = 'minecraft:oak_button';
      steps.exec('scan', mark);
      mark.block = 'minecraft:air';
      mark.powered = false;
      steps.exec('scan', mark);
      assert.ok(!mark.tags.has('ybih_pressed'));
      if (prefix) {
        const baseline = (2 + commands(fn('press_down')).length) * MAX_PLAYERS * 1200;
        t.diagnostic(`26.3 满场未亮稳态（60 秒）：${baseline}→${2 * MAX_PLAYERS * 1200} 条`);
      }
    };
    if (pack.pluralTags) verify(pack, true);
    if (pack.singularTags) verify(pack, false);
    if (pack.overlays) verify({ ...pack, ...pack.overlays.modernBuild }, false, `${pack.overlays.modern.directory}/`);
  }
});
