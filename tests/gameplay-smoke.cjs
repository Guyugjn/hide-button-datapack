// 可选双客户端回归。只使用已授权、只监听回环的空闲专用服目录和全新测试世界。
const { spawn } = require('node:child_process');
const { createRequire } = require('node:module');
const { copyFileSync, readFileSync, mkdirSync } = require('node:fs');
const { basename, resolve, join } = require('node:path');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');

const [version, java, jar, zip, root, protocolRoot] = process.argv.slice(2);
if (!protocolRoot || !['1.19.4', '1.20.5', '1.21.4'].includes(version)) {
  throw new Error('用法：node tests/gameplay-smoke.cjs 版本 Java路径 服务端Jar ZIP 已授权的回环专用服目录 已安装minecraft-protocol的目录');
}
const legacy = version === '1.19.4';
const mc = createRequire(join(resolve(protocolRoot), 'package.json'))('minecraft-protocol');
const eula = readFileSync(join(root, 'eula.txt'), 'utf8');
const props = readFileSync(join(root, 'server.properties'), 'utf8');
assert.match(eula, /^eula=true\s*$/m);
for (const setting of [/^server-ip=127\.0\.0\.1\s*$/m, /^server-port=0\s*$/m, /^online-mode=false\s*$/m, /^enable-rcon=false\s*$/m]) assert.match(props, setting);
const world = `ybih-regression-${randomUUID()}`;
const packs = join(root, world, 'datapacks');
mkdirSync(packs, { recursive: true });
copyFileSync(zip, join(packs, basename(zip)));
const server = spawn(java, ['-XX:ActiveProcessorCount=3', '-Xms192M', '-Xmx768M', '-Dfile.encoding=UTF-8', '-jar', jar, 'nogui', '--world', world], {cwd:root, stdio:'pipe'});
const clients = [];
let log = '', serial = 0;
server.stdout.setEncoding('utf8').on('data', text => { log += text; });
server.stderr.setEncoding('utf8').on('data', text => { log += text; });
const pause = ms => new Promise(done => setTimeout(done, ms));
async function until(fn, label, ms = 45000) {
  const end = Date.now() + ms;
  while (Date.now() < end && server.exitCode === null) { const value = fn(); if (value) return value; await pause(40); }
  throw new Error(`${label}\n${log.slice(-6000)}`);
}
async function run(...commands) {
  const token = `YBIH_REGRESSION_${++serial}_END`;
  const start = log.length;
  server.stdin.write([...commands, `say ${token}`].join('\n') + '\n');
  await until(() => log.slice(start).includes(token), token);
  return log.slice(start);
}
async function check(label, condition) {
  const output = await run(`execute ${condition} run say YBIH_CHECK_OK`);
  assert.match(output, /YBIH_CHECK_OK/, `${label}\n${log.slice(-4000)}`);
  console.log(`${version}：${label}`);
}
function client(username, port) {
  const c = mc.createClient({ host:'127.0.0.1', port, username, auth:'offline', version });
  clients.push(c);
  c.on('position', packet => { c.pos = packet; c.write('teleport_confirm', {teleportId:packet.teleportId}); });
  c.on('error', error => console.error(username, error.message));
  return c;
}
async function closed(c) {
  const accepted = new Promise(done => c.once('end', done));
  c.end();
  await Promise.race([accepted, pause(2000)]);
}
function click(c, pos, direction, y) {
  c.sequence = (c.sequence ?? 0) + 1;
  c.write('block_place', { hand:0, location:pos, direction, cursorX:.5, cursorY:y, cursorZ:.5, insideBlock:false, sequence:c.sequence });
}
async function finish() {
  for (const c of clients) c.end();
  if (server.exitCode !== null) return;
  server.stdin.write('stop\n');
  await Promise.race([new Promise(done => server.once('exit', done)), pause(12000)]);
  if (server.exitCode === null) server.kill();
}

