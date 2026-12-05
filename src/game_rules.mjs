// 参赛编号共用一个上限；位宽约束还要容纳取模用的 2^id。
export const MAX_PLAYERS = 30;
const MAX_SCOREBOARD_BITS = 30;
if (!Number.isInteger(MAX_PLAYERS) || MAX_PLAYERS < 1 || MAX_PLAYERS > MAX_SCOREBOARD_BITS) {
  throw new Error(`参赛上限必须是 1 至 ${MAX_SCOREBOARD_BITS} 的整数`);
}

// 物品身份只用于本包清理；不靠材质或 CanPlaceOn 推定归属。
export const BUTTON_ITEM_MARKER = '{ybih_button:1b}';
