#!/usr/bin/env node
// ybih 数据包构建脚本：从 src/ 单一源生成 dist/ 下的分版本包，并做静态校验
// 用法：node tools/build.mjs

import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  statSync,
  lstatSync,
  realpathSync,
  openSync,
  fstatSync,
  closeSync,
  constants,
  existsSync,
} from 'node:fs';
import { join, dirname, relative, isAbsolute, sep } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  PACKS,
  MATERIAL_TO_BLOCK,
  MATERIAL_TO_TAG,
  bookCommand,
  SETTING_FUNCS,
  BUTTON_FACINGS,
  BOOK_PAGES,
  BOOK_LINES,
  BOOK_LINE_WIDTH,
  HINT_RADII,
  BORDER_RADII,
  HINT_RANGE_DEFAULT,
  SEATING_SINCE,
  WAIT_ROOM_CARPET,
  pageContentRows,
  pageLines,
  textWidth,
} from '../src/manifest.mjs';
import { BLOCK_SINCE, sinceOf, versionAtLeast } from '../src/block_versions.mjs';
import { BUTTON_ITEM_MARKER, MAX_PLAYERS } from '../src/game_rules.mjs';
import { RUNTIME_PERFORMANCE_GENERATORS } from '../src/runtime_performance.mjs';
import { withBuildLock, publishBatch, recoverBuild } from './build-publish.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SRC = join(ROOT, 'src');
const SRC_DATA = join(SRC, 'data');
const DIST = join(ROOT, 'dist');

function checkedEntry(root, path) {
  const entry = ordinaryEntry(path, { bigint: true });
  const actual = relative(root, realpathSync(path));
  if (isAbsolute(actual) || actual === '..' || actual.startsWith(`..${sep}`)) {
    throw new Error(`拒绝资源越界路径：${path}`);
  }
  return entry;
}

function ordinaryEntry(path, options) {
  const entry = lstatSync(path, options);
  if (entry.isSymbolicLink()) throw new Error(`拒绝资源链接：${path}`);
  if (!entry.isDirectory() && !entry.isFile()) throw new Error(`资源不是普通文件或目录：${path}`);
  return entry;
}

function walk(dir) {
  const out = [];
  if (!ordinaryEntry(dir).isDirectory()) throw new Error(`资源目录无效：${dir}`);
  const visit = (directory) => {
    for (const name of readdirSync(directory)) {
      const full = join(directory, name);
      if (ordinaryEntry(full).isDirectory()) visit(full);
      else out.push(full);
    }
  };
  visit(dir);
  return out;
}

function readSourceData() {
  const projectRoot = realpathSync(ROOT);
  if (!checkedEntry(projectRoot, SRC).isDirectory()) throw new Error(`源目录无效：${SRC}`);
  const root = join(projectRoot, 'src', 'data');
  if (!checkedEntry(root, SRC_DATA).isDirectory()) throw new Error(`资源根无效：${SRC_DATA}`);
  const inputs = new Map();
  for (const file of walk(SRC_DATA)) {
    const rel = 'data/' + relative(SRC_DATA, file).split(sep).join('/');
    if (Object.hasOwn(GENERATED, rel) && rel !== PLACEABLE_SURFACES) continue;
    const expected = checkedEntry(root, file);
    if (!expected.isFile()) throw new Error(`资源不是普通文件：${rel}`);
    const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const opened = fstatSync(fd, { bigint: true });
      const current = checkedEntry(root, file);
      if (!opened.isFile() || !current.isFile() || [expected, current].some(({ dev, ino }) =>
        opened.dev !== dev || opened.ino !== ino)) {
        throw new Error(`资源在读取前发生变化：${rel}`);
      }
      inputs.set(rel, readFileSync(fd, 'utf8'));
    } finally {
      closeSync(fd);
    }
  }
  return inputs;
}

function writeFileDeep(target, content) {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content, 'utf8');
}

// ── 动态生成的文件 ───────────────────────────────────────────────

function ownedButtons(pack, item = '#minecraft:buttons') {
  return versionAtLeast(pack.minVersion, '1.20.5')
    ? `${item}[minecraft:custom_data~${BUTTON_ITEM_MARKER}]`
    : `${item}${BUTTON_ITEM_MARKER}`;
}

function genGiveButtons(pack) {
  return [
    '# 只清本包物品；通过只读 clear 计数检验发放结果，不扫描或删除掉落物。',
    '# 原版 give 会把装不下的物品掉在接收者当前位置，调用方须先完成集合点传送。',
    'clear @s {{OWNED_BUTTONS}}',
    ...pack.materials.map((material) => `give @s ${pack.give(material)} 1`),
    'execute store result score #give_kept ybih.config run clear @s {{OWNED_BUTTONS}} 0',
    `execute unless score #give_kept ybih.config matches ${pack.materials.length} run tellraw @s {{TXT_S}}你的背包放不下全部按钮，多出来的已掉在集合点附近，腾出空间后就能捡起{{TXT_M}}red{{TXT_E}}`,
    `execute unless score #give_kept ybih.config matches ${pack.materials.length} run playsound minecraft:block.note_block.bass player @s ~ ~ ~ 1 0.8`,
    '',
  ].join('\n');
}

function genTagMaterial(pack) {
  const lines = ['# ybih:button/tag_material —— 给新标记实体打上材质标签，认不出的打上未知标记', ''];
  for (const m of pack.materials) {
    lines.push(
      `execute if block ~ ~ ~ ${MATERIAL_TO_BLOCK(m)} run tag @e[tag=ybih_new,distance=..2,limit=1,sort=nearest] add ${MATERIAL_TO_TAG(m)}`,
    );
  }
  const notOurs = pack.materials.map((m) => `unless entity @s[tag=${MATERIAL_TO_TAG(m)}]`).join(' ');
  lines.push('');
  lines.push(
    `execute as @e[tag=ybih_new,distance=..2,limit=1,sort=nearest] ${notOurs} run tag @s add ybih_unknown`,
  );
  return lines.join('\n') + '\n';
}

function genPressTick(pack) {
  return [
    '# ybih:button/press_tick —— 全服按钮只遍历一次，逐个交给 press_scan（待确认与往局残留的不参与）',
    '',
    'execute as @e[type=armor_stand,tag=ybih_button,tag=!ybih_pending] if score @s ybih.era = #era ybih.config at @s run function ybih:button/press_scan',
    '',
  ].join('\n');
}

// 「还没被按下」这一侧：本材质亮起了才算按下
function genPressDown(pack) {
  const lines = [
    '# ybih:button/press_down —— 未按下的按钮：本材质方块亮起就判定为按下',
    '# 由 button/press_scan 在标记未带 ybih_pressed 时调用',
    '',
  ];
  for (const m of pack.materials) {
    lines.push(
      `execute if entity @s[tag=${MATERIAL_TO_TAG(m)}] if block ~ ~ ~ ${MATERIAL_TO_BLOCK(m)}[powered=true] run function ybih:button/on_press`,
    );
  }
  return lines.join('\n') + '\n';
}

// 「已被按下」这一侧：本材质方块不再亮起就解除处理标记。
// 换了材质、方块被挖掉、位置成了空气，都会走到 release —— 与分流前一致
function genPressUp(pack) {
  const lines = [
    '# ybih:button/press_up —— 已按下的按钮：本材质方块弹起就解除处理标记',
    '# 由 button/press_scan 在标记带 ybih_pressed 时调用',
    '',
  ];
  for (const m of pack.materials) {
    lines.push(
      `execute if entity @s[tag=${MATERIAL_TO_TAG(m)}] unless block ~ ~ ~ ${MATERIAL_TO_BLOCK(m)}[powered=true] run function ybih:button/release`,
    );
  }
  return lines.join('\n') + '\n';
}

// 按钮位图：ybih.hit 挂在按钮标记上，记「谁从这个按钮上拿过分」，位号 = 玩家 ybih.id - 1。
// 记分板没有按位与，判定写成取模：hit % 2^id >= 2^(id-1) 等价于「第 id-1 位已置」。
// 位宽上限 30：再往上 2^id 会溢出 int32，所以编号超过 30 的掩码留 0，调用方据此拒绝并提示。
// 掩码与模数都算成常量分派，只在这一位玩家真的按下时执行一次，不进每 tick 循环

function genHitBit(pack) {
  const lines = [
    '# ybih:button/hit_bit —— 按玩家编号算出他在按钮位图里的掩码（执行者是玩家）',
    '# #hit_bit = 2^(id-1) 是掩码，#hit_pow = 2^id 是取模用的模数',
    '# 编号超过位宽上限时两者都留 0，由 award_grant 判定为无法去重并拒绝',
    '',
    'scoreboard players set #hit_bit ybih.config 0',
  ];
  for (let id = 1; id <= MAX_PLAYERS; id++) {
    lines.push(
      `execute if score @s ybih.id matches ${id} run scoreboard players set #hit_bit ybih.config ${2 ** (id - 1)}`,
    );
  }
  lines.push('');
  lines.push('scoreboard players operation #hit_pow ybih.config = #hit_bit ybih.config');
  lines.push('scoreboard players operation #hit_pow ybih.config *= #c2 ybih.config');
  return lines.join('\n') + '\n';
}

// 取消重放：把刚用掉的材质退回给玩家，让他能重新找位置
function genRefundPending(pack) {
  const lines = [
    '# ybih:button/refund_pending —— 取消重放时退回一个刚用掉的按钮（以玩家为执行者）',
    '',
  ];
  for (const m of pack.materials) {
    lines.push(
      `execute if entity @e[tag=ybih_pending,tag=ybih_pending_pick,tag=${MATERIAL_TO_TAG(m)}] run give @s ${pack.give(m)} 1`,
    );
  }
  return lines.join('\n') + '\n';
}

// 提示半径：`distance=..N` 是选择器参数、只收字面量，代入不了记分板，只能按档位逐条分派。
//
// 从「有 / 没有」升级为**档位化距离**：配置半径是 R 时，把 HINT_RADII 里所有 ≤ R 的档位
// **由小到大**试一遍，第一个命中的档位就是「最近的别人的按钮落在哪一档」——内层优先，
// 所以报出来的永远是包围那个按钮的最小档位，#hint_band 落在最近的按钮上。
//
// 为什么升序：档位是「半径含在内」的区间，5 格内的按钮同时也落在 10 格那份选择器里。
// 降序试的话外圈先命中，就会把一个 3 格外的按钮报成「30 格内」。
// 命中之后靠 `if score #hint_band matches 0` 停手，外圈不再重算，也就不会被覆盖。
//
// 共 6+5+4+3+2+1 = 21 条扫描行（每档一条），比原来固定 6 行多，但每条都带
// `#hint_band matches 0` 前置，实际跑不满 —— 半径 10 时只走到前 2 档。
//
// 文案块也放在这里（而不是手写的 hint_one 里）：档位字面量只该出现在一处，
// 由这份档位表统一生成，改 HINT_RADII 时文案自动跟着变。
function genHintScan(pack) {
  const lines = [
    '# ybih:game/hint_scan —— 按设定的探测半径扫一遍场上标记，得出最近的按钮落在哪一档',
    '# distance=..N 只收字面量、代入不了记分板，只能逐档分派；升序试、内层优先',
    '# #hint_band = 命中的档位半径（HINT_RADII 里的值），0 = 配置半径内一个都没有',
    '',
  ];
  for (const limit of HINT_RADII) {
    for (const r of HINT_RADII.filter((v) => v <= limit)) {
      lines.push(`execute if score #hint_range ybih.config matches ${limit} if score #hint_band ybih.config matches 0 run scoreboard players set #band_r ybih.config ${r}`);
      lines.push(
        `execute if score #hint_range ybih.config matches ${limit} if score #hint_band ybih.config matches 0 as @e[tag=ybih_button,distance=..${r}] if score @s ybih.era = #era ybih.config run function ybih:game/hint_probe`,
      );
    }
  }

  // 文案：命中某一档就把那一档说出去，越近颜色越紧
  lines.push('');
  lines.push('# 档位文案。写在这里而不是 hint_one：档位字面量统一由上面的表生成');
  for (const r of HINT_RADII) {
    const color = r <= 5 ? 'red' : r <= 15 ? 'gold' : 'yellow';
    lines.push(
      `execute if score #hint_band ybih.config matches ${r} run title @s actionbar [{{TXT_S}}最近的未取分按钮在 ${r} 格内{{TXT_M}}${color}{{TXT_E}}]`,
    );
  }
  lines.push('execute if score #hint_band ybih.config matches 0 run title @s actionbar [{{SCORE_HINTRANGE}},{{TXT_S}} 格内没有可取分的按钮{{TXT_M}}gray{{TXT_E}}]');
  return lines.join('\n') + '\n';
}

