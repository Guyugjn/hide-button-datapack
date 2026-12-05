// 书页选项和配置函数共用同一份设置档位。
// 选择器的 distance=..N 只接受字面量，探测与方位命令也按这些半径生成。
export const HINT_RADII = [5, 10, 15, 20, 30, 50];
export const HINT_RANGE_DEFAULT = 10;
export const BORDER_RADII = [20, 30, 40, 50, 60, 70, 80, 90, 100];

function tiers(prefix, score, values) {
  return values.map((value) => ({ name: `${prefix}${value}`, score, value }));
}

export const SETTING_OPTIONS = {
  prep: tiers('prep_', '#prep_time', [5, 10, 20, 30]),
  hide: tiers('hide_', '#hide_time', [20, 30, 45, 60, 90, 120]),
  search: tiers('search_', '#search_time', [180, 300, 450, 600, 900]),
  hint: tiers('hint_', '#hint_period', [15, 30, 60, 120]),
  hint_off: [{ name: 'hint_off', score: '#hint_period', value: 99999 }],
  hint_radius: tiers('hint_r', '#hint_range', HINT_RADII),
  show: tiers('show_', '#show_time', [5, 10, 15, 20]),
  rounds: tiers('rounds_', '#rounds', [1, 2, 3, 5, 8]),
  border_radius: tiers('border_r', '#border_r', BORDER_RADII),
  // 半径 0 表示沿用手动尺寸，选择后顺带显示手动命令的写法。
  border_manual: [{ name: 'border_manual', score: '#border_r', value: 0, after: 'function ybih:config/border_help' }],
};

export const SETTING_FUNCS = Object.values(SETTING_OPTIONS).flat();