(async () => {try {
  await until(() => /Done \(/.test(log), '服务端启动', 160000);
  assert(!/Failed to load function .*ybih|Parsing error loading custom advancement ybih:|Could not load tag .*ybih/.test(log), log);
  const win = process.platform === 'win32';
  if (!win) throw new Error('本地端口发现目前只在 Windows 支持');
  const port = await new Promise((done, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-Command', `(Get-NetTCPConnection -OwningProcess ${server.pid} -State Listen | Where-Object LocalAddress -eq '127.0.0.1' | Select-Object -First 1).LocalPort`]);
    let text=''; child.stdout.on('data', b => { text += b; }); child.on('error', reject);
    child.on('exit', code => code === 0 && Number(text) ? done(Number(text)) : reject(new Error('无法读取回环端口')));
  });
  await run('datapack list enabled');
  assert(log.includes(basename(zip)));
  const a = client('RepairAlice', port);
  await until(() => a.pos, '甲登录');
  let b = client('RepairBob', port);
  await until(() => b.pos, '乙登录');
  await run('forceload add -7 -7 7 7'); await pause(1250);
  const roomY = legacy ? 245 : 300;
  await run('fill -6 99 -6 6 99 6 stone', 'summon armor_stand 4.5 100 2.5 {Tags:["ybih_center"],Marker:1b,NoGravity:1b,Invisible:1b}', 'scoreboard players set #rounds ybih.config 1', 'scoreboard players set #mode ybih.config 1', 'scoreboard players set #confirm ybih.config 1', 'scoreboard players set #showcase_on ybih.config 0', 'scoreboard players set #border_on ybih.config 0', 'function ybih:start', 'scoreboard players set RepairAlice ybih.id 1', 'scoreboard players set RepairAlice ybih.bit 1', 'scoreboard players set RepairBob ybih.id 2', 'scoreboard players set RepairBob ybih.bit 2', 'function ybih:game/enter_turn', 'tp RepairAlice 0.5 100 2.5 180 50', 'clear RepairAlice', 'give RepairAlice minecraft:oak_button 1');
  const issued = legacy ? 'minecraft:stone_button{CanPlaceOn:["minecraft:stone"],ybih_button:1b}' : 'minecraft:stone_button[minecraft:can_place_on={predicates:[{blocks:"minecraft:stone"}],show_in_tooltip:false},minecraft:custom_data={ybih_button:1b}]';
  const countKey = legacy ? 'Count:1b' : 'count:1';
  const put = 'item replace entity RepairBob';
  await run(`summon item 3 100 2 {Tags:["ybih_test_map_item"],PickupDelay:32767s,Item:{id:"minecraft:birch_button",${countKey}}}`, 'clear RepairBob', ...Array.from({length:27}, (_, i) => `${put} inventory.${i} with minecraft:dirt 64`), ...Array.from({length:9}, (_, i) => `${put} hotbar.${i} with ${i===0 ? 'minecraft:oak_button' : 'minecraft:dirt 64'}`), 'execute as RepairAlice run function ybih:admin/book');
  await check('设置书成功发放', 'if entity @a[name=RepairAlice,nbt={Inventory:[{id:"minecraft:written_book"}]}]');
  // 普通按钮不能在冒险模式放置；把本包按钮显式放入主手。
  await run(`item replace entity RepairAlice weapon.mainhand with ${issued} 1`);
  await check('藏匿者与测试地面已就绪', 'if score #hider_ready ybih.config matches 1 if entity @a[name=RepairAlice,tag=ybih_current] if block 0 99 0 minecraft:stone');
  await pause(700);
  for (let attempt=0; attempt<4; attempt++) {
    click(a,{x:0,y:99,z:0},1,1); await pause(500);
    const result = await run('execute if block 0 100 0 minecraft:stone_button run say YBIH_PLACED');
    if (result.includes('YBIH_PLACED')) break;
  }
  await check('首位右键藏匿登记成功', 'if entity @e[tag=ybih_pending] if block 0 100 0 minecraft:stone_button');
  await run('execute as RepairAlice at @s run trigger ybih.trigger set 1'); await pause(400);
  await check('接棒已到集合点且本次背包溢出', 'positioned 4.5 100 2.5 if entity @a[name=RepairBob,tag=ybih_current,distance=..2] if entity @e[type=item,distance=..3,nbt={Item:{id:"minecraft:stone_button"}}] if score #give_kept ybih.config matches 0');
  await check('没有把新溢出留在等待室，原地地图掉落仍在', `positioned 4.5 ${roomY} 2.5 unless entity @e[type=item,distance=..10] if entity @e[tag=ybih_test_map_item]`);
  await run('execute store result score #map_item ybih.config run clear RepairBob minecraft:oak_button 0');
  await check('地图自有按钮在背包中未被清掉', 'if score #map_item ybih.config matches 1');
  await closed(b);
  await until(() => log.includes('RepairBob left the game'), '乙离线');
  await run('scoreboard players set #bonus_owner ybih.config 2', 'scoreboard players set #bonus_credit ybih.config 3', 'function ybih:game/bonus_enqueue', 'scoreboard players set #bonus_credit ybih.config 2', 'function ybih:game/bonus_enqueue');
  await check('在线参赛者不会领取离线物主的保底', 'if score #bp02 ybih.config matches 5 if score RepairAlice ybih.score matches 0');
  b = client('RepairBob', port);
  await until(() => b.pos, '乙重连'); await pause(750);
  await check('同局重连合并到账一次', 'if score RepairBob ybih.score matches 5 if score #bp02 ybih.config matches 0 if score #bp_sum ybih.config matches 0');
  await run('scoreboard players set RepairBob ybih.score 0');
  await run('scoreboard players set #hint_period ybih.config 99999','function ybih:game/enter_searching','function ybih:config/hint_15');
  await check('搜寻中开提示会从新间隔计时', 'if score #hint_timer ybih.config matches 14..15');
  await run('function ybih:config/hint_off');
  await check('搜寻中关闭立即撤销已排期的提示', 'if score #hint_timer ybih.config matches 99999');
  await run('clear RepairBob', 'tp RepairBob 0.5 100 2.5 180 46'); await pause(350);
  // 掉在集合点的按钮可能在传送前被捡起；在目标站位再清空一次，确保是真空手。
  await run('clear RepairBob'); await pause(250);
  for (let attempt=0; attempt<3; attempt++) {
    click(b,{x:0,y:100,z:0},1,.125); await pause(600);
    const scored = await run('execute if score RepairBob ybih.score matches 1 run say YBIH_SCORED');
    if (scored.includes('YBIH_SCORED')) break;
    await pause(900);
  }
  await check('空手按键仍得 1 分', 'if score RepairBob ybih.score matches 1');
  await run('function ybih:stop'); await pause(650);
  await check('等待室与长椅会撤除', 'if score #state ybih.config matches 0 unless entity @e[tag=ybih_room] unless entity @e[tag=ybih_seat_mount]');

  await run('kill @e[tag=ybih_center]', 'summon armor_stand 0.25 100 0.25 {Tags:["ybih_center"],Marker:1b,NoGravity:1b,Invisible:1b}', 'worldborder set 160', 'forceload add 79 0'); await pause(500);
  await run('summon armor_stand 79.5 100 0.5 {Tags:["ybih_new"],Marker:1b,NoGravity:1b,Invisible:1b}', 'scoreboard players set #out_border ybih.config 0','execute positioned 79.5 100 0.5 run function ybih:button/border_edge_check');
  await check('原版复现 79.25 大于 79，边界不再被截断', 'if score #out_border ybih.config matches 1');
  await run('worldborder set 161', 'scoreboard players set #out_border ybih.config 0','execute positioned 79.5 100 0.5 run function ybih:button/border_edge_check');
  await check('奇数边长保留半格余量', 'if score #out_border ybih.config matches 0');
  await run('function ybih:config/notify');
  await check('读取真实直径', 'if score #bw_now ybih.config matches 161');
  await run('function ybih:util/border_reset','setblock 0 100 1 minecraft:gold_block','summon armor_stand 0.5 100 1.5 {Tags:["ybih_test_fix","ybih_button","ybih_btn_stone_button","ybih_f_floor_n"],Marker:1b,NoGravity:1b,Invisible:1b}', 'execute as @e[tag=ybih_test_fix] run scoreboard players operation @s ybih.era = #era ybih.config', 'function ybih:button/protect_check');
  await check('已占用原格不会被按钮恢复覆盖，旧标记退出', 'if block 0 100 1 minecraft:gold_block unless entity @e[tag=ybih_test_fix] if score #dyn_dirty ybih.config matches 1');
  await run('setblock 0 100 1 minecraft:cave_air','summon armor_stand 0.5 100 1.5 {Tags:["ybih_test_fix","ybih_button","ybih_btn_stone_button","ybih_f_floor_n"],Marker:1b,NoGravity:1b,Invisible:1b}', 'execute as @e[tag=ybih_test_fix] run scoreboard players operation @s ybih.era = #era ybih.config', 'function ybih:button/protect_check');
  await check('空格仍能恢复原按钮及朝向', 'if block 0 100 1 minecraft:stone_button[face=floor,facing=north] if entity @e[tag=ybih_test_fix]');
  assert(!/Unknown function.*ybih|Failed to load function .*ybih/.test(log), log);
} catch(error) { console.error(error); process.exitCode = 1; }
finally { await finish(); console.log(`测试世界：${join(root, world)}`); }
})();