function genHintDirCandidates() {
  return HINT_RADII.map((r) =>
    `execute if score #hint_band ybih.config matches ${r} as @e[tag=ybih_button,distance=..${r}] if score @s ybih.era = #era ybih.config run function ybih:game/hint_dir_pick`,
  ).join('\n') + '\n';
}

// 超时欠账位图：按编号给记账路径生成掩码；取模所需的值仅在结账时计算。
function genOwedBit() {
  const lines = [
    '# ybih:game/owed_bit —— 按 #owed_src 取掩码 2^(src-1)，编号无效时返回 0',
    '',
    'scoreboard players set #owed_bit ybih.config 0',
  ];
  for (let id = 1; id <= MAX_PLAYERS; id++) {
    lines.push(
      `execute if score #owed_src ybih.config matches ${id} run scoreboard players set #owed_bit ybih.config ${2 ** (id - 1)}`,
    );
  }
  return lines.join('\n') + '\n';
}

function genBorderApply() {
  return [
    '# ybih:util/border_apply —— 调整主世界边界并按档位设置边长',
    'execute in minecraft:overworld if entity @e[tag=ybih_center] at @e[tag=ybih_center,limit=1] run worldborder center ~ ~',
    ...BORDER_RADII.map((r) => `execute in minecraft:overworld if score #border_r ybih.config matches ${r} run worldborder set ${2 * r}`),
    'function ybih:util/border_read',
    '',
  ].join('\n');
}

// 记录按钮朝向：材质 × 朝向逐组合判定，给新标记打上朝向标签
function genTagFace(pack) {
  const lines = ['# ybih:button/tag_face —— 记录按钮的朝向状态', ''];
  for (const m of pack.materials) {
    for (const f of BUTTON_FACINGS) {
      lines.push(
        `execute if block ~ ~ ~ ${MATERIAL_TO_BLOCK(m)}[${f.state}] run tag @e[tag=ybih_new,distance=..2,limit=1,sort=nearest] add ${f.tag}`,
      );
    }
  }
  return lines.join('\n') + '\n';
}

// 保护检测：全服按钮只遍历一次。位置没有按钮就记一次修复，未超限的交给还原函数，
// 超限的直接放弃 —— 水会反复把按钮冲掉，而每恢复一次就掉落一个按钮物品，
// 不封顶就成了刷物品机器
//
// 待确认的按钮（ybih_pending）不参与：那个位置玩家还没点确认，可能正要去取消重放。
// 保护机制插手会把方块摆回来、并开始累加 ybih.fixed，数到上限就把待确认标记
// 当成「保不住的按钮」直接收回、还通知物主被水冲毁了 —— 而这一切都发生在确认之前
// 遍历只做一次：全场实体遍历是全库最贵的操作，性能契约限定每 tick 至多一次。
// 逐按钮的三条判定搬进 protect_scan，由这一行的 run 逐实体调用 —— 实体是顺序求值的，
// 依次作用在同一个 @s 上与原来三行各遍历一遍的结果完全一致，代价降到三分之一
function genProtectCheck(pack) {
  const scan =
    'execute as @e[type=armor_stand,tag=ybih_button,tag=!ybih_pending] if score @s ybih.era = #era ybih.config at @s';
  return [
    '# ybih:button/protect_check —— 位置上没有按钮的交给 protect_scan（只处理本局登记的标记）',
    '# 全场遍历在这里只做一次，逐按钮的分派在 protect_scan 里',
    '',
    `${scan} unless block ~ ~ ~ #minecraft:buttons run function ybih:button/protect_scan`,
    '',
  ].join('\n');
}

// 非空气占用直接退出本轮；空格才允许恢复，最多恢复三次。
function genProtectScan(pack) {
  return [
    '# ybih:button/protect_scan —— 先区分空格与已占用的位置，再按次数恢复或退出',
    '',
    'scoreboard players set #fix_air ybih.config 0',
    'execute if block ~ ~ ~ minecraft:air run scoreboard players set #fix_air ybih.config 1',
    'execute if block ~ ~ ~ minecraft:cave_air run scoreboard players set #fix_air ybih.config 1',
    'execute if block ~ ~ ~ minecraft:void_air run scoreboard players set #fix_air ybih.config 1',
    'scoreboard players add @s ybih.fixed 1',
    'execute if score @s ybih.fixed matches 4.. run function ybih:button/give_up',
    'execute if score @s ybih.fixed matches ..3 if score #fix_air ybih.config matches 0 run function ybih:button/give_up',
    'execute if score @s ybih.fixed matches ..3 if score #fix_air ybih.config matches 1 run function ybih:button/protect_restore',
    '',
  ].join('\n');
}

// 还原：按注册时记录的材质与朝向 setblock 回来，只在按钮真的丢失时执行
function genProtectRestore(pack) {
  const lines = [
    '# ybih:button/protect_restore —— 按记录的材质与朝向还原被破坏的按钮',
    '',
  ];
  for (const m of pack.materials) {
    const block = MATERIAL_TO_BLOCK(m);
    const tag = MATERIAL_TO_TAG(m);
    for (const f of BUTTON_FACINGS) {
      lines.push(
        `execute if entity @s[tag=${tag},tag=${f.tag}] run setblock ~ ~ ~ ${block}[${f.state}] keep`,
      );
    }
  }
  return lines.join('\n') + '\n';
}

// 围观展示：把全体玩家放进按钮所在的那一格，视线对准按钮面板。
// 标记落在按钮方块的水平中心，所以位置一律是本格中心；只有视线方向按朝向分派 ——
// 贴地的面板在方块下半部（俯视）、贴天花板的面板吊在上半部（仰视）、
// 贴墙的面板贴在某一面墙上（朝那一面平视）。
// 视角贴着面板看，画面里基本只有按钮本身，周围环境看不到。
//
// 视线用 tp 的 yaw/pitch 绝对角度，不用 facing：
// facing 的目标点写 `~` 时以「执行者当前位置」为基准，而位置参数与角度参数在同一条命令里
// 一次性解析，转向的参考点不会跟着这次传送的结果走 —— 传送到位了、视线还落在传送前那一点上。
// 角度是纯数字、没有 `~` 基准，行为完全确定。
// yaw 按 wiki：-180 正北、-90 正东、0 正南、90 正西。
//
// 位置要比标记低一格：标记落在按钮方格的水平中心、y 在方格底面上，
// 而玩家脚底站到那一层会正好比按钮高一格，所以要往下让 1 格。
//
// 贴墙那四条要朝 facing 的**反方向**看：按钮的 facing 记的是它正面朝哪，
// 而正面正对着放它的人。实测「面朝 east 放，按钮数据是 west」，
// 所以要看这个按钮，得站回它正面那边 —— 也就是朝 facing 的反方向。
const SHOWCASE_AIMS = {
  floor: [0, 89], // 面板在方块下半部，几乎垂直往下看
  ceil: [0, -89], // 面板吊在上半部，几乎垂直往上看
  wall_n: [0, 0],
  wall_s: [-180, 0],
  wall_e: [90, 0],
  wall_w: [-90, 0],
};

function showcaseKey(tag) {
  const parts = tag.split('_'); // ybih_f_floor_n
  return parts[2] === 'wall' ? `wall_${parts[3]}` : parts[2];
}

function showcaseTeleports(aim) {
  const audience = '@a[tag=ybih_show_nv]';
  const noneMatched = BUTTON_FACINGS.map(({ tag }) => `unless entity @s[tag=${tag}]`).join(' ');
  return [
    ...BUTTON_FACINGS.map(({ tag }) => {
      const angles = aim ? ` ${SHOWCASE_AIMS[showcaseKey(tag)].join(' ')}` : '';
      return `execute if entity @s[tag=${tag}] at @s run tp ${audience} ~ ~-1 ~${angles}`;
    }),
    `execute at @s ${noneMatched} run tp ${audience} ~ ~ ~`,
  ];
}

function genShowcaseView() {
  return ['# 首次围观传送同时设置视角。', ...showcaseTeleports(true), ''].join('\n');
}

// 传送后的定格：玩家还按着方向键、客户端又已经按旧速度预测了位移，
// 刚被 tp 到新位置就会顺着原来的方向飞出去。定格期间每 tick 把所有人拉回同一个位置，
// 把输入造成的那一段位移压掉。
// 只用位置参数、**不带角度** —— 带上角度会连玩家的视角一起锁死，转不了头看周围。
function genShowcasePin() {
  return ['# 定格仅恢复站位，保留玩家的自由视角。', ...showcaseTeleports(false), ''].join('\n');
}

function genClearPlacedBlocks(pack) {
  return [
    '# ybih:util/clear_placed_blocks —— 把注册过的按钮方块还原成空气',
    '# 先确认该位置仍是按钮，避免误删地图上的普通方块',
    '',
    'execute as @e[type=armor_stand,tag=ybih_button] at @s if block ~ ~ ~ #minecraft:buttons run setblock ~ ~ ~ minecraft:air',
    '',
  ].join('\n');
}

function genAdminBook(pack) {
  return [
    '# ybih:admin/book —— 发放管理员设置书',
    '',
    bookCommand(pack),
    '',
  ].join('\n');
}

// Boss 栏进度条：value 是命令参数里的整数常量，代入不了记分板，只能把剩余比例逐档分派
function genBarValue(pack) {
  const lines = [
    '# ybih:game/bar_value —— 把剩余比例（#pct，0–100）写进 Boss 栏进度条',
    '',
  ];
  for (let i = 0; i <= 100; i++) {
    lines.push(`execute if score #pct ybih.config matches ${i} run bossbar set ybih:timer value ${i}`);
  }
  return lines.join('\n') + '\n';
}

// 可放置白名单：按包的版本下限过滤掉尚未加入的方块，否则引用不存在的方块会让整个
// 标签加载失败，冒险模式下一个按钮都放不下去。
//
// 所有包的下限都不早于 1.16.2，标签条目全程支持 required 字段，
// 所以对象写法可以直接透传，不需要版本分支。
const PLACEABLE_SURFACES = 'data/ybih/tags/block/placeable_surfaces.json';

