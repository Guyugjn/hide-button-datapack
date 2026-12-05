import { MAX_PLAYERS } from './game_rules.mjs';
import { MATERIAL_TO_BLOCK } from './manifest.mjs';

const bonusSlots = Array.from({ length: MAX_PLAYERS }, (_, i) => ({
  id: i + 1,
  key: `#bp${String(i + 1).padStart(2, '0')}`,
}));

export function genPressButtonsTag(pack) {
  return JSON.stringify({ replace: true, values: pack.materials.map(MATERIAL_TO_BLOCK) }, null, 2) + '\n';
}

export function genPressScan() {
  return [
    '# ybih:button/press_scan —— 未按下且未点亮的按钮只查方块标签；认领和释放仍核对原材质。',
    'execute unless entity @s[tag=ybih_pressed] if block ~ ~ ~ #ybih:press_buttons[powered=true] run function ybih:button/press_down',
    'execute if entity @s[tag=ybih_pressed] run function ybih:button/press_up',
    '',
  ].join('\n');
}

export function genBonusReset() {
  return [
    '# ybih:game/bonus_reset —— 作废本局离线保底余额，保留跨局递增的账本修订。',
    'scoreboard players add #bp_rev ybih.config 0',
    'scoreboard players set #bp_sum ybih.config 0',
    'scoreboard players set #bp_era ybih.config -1',
    ...bonusSlots.map(({ key }) => `scoreboard players set ${key} ybih.config 0`),
    '',
  ].join('\n');
}

export function genBonusEnqueue() {
  const valid = `if score #bonus_owner ybih.config matches 1..${MAX_PLAYERS}`;
  return [
    '# ybih:game/bonus_enqueue —— 按本局编号累计离线保底，成功入账才推进修订。',
    ...bonusSlots.map(({ id, key }) => `execute if score #bonus_owner ybih.config matches ${id} run scoreboard players operation ${key} ybih.config += #bonus_credit ybih.config`),
    `execute ${valid} run scoreboard players operation #bp_sum ybih.config += #bonus_credit ybih.config`,
    `execute ${valid} run scoreboard players add #bp_rev ybih.config 1`,
    '# 回绕前清掉全部看过的修订，避免离线玩家回来时命中历史值。',
    `execute ${valid} if score #bp_rev ybih.config matches 2147483647 run scoreboard players reset * ybih.bp_seen`,
    `execute ${valid} if score #bp_rev ybih.config matches 2147483647 run scoreboard players set #bp_rev ybih.config 0`,
    '',
  ].join('\n');
}

export function genBonusSettle() {
  return [
    '# ybih:player/bonus_settle —— 向本局重连的玩家补发离线保底；本修订无欠款也记为已核对。',
    'scoreboard players set #bp_due ybih.config 0',
    ...bonusSlots.map(({ id, key }) => `execute if score @s ybih.id matches ${id} run scoreboard players operation #bp_due ybih.config = ${key} ybih.config`),
    'execute if score #bp_due ybih.config matches 1.. run scoreboard players operation @s ybih.score += #bp_due ybih.config',
    'execute if score #bp_due ybih.config matches 1.. run tellraw @s {{TXT_S}}离线期间的保底分已补发{{TXT_M}}gold{{TXT_E}}',
    'execute if score #bp_due ybih.config matches 1.. run scoreboard players operation #bp_sum ybih.config -= #bp_due ybih.config',
    ...bonusSlots.map(({ id, key }) => `execute if score @s ybih.id matches ${id} if score #bp_due ybih.config matches 1.. run scoreboard players set ${key} ybih.config 0`),
    'scoreboard players operation @s ybih.bp_seen = #bp_rev ybih.config',
    '',
  ].join('\n');
}

export const RUNTIME_PERFORMANCE_GENERATORS = {
  'data/ybih/function/button/press_scan.mcfunction': genPressScan,
  'data/ybih/function/game/bonus_reset.mcfunction': genBonusReset,
  'data/ybih/function/game/bonus_enqueue.mcfunction': genBonusEnqueue,
  'data/ybih/function/player/bonus_settle.mcfunction': genBonusSettle,
  'data/ybih/tags/block/press_buttons.json': genPressButtonsTag,
};