function placeableEntries(text, file) {
  if (text === undefined) throw new Error(`缺少白名单 ${file}`);
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} 不是合法 JSON：${error.message}`, { cause: error });
  }
  if (!Array.isArray(parsed?.values)) throw new Error(`${file} 的 values 必须是数组`);
  return parsed.values.map((entry, index) => {
    const isObject = entry !== null && typeof entry === 'object' && !Array.isArray(entry);
    const id = isObject ? entry.id : entry;
    if (typeof id !== 'string' || !/^#?(?:[a-z0-9_.-]+:)?[a-z0-9_/.-]+$/.test(id) ||
        (isObject && Object.hasOwn(entry, 'required') && typeof entry.required !== 'boolean')) {
      throw new Error(`${file} 的 values[${index}] 必须是资源标识，或带 id 和可选布尔 required 的对象`);
    }
    return { entry, id };
  });
}

function genPlaceableSurfaces(pack, sourceFiles) {
  const out = [];
  for (const { entry, id } of placeableEntries(sourceFiles.get(PLACEABLE_SURFACES), `src/${PLACEABLE_SURFACES}`)) {
    // 方块 ID 要按版本过滤；跨版本标签（#minecraft:mineable/* 之类）保留 required 写法
    // 这里查不到就照写（默认 1.16），由 validate 那边报错 —— 两个默认值刻意拆开，
    // 免得同一条错误逻辑把自己验证通过
    if (!id.startsWith('#')) {
      const since = sinceOf(id) ?? '1.16';
      if (!versionAtLeast(pack.minVersion, since)) continue;
    }
    out.push(entry);
  }
  return JSON.stringify({ values: out }, null, 2) + '\n';
}

// 放置校验：按钮泡在水里或会被水漫进来就作废。
//
// 水源与流水都要判：裸 water 是水源（level=0），water[level=1..7] 是流水。
// 只写裸 water 会漏掉流动中的水，而那恰恰会把按钮冲掉、掉落物品，
// 与保护机制来回拉锯就成了刷物品。逐 level 展开由构建期生成，避免手写 80 行。
//
// 只看水能来的方向：四个水平邻格加正上方。水不向上流，正下方不必拦
// （桥面、水下天花板照常能藏）；含水的方块不算（里面的水是困住的）。
const FLUID_NEIGHBORS = ['~1 ~ ~', '~-1 ~ ~', '~ ~ ~1', '~ ~ ~-1', '~ ~1 ~'];

function genFluidCheck(pack) {
  const lines = [
    '# ybih:button/fluid_check —— 按钮泡在水里或会被水漫进来就作废',
    '# 执行者是刚登记的按钮标记',
    '#',
    '# Java 版里按钮存不住水：尝试放置会被水替换、方块破坏掉落，流水同样会冲掉它。',
    '# 只拦流水挡不住水下、池底、水下建筑墙面这些位置，所以有邻格是水就一律作废。',
    '#',
    '# 水源与流水都要判：裸 water 是水源（level=0），water[level=1..7] 是流水。',
    '# 岩浆同理。本文件由 tools/build.mjs 生成，改判据请改那边的 FLUID_NEIGHBORS。',
    '#',
    '# 只看水能来的方向：四个水平邻格加正上方。水不会向上流，正下方是水不必拦，',
    '# 桥下、水下天花板那类位置照常能藏。',
    '# 含水的方块（含水楼梯、含水栅栏那类）不算：里面的水是困住的，不会流出来。',
    '',
    'scoreboard players set #wet ybih.config 0',
    '',
  ];
  for (const fluid of ['water', 'lava']) {
    lines.push(`# ${fluid === 'water' ? '水' : '岩浆'}：源 + 流动各级`);
    for (const pos of FLUID_NEIGHBORS) {
      lines.push(`execute if block ${pos} ${fluid} run scoreboard players set #wet ybih.config 1`);
    }
    for (let level = 1; level <= 7; level++) {
      for (const pos of FLUID_NEIGHBORS) {
        lines.push(
          `execute if block ${pos} ${fluid}[level=${level}] run scoreboard players set #wet ybih.config 1`,
        );
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

const BENCHES = [
  { face: 'north', x: [-4, -2], z: [-5, -5], front: [0, 0.25] },
  { face: 'north', x: [2, 4], z: [-5, -5], front: [0, 0.25] },
  { face: 'south', x: [-4, -2], z: [5, 5], front: [0, -0.25] },
  { face: 'south', x: [2, 4], z: [5, 5], front: [0, -0.25] },
  { face: 'west', x: [-5, -5], z: [-2, 2], front: [0.25, 0] },
  { face: 'east', x: [5, 5], z: [-2, 2], front: [-0.25, 0] },
];
const SEAT_COUNT = BENCHES.reduce((total, { x, z }) => total + (x[1] - x[0] + 1) * (z[1] - z[0] + 1), 0);
const hasSeating = (pack) => versionAtLeast(pack.minVersion, SEATING_SINCE);
const relCoord = (n) => n === 0 ? '~' : `~${n}`;

function genBenches(pack) {
  const lines = ['# 原点是等待室基准格中心。楼梯、交互区和坐姿偏移共用同一排布。'];
  for (const { face, x, z, front: [dx, dz] } of BENCHES) {
    lines.push(`fill ${relCoord(x[0])} ~1 ${relCoord(z[0])} ${relCoord(x[1])} ~1 ${relCoord(z[1])} minecraft:spruce_stairs[facing=${face}]`);
    if (!hasSeating(pack)) continue;
    for (let bx = x[0]; bx <= x[1]; bx++) {
      for (let bz = z[0]; bz <= z[1]; bz++) {
        const pos = `${relCoord(bx + dx)} ~1.5 ${relCoord(bz + dz)}`;
        lines.push(
          `summon minecraft:armor_stand ${pos} {Tags:["ybih_seat_mount"],Marker:1b,Invisible:1b,NoGravity:1b,Invulnerable:1b}`,
          `summon minecraft:interaction ${pos} {Tags:["ybih_seat_click"],width:0.48f,height:0.38f,response:0b}`,
        );
      }
    }
  }
  return lines.join('\n') + '\n';
}

const GENERATED = {
  ...RUNTIME_PERFORMANCE_GENERATORS,
  'data/ybih/function/player/give_buttons.mcfunction': genGiveButtons,
  'data/ybih/function/button/tag_material.mcfunction': genTagMaterial,
  'data/ybih/function/button/tag_face.mcfunction': genTagFace,
  'data/ybih/function/button/press_tick.mcfunction': genPressTick,
  'data/ybih/function/button/press_down.mcfunction': genPressDown,
  'data/ybih/function/button/press_up.mcfunction': genPressUp,
  'data/ybih/function/button/hit_bit.mcfunction': genHitBit,
  'data/ybih/function/game/owed_bit.mcfunction': genOwedBit,
  'data/ybih/function/button/protect_check.mcfunction': genProtectCheck,
  'data/ybih/function/button/protect_scan.mcfunction': genProtectScan,
  'data/ybih/function/button/protect_restore.mcfunction': genProtectRestore,
  'data/ybih/function/button/refund_pending.mcfunction': genRefundPending,
  'data/ybih/function/admin/book.mcfunction': genAdminBook,
  'data/ybih/function/util/clear_placed_blocks.mcfunction': genClearPlacedBlocks,
  'data/ybih/function/util/border_apply.mcfunction': genBorderApply,
  'data/ybih/function/game/bar_value.mcfunction': genBarValue,
  'data/ybih/function/game/showcase_view.mcfunction': genShowcaseView,
  'data/ybih/function/game/showcase_pin.mcfunction': genShowcasePin,
  'data/ybih/function/game/hint_scan.mcfunction': genHintScan,
  'data/ybih/function/game/hint_dir_candidates.mcfunction': genHintDirCandidates,
  'data/ybih/function/button/fluid_check.mcfunction': genFluidCheck,
  'data/ybih/function/room/benches.mcfunction': genBenches,
  'data/ybih/tags/block/placeable_surfaces.json': genPlaceableSurfaces,
};

// ── 目录名映射 ───────────────────────────────────────────────────

function targetPaths(pack, relPath) {
  const outs = [];

  const map = (prefix, pluralPrefix, wantPlural, wantSingular) => {
    const tail = relPath.slice(prefix.length);
    if (wantPlural) outs.push(pluralPrefix + tail);
    if (wantSingular) outs.push(prefix + tail);
  };

  if (relPath.startsWith('data/ybih/function/')) {
    map('data/ybih/function/', 'data/ybih/functions/', pack.pluralFunctions, pack.singularFunctions);
    return outs;
  }
  if (relPath.startsWith('data/minecraft/tags/function/')) {
    map(
      'data/minecraft/tags/function/',
      'data/minecraft/tags/functions/',
      pack.pluralFunctions,
      pack.singularFunctions,
    );
    return outs;
  }
  if (relPath.startsWith('data/ybih/tags/block/')) {
    map('data/ybih/tags/block/', 'data/ybih/tags/blocks/', pack.pluralTags, pack.singularTags);
    return outs;
  }
  if (relPath.startsWith('data/ybih/advancement/')) {
    map('data/ybih/advancement/', 'data/ybih/advancements/', pack.pluralAdv, pack.singularAdv);
    return outs;
  }
  return [relPath];
}

// ── 占位符替换 ───────────────────────────────────────────────────

function substitute(text, tokens) {
  let out = text;
  for (const [key, value] of Object.entries(tokens)) {
    out = out.split(`{{${key}}}`).join(value);
  }
  return out;
}

// ── 构建单个包 ───────────────────────────────────────────────────

function buildPack(pack, workDir, sourceFiles) {
  const outDir = join(workDir, pack.id);
  mkdirSync(outDir, { recursive: true });

  // pack.mcmeta
  const mcmeta = {
    pack: {
      description: `你的按钮我来藏 (${pack.label})`,
      ...pack.mcmeta,
    },
  };
  writeFileDeep(join(outDir, 'pack.mcmeta'), JSON.stringify(mcmeta, null, 2) + '\n');

  // 源文件
  const emitted = new Map(sourceFiles); // relPath -> content
  for (const [rel, gen] of Object.entries(GENERATED)) {
    emitted.set(rel, gen(pack, sourceFiles));
  }
  // 只在部分版本区间成立的源文件由各包自己声明不发出。
  // 典型是进度条件：1.20 把 location 从裸对象收成谓词数组，同一份 JSON 不可能两边都合法，
  // 于是分两个文件并存，不适用它的包把用不上的那份摘掉，免得每次加载都多一条解析错误。
  // 声明了却对不上任何源文件是配置写错了，直接中断构建
  for (const rel of pack.skipFiles ?? []) {
    if (!emitted.has(rel)) {
      throw new Error(`包 ${pack.id} 的 skipFiles 声明了不存在的文件：${rel}`);
    }
    emitted.delete(rel);
  }
  if (!hasSeating(pack)) {
    for (const rel of emitted.keys()) {
      if (rel.startsWith('data/ybih/function/room/seat_')) emitted.delete(rel);
    }
  }

  // 每个可选数值一个函数：改完值统一走反馈函数，保证有点击音效与回执
  for (const setting of SETTING_FUNCS) {
    const lines = [
      `# ybih:config/${setting.name} —— 设置 ${setting.score} = ${setting.value}`,
      '',
      `scoreboard players set ${setting.score} ybih.config ${setting.value}`,
    ];
    if (setting.after) lines.push(setting.after);
    if (setting.score === '#hint_period') lines.push('execute if score #state ybih.config matches 3 run function ybih:game/hint_rearm');
    lines.push('function ybih:config/notify');
    emitted.set(`data/ybih/function/config/${setting.name}.mcfunction`, lines.join('\n') + '\n');
  }

  const tokens = {
    BUTTON_PLACED_CONDITIONS: '',
    ...pack.tokens,
    WAIT_ROOM_Y: String(pack.waitRoomY),
    WAIT_ROOM_CARPET,
    HINT_RANGE_DEFAULT: String(HINT_RANGE_DEFAULT),
    MAX_PLAYERS: String(MAX_PLAYERS),
    MAX_PLAYERS_PLUS_ONE: String(MAX_PLAYERS + 1),
    OWNED_BUTTONS: ownedButtons(pack),
    ROOM_SEAT_TICK: hasSeating(pack)
      ? `execute at @e[type=minecraft:armor_stand,tag=ybih_room,tag=!ybih_room_retiring,limit=1] if entity @a[distance=..16] if block ~ ~1 ~ minecraft:${WAIT_ROOM_CARPET} run function ybih:room/seat_tick`
      : '',
    ROOM_SEAT_CLEAR: hasSeating(pack) ? 'function ybih:room/seat_clear' : '',
    ROOM_SEAT_SWEEP: hasSeating(pack)
      ? 'execute if score #buff_timer ybih.config matches ..0 run function ybih:room/seat_sweep' : '',
    ROOM_SEAT_HELP: hasSeating(pack)
      ? `tellraw @s ${pack.tokens.TXT_S}右键长椅的坐面坐下，按潜行键起身${pack.tokens.TXT_M}gray${pack.tokens.TXT_E}` : '',
  };
  for (const [rel, raw] of emitted) {
    const content = substitute(raw, tokens);
    for (const target of targetPaths(pack, rel)) {
      writeFileDeep(join(outDir, ...target.split('/')), content);
    }
  }

  return outDir;
}

// ── 静态校验 ─────────────────────────────────────────────────────

// 扫描引号字符串里的非法转义：字符串按 Brigadier 的规则只接受 \" \' \\ 三种；
// 1.21.5 起组件写在 SNBT 里，SNBT 还认 \n \t \b \f \r \x \u 这些转义
//
// 一次从左到右的扫描，遇到引号就成对推进，并记住当前处在哪种引号里。
// 不能像早先那样「对 " 与 ' 各扫一遍、互不知道对方」：文案里的撇号
// （英文所有格、缩写）会被第二遍当成单引号串的开头，一路扫到下一个撇号，
// 途中合法的 \" 就被判成非法转义。实测 `…don't…a\"b…` 会误报。
function findBadEscapes(line, snbt) {
  const extra = snbt ? ['n', 't', 'b', 'f', 'r', 'x', 'u'] : [];
  const bad = [];
  let i = 0;
  while (i < line.length) {
    const quote = line[i];
    if (quote !== '"' && quote !== "'") {
      i++;
      continue;
    }
    // 进入一个字符串：一直走到同种引号的收尾。
    // 合法转义就是上面那三种（外加 SNBT 的 \n \t 等），与开引号是哪种无关 ——
    // 判定放宽到「不是这三种」才报错，宁可漏报也不误报：这是构建闸门，
    // 挡住一次合法构建的代价远大于放过一个真转义错误
    let j = i + 1;
    while (j < line.length && line[j] !== quote) {
      if (line[j] === '\\') {
        const next = line[j + 1];
        const legal = next === '"' || next === "'" || next === '\\' || extra.includes(next);
        if (!legal) bad.push(`\\${next}`);
        j += 2;
        continue;
      }
      j++;
    }
    i = j + 1;
  }
  return bad;
}

// 把一行里的字符串字面量抹成空格，只留下命令语法本身。
// 校验都是正则驱动的，而 tellraw 的文案是散文：里面有 if / unless / forceload
// 这类词就会被当成命令语法，既误报（构建直接失败）又掩盖真问题。
// 双引号与单引号都要认（1.21.5 起组件写在 SNBT 里，用的是单引号），
// 反斜杠转义要跳过，且只在行内配对 —— 一行里落单的引号不该吃到别的行。
// 字符串区间整段换成空格，既避免把两侧的 token 粘起来造出假 token，
// 又保证结果与原文逐字符同长，需要时可按同一位置回原文取参数
function stripStringLiterals(line) {
  const chars = line.split('');
  let i = 0;
  while (i < chars.length) {
    const quote = chars[i];
    if (quote !== '"' && quote !== "'") {
      i++;
      continue;
    }
    // 先确认行内有同类闭引号：落单的引号不当作字符串起点，
    // 否则它会把后面的命令一并抹掉，反倒制造漏检
    let closed = -1;
    for (let j = i + 1; j < chars.length; j++) {
      if (chars[j] === '\\') {
        j++;
        continue;
      }
      if (chars[j] === quote) {
        closed = j;
        break;
      }
    }
    if (closed < 0) {
      i++;
      continue;
    }
    for (let j = i; j <= closed; j++) chars[j] = ' ';
    i = closed + 1;
  }
  return chars.join('');
}

// 切出一行里所有配对的 {...} 片段，字符串里的花括号不参与配对。
// clickEvent / click_event 的键序与冒号后的空格都不固定（JSON 与 SNBT 两套写法并存），
// 靠写死顺序的正则去抓 run_command 的命令值会漏掉等价写法，所以先切对象再逐字段读
function objectSlices(line) {
  const out = [];
  const opened = [];
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '{') opened.push(i);
    else if (ch === '}' && opened.length > 0) out.push(line.slice(opened.pop(), i + 1));
  }
  return out;
}

// 读出一个对象片段里的「引号键: 引号值」对。值只取字符串形态，
// 嵌套对象与数组不进这张表（它们另有自己的片段）
function readStringFields(obj) {
  const fields = {};
  const re = /(["'])([A-Za-z_][A-Za-z0-9_]*)\1\s*:\s*(["'])((?:\\.|(?!\3)[^\\])*)\3/g;
  for (const m of obj.matchAll(re)) fields[m[2]] = m[4].replace(/\\(.)/g, '$1');
  return fields;
}

// 一个坐标：可写绝对数（0 / 12.5 / -3），也可带相对或局部前缀（~ ~1 ~-3 ^2）
const COORD_RE = /^(?:[~^]-?(?:\d+(?:\.\d+)?|\.\d+)?|-?(?:\d+(?:\.\d+)?|\.\d+))$/;

// 命令后面跟着的一串参数（到行尾为止），按空白切开。
// 用来做与写法无关的按个数判定 —— 把空格数、相对坐标的具体写法写死进正则，
// 正是缺陷 7 里 forceload 检查「该拦的漏、不该拦的误报」的根源
function commandArgs(code, cmd) {
  const m = new RegExp(`(?:^|\\s)${cmd}(?=\\s|$)([\\s\\S]*)$`).exec(code);
  return m ? m[1].split(/\s+/).filter(Boolean) : [];
}

// tellraw 的组件列表里漏逗号（`[{...}{...}]`）是 SNBT/JSON 解析错误，
// 后果与漏 execute 同级：**整个函数文件不加载**，只往日志留一行 Whilst parsing command。
//
// 判据只认 `}` 紧跟 `{`：两个对象之间漏逗号是这里唯一的真信号。
// **不要顺手加 `]` 紧跟 `[`** —— `tellraw @a[选择器] [组件列表]` 天然就长这样，
// 加了会把好行全判成错的（这一版就踩过，构建当场把 enter_searching_rotate 误报出来）。
// 也要排除未替换的 {{记号}}：`}}{{` 会在第二个 } 与 { 之间命中，那属于占位符问题，另有校验管
function findMissingComma(code) {
  if (/\}\}\{\{/.test(code)) return false;
  return /\}\s*\{/.test(code);
}

// 剥掉字符串后每一列的花括号嵌套深度。用来区分「命令的真参数块」与「那条命令载荷里的 NBT」：
// 原版标签只该在命令自身的参数里引用；NBT 里的标签名由解析器当字符串处理，
// 不查白名单、游戏也照常工作，混在一起查会把好好的行判成错误
function codeBraceDepth(code) {
  const depth = new Array(code.length).fill(0);
  let cur = 0;
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '}') cur = Math.max(0, cur - 1);
    depth[i] = cur;
    if (code[i] === '{') cur++;
  }
  return depth;
}

// 音效 id 白名单。playsound 的音效是「直接引用」而不是注册表查询：
// 写错既不会报错也不影响函数加载，只会静默。只登记最低支持版本存在的音效；
// minecraft: 前缀可省略。
const KNOWN_SOUND_IDS = new Set([
  'block.beacon.activate',
  'block.note_block.bass',
  'block.note_block.bell',
  'block.note_block.chime',
  'block.note_block.hat',
  'block.note_block.pling',
  'block.note_block.xylophone',
  'block.stone_button.click_on',
  'entity.player.levelup',
  'ui.button.click',
]);

// 粒子 id 白名单，与音效同理：粒子的通道名也是按名字查表，
// 写错既不报错也不影响函数加载，只是这一条静默什么都不显示。
// 跨 1.16–26.2 只用 1.13 起就存在的几种，别用后来才加的
const KNOWN_PARTICLE_IDS = new Set(['end_rod', 'flame', 'happy_villager']);

// 原版标签引用白名单。命令与进度 JSON 两条路径共用：
// 命令里引用不存在的标签是解析错误，整行不执行；进度里的标签写错则不报错，
// 只是条件永远不匹配 —— 两种都只写日志、不进聊天栏，只能在这里拦住。
// 命令这一侧走剥离后的文本，并要求引用点不在「命令载荷的花括号」里面：
// NBT 里的标签名按字符串处理，不受白名单约束，混进来会把好好的行判成错误
function checkVanillaTags(rel, text, errors, isCommand, lineNo = 0, depth = null) {
  const where = isCommand ? `${rel}:${lineNo}` : rel;
  for (const m of text.matchAll(/#minecraft:([a-z0-9_/]+)/g)) {
    if (isCommand && depth !== null && depth[m.index] > 0) continue;
    if (!KNOWN_VANILLA_TAGS.has(m[1])) {
      errors.push(`引用了未登记的原版标签 #minecraft:${m[1]} 于 ${where}`);
    }
  }
}

// 按版本才有的命令与子命令。用在低于其引入版本的包里会让整行解析失败，
// 而函数加载失败只写进日志、不进聊天栏，进游戏只会看到「什么都没发生」。
// 键是命令特征的匹配式，值是它开始存在的版本。
//
// 选择器参数（tag / scores / gamemode / limit / distance / sort）不在这里：
// 它们全部是 1.13 就有的，比本项目的版本下限更早，
// 写进去也永远触发不了 —— 空转的 guard 只会让人误以为「这个参数受版本保护」。
const VERSION_GATED = [
  { re: /(?:^\s*|\brun\s+)ride\s|\bon (?:target|passengers|vehicle)\b|\bminecraft:interaction\b/, since: SEATING_SINCE, what: '座位交互与挂载' },
  { re: /\brun return\b|^\s*return\b/, since: '1.20.2', what: '/return' },
  { re: /\bexecute\s+if\s+items\b/, since: '1.20.5', what: 'execute if items' },
  { re: /\bexecute\s+if\s+loaded\b/, since: '1.19.4', what: 'execute if loaded' },
  { re: /\bexecute\s+if\s+stopwatch\b/, since: '1.21.5', what: 'execute if stopwatch' },
  { re: /\bexecute\s+if\s+biome\b/, since: '1.19.4', what: 'execute if biome' },
  { re: /\bexecute\s+if\s+dimension\b/, since: '1.19', what: 'execute if dimension' },
  { re: /\bdata\s+modify\b/, since: '1.20.2', what: '/data modify' },
  { re: /\brandom\s+value\b/, since: '1.20.2', what: '/random' },
];

// 命令里能引用的原版标签白名单。引用不存在的标签会让 Brigadier 解析失败，
// 进而导致整个函数不加载 —— 而函数加载失败只写进日志、不进聊天栏，排查代价极高。
// 新用到原版标签时必须先确认它真的存在（查对应版本的 jar 里的 tags 目录），再加到这里。
const KNOWN_VANILLA_TAGS = new Set([
  'buttons', // 1.13 起一直存在，方块与物品两套注册表都有
  'mineable/axe',
  'mineable/pickaxe',
  'mineable/shovel',
  'mineable/hoe', // 1.17 起才有，引用处都带 required:false
]);

// /execute 的条件子命令白名单。写错名字（如 `if team`）是解析错误，
// 整行不执行、也不会有任何提示，只能靠这条校验兜住。
// 名单取自 wiki 的 /execute 语法树；跨 1.16–26.2 取并集，
// 新版本才有的几种（items / loaded / stopwatch）本项目没用，列上不影响旧版本
const EXECUTE_CONDITIONS = new Set([
  'biome',
  'block',
  'blocks',
  'data',
  'dimension',
  'entity',
  'function',
  'items',
  'loaded',
  'predicate',
  'score',
  'stopwatch',
]);

function validate(packDir, pack, spec) {
  const errors = [];
  const files = walk(packDir);
  const fileSet = new Set(files);
  const texts = new Map();
  const json = new Map();
  const readText = (file) => {
    if (!texts.has(file)) texts.set(file, readFileSync(file, 'utf8'));
    return texts.get(file);
  };

  for (const f of files) {
    const rel = relative(packDir, f).split(sep).join('/');
    if (f.endsWith('.json')) {
      let parsed = null;
      try {
        parsed = JSON.parse(readText(f));
        json.set(f, parsed);
      } catch (e) {
        errors.push(`JSON 非法 ${rel}：${e.message}`);
      }
      // 按钮交互有三种位置谓词格式：旧对象、1.20–26.2 条件数组、26.3 单谓词。
      // 1.20.5 起 item_used_on_block 仍存在，但不能替代 any_block_use 的空手交互语义。
      if (parsed && rel.includes('advancement')) {
        const isPlaced = /(?:^|\/)button_placed\.json$/.test(rel);
        const isUsed = /(?:^|\/)button_used(?:_legacy)?\.json$/.test(rel);
        const arrayOrSingle = versionAtLeast(pack.minVersion, '1.20');
        const expectsBlockFilter = isUsed || (isPlaced && arrayOrSingle);
        if (isUsed && /_legacy\.json$/.test(rel) === arrayOrSingle) {
          errors.push(`包 ${pack.id} 混入不适用的按压进度：${rel}`);
        }
        if (isPlaced || isUsed) {
          const criterion = parsed.criteria?.[isPlaced ? 'placed' : 'used'];
          const expectedTrigger = isPlaced ? 'placed_block' : versionAtLeast(pack.minVersion, '1.20.5') ? 'any_block_use' : 'item_used_on_block';
          if (criterion?.trigger !== `minecraft:${expectedTrigger}`) {
            errors.push(`按钮进度应使用 minecraft:${expectedTrigger}：${rel}`);
          }
          if (expectsBlockFilter && criterion?.conditions?.location === undefined) {
            errors.push(`进度缺少按钮位置条件：${rel}`);
          }
        }
        for (const [name, crit] of Object.entries(parsed.criteria ?? {})) {
          const loc = crit?.conditions?.location;
          if (loc === undefined) continue;
          const trigger =
            typeof crit.trigger === 'string'
              ? crit.trigger.replace(/^minecraft:/, '')
              : null;
          if (trigger === 'item_used_on_block' && versionAtLeast(pack.maxVersion, '1.20.5')) {
            errors.push(
              `进度触发器 item_used_on_block 自 1.20.5 起不能覆盖一般方块交互，于 ${rel} 的 ${name}`,
            );
          }
          if (trigger === 'any_block_use' && !versionAtLeast(pack.minVersion, '1.20.5')) {
            errors.push(
              `进度触发器 any_block_use 是 1.20.5 起才有的，本包下限 ${pack.minVersion} 用不了 于 ${rel} 的 ${name}`,
            );
          }
          if (versionAtLeast(pack.minVersion, '26.3')) {
            if (expectsBlockFilter) {
              const expectedTrigger = /button_placed\.json$/.test(rel) ? 'placed_block' : 'any_block_use';
              if (trigger !== expectedTrigger || loc?.type !== 'minecraft:match_block' ||
                  loc.blocks !== '#minecraft:buttons' || Object.hasOwn(loc, 'condition')) {
                errors.push(`26.3 按钮进度须使用 ${expectedTrigger} 和单一 match_block 按钮谓词，于 ${rel} 的 ${name}`);
              }
            } else if (!(typeof loc === 'string' || (typeof loc === 'object' && loc !== null &&
                !Array.isArray(loc) && typeof loc.type === 'string' && !Object.hasOwn(loc, 'condition')))) {
              errors.push(`26.3 位置条件须为带 type 的单一谓词或谓词 ID，于 ${rel} 的 ${name}`);
            }
            continue;
          }
          if (!Array.isArray(loc)) {
            // 裸对象的合法性只取决于「本包认不认 1.20 之前的写法」，与触发器无关。
            // 只有覆盖 1.19.4 及以前的包采用旧交互对象。
            // 反过来，裸对象出现在非 _legacy 的进度里就是漏改 —— 那种进度在 1.20+ 上
            // 结构不合法、整份作废，表现成「按下去毫无反应」。
            const isLegacyFile = /_legacy\.json$/.test(rel);
            if (!isLegacyFile) {
              errors.push(
                `进度条件 location 必须是谓词数组（1.20 起 location 收成数组；只有 *_legacy.json 才允许裸对象）于 ${rel} 的 ${name}`,
              );
              continue;
            }
            if (versionAtLeast(pack.minVersion, '1.20')) {
              errors.push(
                `包 ${pack.id} 的下限 ${pack.minVersion} 已在 1.20 之后，不再需要 *_legacy.json 于 ${rel}`,
              );
            }
            if (typeof loc !== 'object' || loc === null || loc.block?.tag !== 'minecraft:buttons') {
              errors.push(
                `旧版按压位置条件须使用 block.tag 筛选原版按钮：${rel} 的 ${name}`,
              );
            }
            continue;
          }
          if (!arrayOrSingle) {
            errors.push(`1.20 前的包不能使用数组位置条件：${rel} 的 ${name}`);
            continue;
          }
          if (expectsBlockFilter) {
            const key = versionAtLeast(pack.minVersion, '1.20.5') ? 'blocks' : 'tag';
            const id = key === 'blocks' ? '#minecraft:buttons' : 'minecraft:buttons';
            if (loc.length !== 1 || loc[0]?.condition !== 'minecraft:location_check' || loc[0]?.predicate?.block?.[key] !== id) {
              errors.push(`按钮进度须按版本使用 ${key} 筛选按钮：${rel} 的 ${name}`);
            }
          }
          for (const [i, entry] of loc.entries()) {
            if (typeof entry !== 'object' || entry === null || typeof entry.condition !== 'string') {
              errors.push(`进度条件 location[${i}] 缺少 condition 字段于 ${rel} 的 ${name}`);
            }
          }
        }
      }
      // 原版标签白名单对进度里的条件同样适用：进度里的标签写错不会让进度解析失败，
      // 只是条件永远不匹配，比命令那边更隐蔽
      if (parsed) checkVanillaTags(rel, JSON.stringify(parsed), errors, false);
    }
    const text = readText(f);
    const ph = text.match(/\{\{[A-Z0-9_]+\}\}/);
    if (ph) errors.push(`未替换的占位符 ${ph[0]} 于 ${rel}`);

    if (f.endsWith('.mcfunction')) {
      let lineNo = 0;
      for (const line of text.split('\n')) {
        lineNo++;
        if (line.trimStart().startsWith('#')) continue;
        const bad = findBadEscapes(line, pack.bookStyle === 'component-snbt');
        if (bad.length) {
          errors.push(`非法转义 ${[...new Set(bad)].join(' ')} 于 ${rel}:${lineNo}`);
        }
        // 语法类检查一律跑在剥离字符串字面量之后的文本上：
        // 文案里出现 if / unless / forceload 这类词不该被当成命令语法
        const code = stripStringLiterals(line);
        // 组件列表漏逗号会让整个函数不加载，且报错只进日志、不进聊天栏，
        // 排查代价极高（表现为「某个提示莫名其妙不发」），构建期直接拦下
        if (findMissingComma(code)) {
          errors.push(
            `组件列表漏了逗号（出现 }{ 相邻），整份函数会静默不加载 于 ${rel}:${lineNo}`,
          );
        }
        const depth = codeBraceDepth(code);
        const args = commandArgs(code, 'forceload');
        if (args.length > 0) {
          if (['remove', 'add', 'query'].includes(args[0])) {
            const rest = args.slice(1);
            const removeAll = args[0] === 'remove' && rest.length === 1 && rest[0] === 'all';
            const expected = args[0] === 'query' ? [0, 2] : [2, 4];
            if (!removeAll && !expected.includes(rest.length)) {
              errors.push(`forceload ${args[0]} 需要 ${expected.join(' 或 ')} 个坐标参数，这里有 ${rest.length} 个 于 ${rel}:${lineNo}`);
            }
            if (!removeAll && rest.some((a) => !COORD_RE.test(a))) {
              errors.push(`forceload 的参数里有不是坐标的：${rest.join(' ')} 于 ${rel}:${lineNo}`);
            }
          } else {
            errors.push(
              `forceload 只接受 add / remove / query（remove 可以带 all），这里是 ${args[0]} 于 ${rel}:${lineNo}`,
            );
          }
        }
        // 点击执行的命令必须带 / 前缀，否则客户端拒绝执行。
        // clickEvent 的键序与冒号后的空格都不固定（JSON 与 SNBT 两套写法并存），
        // 所以先切出对象片段再逐字段读，而不是把顺序写死进正则
        for (const obj of objectSlices(line)) {
          const fields = readStringFields(obj);
          const action = (fields.action ?? '').replace(/^minecraft:/, '');
          if (action !== 'run_command') continue;
          const cmd = fields.value ?? fields.command;
          if (typeof cmd !== 'string') continue;
          // 值本身一定以 / 开头，客户端才肯执行；行内可能多一层反斜杠转义
          if (!cmd.replace(/^\s+/, '').startsWith('/')) {
            errors.push(`clickEvent 命令缺少 / 前缀 于 ${rel}:${lineNo}`);
          }
        }
        // if score / unless score 的比较对象必须是分数持有者：写 `if score A obj < 2` 会整行解析失败
        if (/\b(?:if|unless) score \S+ \S+ *(?:<=|>=|<|>|=) *-?\d/.test(code)) {
          errors.push(`if score 不能直接和数字比较，要用 matches 区间 于 ${rel}:${lineNo}`);
        }
        // matches 形式只收「一个目标 + 一个记分板」：`if score @s ybih.win matches 3..`。
        // 多写一个记分板（顺手把比较形式的两个记分板也带上）是解析错误，
        // 后果与漏 execute 同级：整份函数静默不加载，只往日志写一行 Whilst parsing command。
        if (/\b(?:if|unless) score \S+ \S+ \S+ matches\b/.test(code)) {
          errors.push(`if score 的 matches 形式只收一个目标加一个记分板，多写了一个 于 ${rel}:${lineNo}`);
        }
        // /execute 的条件子命令只有固定那几个，写错名字整行都解析不了。
        // 尤其容易顺手写成 `if team` / `if gamemode` —— 没有这两种条件
        for (const m of code.matchAll(/\b(?:if|unless) ([a-z_]+)/g)) {
          if (!EXECUTE_CONDITIONS.has(m[1])) {
            errors.push(`/execute 没有 if/unless ${m[1]} 这种条件 于 ${rel}:${lineNo}`);
          }
        }
        // at / as / positioned / anchored 这些只是 /execute 的修饰子命令，单独一行
        // 写出来会被当成一条名叫 at（as、positioned…）的命令，整行解析失败。
        // 本条正是为了兜住 button/on_use_trace 那次事故：重构时把一行 execute 拆成
        // 单独的函数，末行漏掉了开头的 execute，只留下 `at @s anchored eyes run ...`。
        // 它让整个函数不加载，而函数加载失败只写进日志、不进聊天栏，
        // 进游戏显示为「按钮有动画有音效，但不加分也没有任何提示」，
        // 与「射线没锁到按钮」的表现一模一样，排查代价极高。构建期拦下最省事。
        // 这些词都没有同名命令，所以行首出现必然是漏了 execute
        const head = code.trimStart();
        const bareExec = head.match(/^(at|as|positioned|anchored|facing|rotated|align|in|on|store|run|if|unless)\s/);
        if (bareExec) {
          errors.push(
            `行首的 ${bareExec[1]} 是 /execute 的修饰子命令，缺少开头的 execute（整行会解析失败、整个函数不加载）于 ${rel}:${lineNo}`,
          );
        }
        // 方块状态里的 face/facing 拼写
        if (
          /\[face=[^,\]]+,/.test(code) &&
          !/face=(floor|ceiling|wall),facing=(north|south|east|west)/.test(code)
        ) {
          errors.push(`方块状态 face/facing 组合可疑 于 ${rel}:${lineNo}`);
        }
        // playsound 的音效 id 直接按名字查表，写错只会静默无声，只能靠白名单兜住
        const soundArgs = commandArgs(code, 'playsound');
        if (soundArgs.length > 0) {
          const id = (soundArgs[0] ?? '').replace(/^minecraft:/, '');
          if (!KNOWN_SOUND_IDS.has(id)) {
            errors.push(`playsound 引用了未登记的音效 ${soundArgs[0]} 于 ${rel}:${lineNo}`);
          }
        }
        // 粒子同理：通道名写错不会报错，只是什么都看不见
        const particleArgs = commandArgs(code, 'particle');
        if (particleArgs.length > 0) {
          const id = (particleArgs[0] ?? '').replace(/^minecraft:/, '');
          if (!KNOWN_PARTICLE_IDS.has(id)) {
            errors.push(`particle 引用了未登记的粒子 ${particleArgs[0]} 于 ${rel}:${lineNo}`);
          }
        }
        // 原版标签引用必须存在，否则整条命令连带整个函数都不加载
        checkVanillaTags(rel, code, errors, true, lineNo, depth);
        // 按版本才有的命令不能出现在低于其引入版本的包里。
        // 这一组留在原文上判定：它们的特征里带版本号 / 参数这类也是字符串形态的东西
        // （例如 limit 用的是记分板），剥掉字符串就会漏检，而句子里的散文命中时
        // 恰好只在低于版本门槛的包里有后果。
        for (const gate of VERSION_GATED) {
          if (gate.re.test(line) && !versionAtLeast(pack.minVersion, gate.since)) {
            errors.push(
              `${gate.what} 是 ${gate.since} 起才有的，本包下限 ${pack.minVersion} 用不了 于 ${rel}:${lineNo}`,
            );
          }
        }
      }
    }
  }

  // 收集已定义的函数
  const defined = new Set();
  for (const f of files) {
    const rel = relative(packDir, f).split(sep).join('/');
    const match = /^data\/ybih\/functions?\/(.+)\.mcfunction$/.exec(rel);
    if (match) defined.add(`ybih:${match[1]}`);
  }
  if (defined.size === 0) errors.push('该包没有任何函数文件');

  // 函数调用引用
  for (const f of files) {
    if (!f.endsWith('.mcfunction')) continue;
    const rel = relative(packDir, f).split(sep).join('/');
    const text = readText(f);
    for (const m of text.matchAll(/\bfunction\s+(ybih:[a-z0-9_/]+)/gi)) {
      if (!defined.has(m[1])) errors.push(`引用不存在的函数 ${m[1]} 于 ${rel}`);
    }
  }

  // 记分项：声明了就必须真有人用。`scoreboard objectives add` 是唯一会「静默积攒垃圾」的地方 ——
  // 多余的声明不报错、不影响加载，只是每份存档里白留一个空记分板，
  // 而且它会让人误以为某个状态存在（真踩过：超时欠账的位图其实挂在 ybih.config 上，
  // 却顺手声明了一个 ybih.owed，谁读这个记分项都会得到一个永远为空的结果）。
  // 反过来「用了没声明」更致命，那条命令每 tick 静默失败，所以两个方向都查
  {
    // 各函数根目录分别查重；跨越 1.21 的包会在单复数目录各放一份同名声明。
    const declared = new Map(); // `根目录|记分项` -> 声明处
    const rootOf = (rel) => (rel.includes('/functions/') ? 'functions' : 'function');
    for (const f of files) {
      if (!f.endsWith('.mcfunction')) continue;
      const rel = relative(packDir, f).split(sep).join('/');
      const text = readText(f);
      for (const m of text.matchAll(/^\s*scoreboard\s+objectives\s+add\s+(\S+)/gm)) {
        const key = `${rootOf(rel)}|${m[1]}`;
        if (declared.has(key)) {
          errors.push(
            `记分项重复声明 ${m[1]} 于 ${rel}（已在 ${declared.get(key)} 声明过）`,
          );
        } else {
          declared.set(key, rel);
        }
      }
    }
    // 被 set/add/remove/reset/enable/operation 或 if score 读到的记分项
    const used = new Set();
    for (const f of files) {
      if (!f.endsWith('.mcfunction')) continue;
      for (const raw of readText(f).split('\n')) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const w = line.match(
          /\bscoreboard\s+players\s+(?:set|add|remove|reset|enable|operation)\s+\S+\s+([A-Za-z0-9_.+-]+)/,
        );
        if (w) used.add(w[1]);
        for (const m of line.matchAll(/score\s+\S+\s+([A-Za-z0-9_.+-]+)\s+(?:matches|[<>=])/g)) {
          used.add(m[1]);
        }
      }
    }
    for (const [key, where] of declared) {
      const obj = key.slice(key.indexOf('|') + 1);
      if (!used.has(obj)) {
        errors.push(`记分项 ${obj} 只用 objectives add 声明过（${where}），全包没有任何命令读写它`);
      }
    }
  }

  // 点击通道的值必须有分派。按钮发出 `trigger ybih.trigger set N`，由
  // button/trigger_run 按 N 分派到具体函数 —— 那边漏一条，这个按钮点了就**毫无反应**，
  // 既不报错也不进日志，只能靠玩家发现「这个按钮没用」。
  // 反过来，分派了却没人发的值不算错（可能留给将来的入口），所以只查单向
  {
    const dispatcher = files.find((f) => f.endsWith(`button${sep}trigger_run.mcfunction`));
    if (!dispatcher) {
      errors.push('找不到 button/trigger_run.mcfunction，无法核对点击通道');
    } else {
      const dispText = readText(dispatcher);
      // 只收「真正调了函数」的那些分派行（`... run function ybih:...`）。
      // 单独的提示命令不算分派，避免宽区间掩盖缺失的处理命令。
      const ranges = [];
      for (const line of dispText.split(/\r?\n/)) {
        if (!/\brun\s+function\s+ybih:/.test(line)) continue;
        for (const m of line.matchAll(/ybih\.trigger\s+matches\s+(\d+)(?:\.\.(\d+))?/g)) {
          ranges.push([Number(m[1]), m[2] === undefined ? Number(m[1]) : Number(m[2])]);
        }
      }
      const covered = (v) => ranges.some(([lo, hi]) => v >= lo && v <= hi);
      const emitted = new Map(); // 值 → 发出它的文件
      for (const f of files) {
        if (!f.endsWith('.mcfunction')) continue;
        const rel = relative(packDir, f).split(sep).join('/');
        // 分派器自己不算「发出」，避免自我循环
        if (rel.endsWith('button/trigger_run.mcfunction')) continue;
        for (const m of readText(f).matchAll(/ybih\.trigger set (\d+)/g)) {
          const v = Number(m[1]);
          if (!emitted.has(v)) emitted.set(v, rel);
        }
      }
      for (const [v, rel] of [...emitted].sort((a, b) => a[0] - b[0])) {
        if (!covered(v)) {
          errors.push(
            `点击值 ${v} 有按钮在发它（${rel}），但 button/trigger_run 没有分派 —— 按了会毫无反应`,
          );
        }
      }
    }
  }

  // 进度奖励引用的函数。这类引用写错同样只写日志：运行时才报「未知函数」，
  // 表现成「进度触发了但什么也没发生」，比命令里写错更难查 —— 只查 .mcfunction
  // 会把这份引用整片漏掉
  for (const f of files) {
    if (!f.endsWith('.json')) continue;
    const rel = relative(packDir, f).split(sep).join('/');
    const parsed = json.get(f);
    const targets = [
      ['rewards.function', parsed?.rewards?.function],
      ['rewards.functions', parsed?.rewards?.functions],
    ];
    for (const [where, value] of targets) {
      // rewards.function 是单个字符串，rewards.functions 是字符串数组，两种都收
      for (const v of Array.isArray(value) ? value : [value]) {
        if (typeof v !== 'string' || !v.startsWith('ybih:')) continue;
        if (!defined.has(v)) errors.push(`${where} 引用了不存在的函数 ${v} 于 ${rel}`);
      }
    }
  }

  // 每种实际读取的目录只能含一条放置、一次按压回调。
  const useLegacy = !versionAtLeast(pack.minVersion, '1.20');
  for (const { path, reward, callback } of buttonAdvancements(pack, spec.functionDirs)) {
    const adv = join(packDir, path);
    if (!fileSet.has(adv)) errors.push(`缺少版本对应的按钮进度：${path}`);
    else if (json.has(adv) && json.get(adv)?.rewards?.function !== reward) {
      errors.push(`按钮进度 rewards.function 必须为 ${reward}：${path}`);
    }
    if (!fileSet.has(join(packDir, callback))) errors.push(`缺少版本对应的按钮回调：${callback}`);
  }
  for (const folder of spec.functionDirs) {
    if (fileSet.has(join(packDir, 'data/ybih', folder, 'button', `on_use${useLegacy ? '' : '_legacy'}.mcfunction`))) {
      errors.push(`包含不适用的按压回调：${folder}`);
    }
  }

  // 函数标签引用
  for (const tagName of ['load', 'tick']) {
    for (const folder of spec.functionDirs) {
      const tagRel = `data/minecraft/tags/${folder}/${tagName}.json`;
      const entryRel = `data/ybih/${folder}/${tagName}.mcfunction`;
      const entryPath = join(packDir, entryRel);
      if (!fileSet.has(entryPath) || !readText(entryPath).split('\n').some((line) => {
        const command = line.trim();
        return command && !command.startsWith('#');
      })) {
        errors.push(`缺少带命令的入口函数 ${entryRel}`);
      }
      const tagPath = join(packDir, tagRel);
      if (!fileSet.has(tagPath)) {
        errors.push(`缺少入口标签 ${tagRel}`);
        continue;
      }
      if (!json.has(tagPath)) continue; // JSON 非法已在通用校验报错
      const values = json.get(tagPath)?.values;
      if (!Array.isArray(values) || !values.includes(`ybih:${tagName}`)) {
        errors.push(`入口标签 ${tagRel} 未注册 ybih:${tagName}`);
        continue;
      }
      for (const v of values) {
        if (typeof v === 'string' && v.startsWith('ybih:') && !defined.has(v)) {
          errors.push(`函数标签 ${tagRel} 引用了不存在的函数 ${v}`);
        }
      }
    }
  }

  // 按钮清单自洽性：每个材质都要出现在按下分派与取消重放的生成结果里
  const readFunc = (rel) => {
    for (const prefix of ['data/ybih/function/', 'data/ybih/functions/']) {
      const p = join(packDir, ...(prefix + rel).split('/'));
      if (fileSet.has(p)) return readText(p);
    }
    return '';
  };
  for (const m of pack.materials) {
    const tag = MATERIAL_TO_TAG(m);
    // press_down / press_up 是分流后的两个方向，每种材质必须两边都在：
    // 少一边的后果是「按下去不判定」或「弹起后永远解不开闸门」，
    // 两种都只在实机才看得出来，所以在这里拦住
    for (const [file, label] of [
      ['button/press_down.mcfunction', 'press_down'],
      ['button/press_up.mcfunction', 'press_up'],
      ['button/protect_restore.mcfunction', 'protect_restore'],
      ['button/refund_pending.mcfunction', 'refund_pending'],
    ]) {
      if (!readFunc(file).includes(tag)) errors.push(`按钮 ${m} 未出现在 ${label} 中`);
    }
  }

  // 可放置白名单：引用了该包版本区间里还不存在的方块时，整个标签会加载失败，
  // 冒险模式下玩家一个按钮都放不下去，而构建期毫无提示 —— 必须在这里拦住。
  // 同时 1.16 / 1.16.1 不认 {"id":...,"required":false} 的对象条目，只接受字符串。
  for (const rel of ['tags/block/placeable_surfaces.json', 'tags/blocks/placeable_surfaces.json']) {
    const p = join(packDir, 'data/ybih', ...rel.split('/'));
    if (!json.has(p)) continue;
    for (const entry of json.get(p).values ?? []) {
      const isObject = typeof entry === 'object' && entry !== null;
      const id = isObject ? entry.id : entry;
      if (typeof id !== 'string') {
        errors.push(`白名单条目格式可疑：${JSON.stringify(entry)} 于 ${rel}`);
        continue;
      }
      if (!id.startsWith('#')) {
        const since = sinceOf(id);
        // 查不到 = 忘了登记。不能默认放行：生成过滤器用的是同一个默认值，
        // 两边同源就永远查不出来，1.17+ 的新方块会静默进到面向 1.16.2 的包 1 里
        if (since === null) {
          errors.push(
            `白名单里的方块 ${id} 不在 src/block_versions.mjs 的 BLOCK_SINCE 里，` +
              `请先登记它从哪个版本开始存在（${rel}）`,
          );
        } else if (!versionAtLeast(pack.minVersion, since)) {
          errors.push(
            `白名单引用了 ${pack.minVersion} 还不存在的方块 ${id}（${since} 起加入）于 ${rel}`,
          );
        }
      }
    }
  }

  // 地毯会在支撑缺失时立即掉落，而 fill 不会报错。核对大厅的基准层、铺设顺序和准入契约。
  const roomLines = readFunc('room/build.mcfunction').split('\n');
  const foundation = roomLines.findIndex((line) => /^fill ~-6 ~ ~-6 ~6 ~5 ~6 (?:minecraft:)?spruce_planks$/.test(line));
  const carpet = roomLines.findIndex((line) => /_carpet$/.test(line));
  if (foundation < 0 || carpet < 0 || foundation >= carpet) {
    errors.push('暖木休息站必须先铺基准层的实心地板，再在上一格铺地毯');
  }
  const lobbyGuard = `if block ~ ~1 ~ minecraft:${WAIT_ROOM_CARPET}`;
  if (!roomLines.includes(`fill ~-2 ~1 ~-1 ~2 ~1 ~1 minecraft:${WAIT_ROOM_CARPET}`) ||
      !readFunc('turn/gather.mcfunction').includes(lobbyGuard) ||
      !readFunc('room/reconcile_here.mcfunction').includes(lobbyGuard) ||
      !readFunc('room/enter.mcfunction').includes('run tp @s ~ ~1.0625 ~')) {
    errors.push('等待大厅的地毯、准入校验、重连校验与传送落点不一致');
  }

  // 分层清掉需要支撑的装饰，再拆支撑层；末层兼顾旧大厅的地基。
  const rmFills = readFunc('room/clear_blocks.mcfunction').split('\n')
    .filter((line) => /^fill /.test(line));
  const roomEnvelope = [
    'fill ~-7 ~2 ~-7 ~7 ~8 ~7 air',
    'fill ~-7 ~1 ~-7 ~7 ~1 ~7 air',
    'fill ~-7 ~ ~-7 ~7 ~ ~7 air',
    'fill ~-7 ~-1 ~-7 ~7 ~-1 ~7 air',
  ];
  if (rmFills.length !== roomEnvelope.length || rmFills.some((line, i) => line !== roomEnvelope[i])) {
    errors.push('等待大厅拆除范围或顺序异常：依次清上部、装饰层、基准层、旧地基');
  }
  const benches = readFunc('room/benches.mcfunction');
  const wantSeats = hasSeating(pack) ? SEAT_COUNT : 0;
  if (!readFunc('room/build.mcfunction').includes('align xyz positioned ~0.5 ~ ~0.5 run function ybih:room/benches') ||
      (benches.match(/^fill .* minecraft:spruce_stairs\[/gm) ?? []).length !== BENCHES.length ||
      (benches.match(/^summon minecraft:interaction\b/gm) ?? []).length !== wantSeats ||
      (benches.match(/^summon minecraft:armor_stand\b/gm) ?? []).length !== wantSeats ||
      (readFunc('tick.mcfunction').includes('run function ybih:room/seat_tick') !== hasSeating(pack)) ||
      (readFunc('tick.mcfunction').includes('run function ybih:room/seat_sweep') !== hasSeating(pack)) ||
      (readFunc('room/clear_blocks.mcfunction').includes('\nfunction ybih:room/seat_clear\n') !== hasSeating(pack))) {
    errors.push('等待大厅的楼梯排布、座位实体或版本分派不一致');
  }

  // Boss 栏进度条要覆盖 0–100 每一个整数档，缺档会让进度条卡住不动
  const barSteps = readFunc('game/bar_value.mcfunction')
    .split('\n')
    .filter((line) => line.includes('bossbar set ybih:timer value'));
  if (barSteps.length !== 101) {
    errors.push(`Boss 栏进度条应有 101 个档位，实际 ${barSteps.length} 个`);
  }
  for (let i = 0; i <= 100; i++) {
    if (!barSteps.some((line) => line.endsWith(`value ${i}`))) {
      errors.push(`Boss 栏进度条缺少 ${i} 档`);
    }
  }

  // 同一份档位生成探测与方位；仍核验调用路径及写入产物中的匹配值。
  if (!readFunc('game/hint_dir.mcfunction').split('\n').includes('function ybih:game/hint_dir_candidates')) {
    errors.push('game/hint_dir 未调用方位档位分派');
  }
  const hintDirTiers = [];
  for (const line of readFunc('game/hint_dir_candidates.mcfunction').split('\n')) {
    if (line.trimStart().startsWith('#')) continue;
    if (!line.includes('ybih:game/hint_dir_pick')) continue;
    const band = line.match(/#hint_band ybih\.config matches (\d+)(?=\s)/);
    const distance = line.match(/\bas @e\[[^\]]*\bdistance=\.\.(\d+)(?=[,\]])/);
    hintDirTiers.push([band ? Number(band[1]) : null, distance ? Number(distance[1]) : null]);
  }
  const wantTiers = [...HINT_RADII];
  const tiersSame =
    hintDirTiers.length === wantTiers.length &&
    hintDirTiers.every(([band, distance], i) => band === wantTiers[i] && distance === wantTiers[i]);
  if (!tiersSame) {
    errors.push(
      `game/hint_dir_candidates 的方位档位/距离 [${hintDirTiers.map(([band, distance]) => `${band ?? '缺失'}/${distance ?? '缺失'}`).join(', ')}] ` +
        `必须逐项匹配 HINT_RADII [${wantTiers.join(', ')}]`,
    );
  }

  return errors;
}

// ── 主流程 ───────────────────────────────────────────────────────

// 设置书自洽性：跳页链接要落在有效页面，页脚要落在最后一行，任何一行都不能折行
function validateBook() {
  const errors = [];
  const total = BOOK_PAGES.length;
  if (!HINT_RADII.includes(HINT_RANGE_DEFAULT)) {
    errors.push(`提示半径的默认档 ${HINT_RANGE_DEFAULT} 不在 HINT_RADII 档位表里`);
  }
  // 每条目录必须独占一行，页码、间距和标题共享同一跳页动作。
  const toc = BOOK_PAGES[0];
  const rows = pageContentRows(toc).slice(1);
  if (rows.length !== total - 1) errors.push('目录行数必须与第 2 页起的页面数一致');
  for (let p = 2; p <= total; p++) {
    const row = rows[p - 2];
    const expected = `${String(p).padStart(2, '0')}  ${BOOK_PAGES[p - 1].title}`;
    if (row?.length !== 1 || row[0].page !== p || row[0].text !== expected || !row[0].underlined) {
      errors.push(`目录缺少第 ${p} 页的完整跳转行「${expected}」`);
    }
  }
  errors.push(...validatePages(BOOK_PAGES, '设置书'));
  return errors;
}

// 逐页校验：行数、折行宽度、字符量和排版后的总行数。
function validatePages(pages, bookName) {
  const errors = [];
  const total = pages.length;
  pages.forEach((page, index) => {
    const where = `${bookName}第 ${index + 1} 页「${page.title}」`;
    for (const [i, item] of page.items.entries()) {
      if (item.page !== undefined && (item.page < 1 || item.page > total)) {
        errors.push(`${where}的「${item.label}」跳到不存在的第 ${item.page} 页`);
      }
      if (item.heading && i > 0 && page.items[i - 1].sameRow) {
        errors.push(`${where}的分组标题「${item.heading}」不能插入同行选项中`);
      }
    }
    const rows = pageContentRows(page);
    const limit = BOOK_LINES - 2;
    if (rows.length > limit) {
      errors.push(`${where}内容 ${rows.length} 行，最多只能放 ${limit} 行，页脚会被顶出页面`);
    }
    const lines = pageLines(page, index);
    lines.forEach((row, i) => {
      const width = row.reduce((sum, part) => sum + textWidth(part.text, part.bold), 0);
      if (width > BOOK_LINE_WIDTH) {
        errors.push(`${where}第 ${i + 1} 行宽约 ${width} 像素（上限 ${BOOK_LINE_WIDTH}）会折行：${row.map((part) => part.text).join('')}`);
      }
    });
    const chars = rows.reduce((sum, row) => sum + row.reduce((n, part) => n + part.text.length, 0) + 1, 0);
    if (chars > 250) {
      errors.push(`${where}共 ${chars} 个字符，接近单页字符上限，建议拆成两页`);
    }
    if (lines.length !== BOOK_LINES) {
      errors.push(`${where}排出来 ${lines.length} 行，页脚应在第 ${BOOK_LINES} 行`);
    }
    if (lines.some((row) => row.some(({ text, tip }) => /[\u3000\uFFFD]/u.test(text + (tip ?? ''))))) {
      errors.push(`${where}含全角空格或替代字符，原版字体可能显示异常`);
    }
  });
  return errors;
}

// ---- ZIP 打包（手写结构，不引第三方依赖）----

// ZIP 用 CRC-32 校验每个条目，Node 没有现成 API，这里查表实现
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

// 把目录打成 zip。条目路径相对目录本身，所以 pack.mcmeta 落在压缩包根部，
// 游戏才认得出这是数据包（多套一层目录就读不到）
// 目录条目必须"先于其内容"写入，否则解压器遇到 data/minecraft/xxx 时父目录还不存在
function zipDir(dir, zipPath) {
  const entries = [];
  const addDir = (abs, rel) => {
    const names = readdirSync(abs).sort();
    for (const name of names) {
      const full = join(abs, name);
      if (ordinaryEntry(full).isDirectory()) {
        const r = `${rel}${name}/`;
        entries.push({ name: r, data: null }); // 先记目录本身
        addDir(full, r); // 再递归其内容
      } else {
        const rawBytes = readFileSync(full);
        // ZIP 的 method 8 要的是裸 deflate 流；deflateSync 会加 zlib 头尾，解压器读不了。
        // crc 必须按**未压缩**原字节算，usize 也记的是原长度
        entries.push({
          name: `${rel}${name}`,
          data: deflateRawSync(rawBytes),
          usize: rawBytes.length,
          crc: crc32(rawBytes),
        });
      }
    }
  };
  addDir(dir, '');

  const chunks = [];
  const central = [];
  let offset = 0;

  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const isDir = e.data === null;
    const method = isDir ? 0 : 8;
    const comp = isDir ? Buffer.alloc(0) : e.data;
    const usize = isDir ? 0 : e.usize; // 未压缩长度
    const crc = isDir ? 0 : e.crc; // 未压缩数据的校验值
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // 解压所需版本
    local.writeUInt16LE(0x0800, 6); // bit 11：文件名按 UTF-8 解
    local.writeUInt16LE(method, 8); // 目录不压缩，普通文件用 Deflate
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18); // 压缩后大小
    local.writeUInt32LE(usize, 22); // 未压缩大小
    local.writeUInt16LE(nameBuf.length, 26);
    chunks.push(local, nameBuf, comp);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(usize, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);

    offset += local.length + nameBuf.length + comp.length;
  }

  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  writeFileSync(zipPath, Buffer.concat([...chunks, cdBuf, end]));
  return entries.length;
}

function artifactSpecs() {
  const seen = new Set();
  const version = /^\d+(?:\.\d+){1,2}$/;
  return PACKS.map((pack) => {
    if (!/^[a-z0-9][a-z0-9.-]*$/.test(pack.id) || seen.has(pack.id)) {
      throw new Error(`包标识无效或重复：${pack.id}`);
    }
    seen.add(pack.id);
    if (!version.test(pack.minVersion) || !version.test(pack.maxVersion) ||
        !versionAtLeast(pack.maxVersion, pack.minVersion)) {
      throw new Error(`包 ${pack.id} 的版本区间无效：${pack.minVersion} 至 ${pack.maxVersion}`);
    }
    const functionDirs = [
      ...(pack.pluralFunctions ? ['functions'] : []),
      ...(pack.singularFunctions ? ['function'] : []),
    ];
    if (functionDirs.length === 0) throw new Error(`包 ${pack.id} 没有配置函数目录`);
    const resources = [{ role: 'base', directory: '', advancements: buttonAdvancements(pack, functionDirs) }];
    if (pack.overlays) {
      const { legacy, modern, baseMaxVersion, modernBuild } = pack.overlays;
      if (typeof baseMaxVersion !== 'string' || !version.test(baseMaxVersion) ||
          !versionAtLeast(baseMaxVersion, pack.minVersion) || !versionAtLeast(pack.maxVersion, baseMaxVersion)) {
        throw new Error(`包 ${pack.id} 的覆盖层基础版本上限无效：${baseMaxVersion}`);
      }
      if (legacy.directory === modern.directory || [legacy, modern].some(({ directory }) =>
        typeof directory !== 'string' || !/^[a-z0-9_][a-z0-9_.-]*$/.test(directory) || directory === 'data')) {
        throw new Error(`包 ${pack.id} 的覆盖层目录无效或重复`);
      }
      resources.push({
        role: 'legacy', directory: legacy.directory,
        advancements: resources[0].advancements.filter(({ criterion }) => criterion === 'used'),
      }, {
        role: 'modern', directory: modern.directory,
        advancements: buttonAdvancements({ ...pack, ...modernBuild }, functionDirs),
        addedButtons: modernBuild.materials.filter((material) => !pack.materials.includes(material)).map(MATERIAL_TO_BLOCK),
      });
    }
    return {
      name: `${pack.id}.zip`, functionDirs, seating: hasSeating(pack),
      ...(pack.overlays ? { overlays: [pack.overlays.legacy, pack.overlays.modern] } : {}),
      metadata: pack.mcmeta, resources,
    };
  });
}

function buttonAdvancements(pack, functionDirs) {
  const useLegacy = !versionAtLeast(pack.minVersion, '1.20');
  const useName = useLegacy ? 'button_used_legacy' : 'button_used';
  const useTarget = useLegacy ? 'on_use_legacy' : 'on_use';
  const placed = pack.tokens.BUTTON_PLACED_CONDITIONS;
  const placedLocation = placed ? JSON.parse(`{${placed.slice(1)}}`).conditions.location : null;
  return functionDirs.flatMap((folder) => {
    const advancement = folder === 'function' ? 'advancement' : 'advancements';
    return [
      ['button_placed', 'placed', 'placed_block', 'on_place', placedLocation],
      [useName, 'used', useLegacy ? 'item_used_on_block' : pack.tokens.USE_TRIGGER, useTarget,
        useLegacy ? { block: { tag: 'minecraft:buttons' } } : JSON.parse(pack.tokens.BUTTON_USE_LOCATION)],
    ].map(([file, criterion, trigger, target, location]) => ({
      path: `data/ybih/${advancement}/${file}.json`, criterion, trigger: `minecraft:${trigger}`, location,
      reward: `ybih:button/${target}`, callback: `data/ybih/${folder}/button/${target}.mcfunction`,
    }));
  });
}

function addVersionOverlays(dir, modernDir, spec) {
  const legacy = spec.resources.find(({ role }) => role === 'legacy');
  const modern = spec.resources.find(({ role }) => role === 'modern');
  const metadataPath = join(dir, 'pack.mcmeta');
  const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
  metadata.overlays = { entries: spec.overlays };
  writeFileDeep(metadataPath, JSON.stringify(metadata, null, 2) + '\n');

  // 旧版读取 formats 即可；新版由 min_format/max_format 精确匹配。
  // 所有覆盖层都携带 formats，因为其中一个覆盖层面向旧格式（81 及以下）。
  for (const { path } of legacy.advancements) {
    writeFileDeep(join(dir, legacy.directory, path), readFileSync(join(dir, path), 'utf8'));
  }
  const baseFiles = new Set(walk(join(dir, 'data')).map((file) => relative(dir, file).split(sep).join('/')));
  let changed = 0;
  for (const file of walk(join(modernDir, 'data'))) {
    const rel = relative(modernDir, file).split(sep).join('/');
    baseFiles.delete(rel);
    const content = readFileSync(file, 'utf8');
    const base = join(dir, rel);
    if (!existsSync(base) || content !== readFileSync(base, 'utf8')) {
      writeFileDeep(join(dir, modern.directory, rel), content);
      changed++;
    }
  }
  if (baseFiles.size) throw new Error(`版本覆盖层不能移除基础资源：${[...baseFiles].join('、')}`);
  if (!changed || modern.advancements.some(({ path }) => !existsSync(join(dir, modern.directory, path)))) {
    throw new Error(`现代覆盖层 ${modern.directory} 没有完整替换按钮进度`);
  }
}

function buildAll(specs) {
  console.log('构建 ybih 数据包\n');
  const globalErrors = validateBook();
  if (globalErrors.length) throw new Error(`全局校验失败：\n${globalErrors.map((e) => `  - ${e}`).join('\n')}`);

  withBuildLock(ROOT, (lock) => {
    const sourceFiles = readSourceData();
    const stage = mkdtempSync(join(lock, 'stage-'));
    const work = join(stage, 'work');
    const next = join(stage, 'dist');
    mkdirSync(next);
    const allErrors = [];
    for (const [index, pack] of PACKS.entries()) {
      try {
        const basePack = pack.overlays ? { ...pack, id: `${pack.id}-base`, maxVersion: pack.overlays.baseMaxVersion } : pack;
        const dir = buildPack(basePack, work, sourceFiles);
        const errors = validate(dir, basePack, specs[index]);
        if (pack.overlays) {
          const modernPack = { ...pack, ...pack.overlays.modernBuild, id: `${pack.id}-modern` };
          const modernDir = buildPack(modernPack, work, sourceFiles);
          errors.push(...validate(modernDir, modernPack, specs[index]));
          if (errors.length === 0) addVersionOverlays(dir, modernDir, specs[index]);
        }
        if (errors.length) {
          allErrors.push(...errors.map((e) => `${pack.id}：${e}`));
          continue;
        }
        const zipName = specs[index].name;
        const zipPath = join(next, zipName);
        const files = walk(dir).length;
        const entries = zipDir(dir, zipPath);
        const kb = (statSync(zipPath).size / 1024).toFixed(0);
        console.log(`  ✓ 已暂存 ${zipName}（${files} 个文件 / ${entries} 条目 / ${kb} KB）`);
      } catch (error) {
        throw new Error(`${pack.id} 构建失败：${error.message}`, { cause: error });
      }
    }
    if (allErrors.length) throw new Error(`分包校验失败：\n${allErrors.map((e) => `  - ${e}`).join('\n')}`);
    publishBatch(lock, DIST, next);
  });
  console.log('\n构建完成，全部校验通过。');
  console.log('产物是 dist/ 下的 .zip，整个复制进存档的 datapacks/ 即可（不要解压）。');
}

try {
  const args = process.argv.slice(2);
  if (!args.length) buildAll(artifactSpecs());
  else if (args.length === 1 && args[0] === '--list-artifacts') console.log(JSON.stringify(artifactSpecs()));
  else if (args.length === 1 && args[0] === '--recover') console.log(recoverBuild(ROOT));
  else throw new Error('用法：node tools/build.mjs [--list-artifacts | --recover]');
} catch (error) {
  console.error(`构建失败：${error.message}`);
  process.exitCode = 1;
}
