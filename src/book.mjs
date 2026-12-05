// ybih 管理员设置书：文案与排版
// 排版模型：一页固定 BOOK_LINES 行，行数不足时用空行补齐，页脚永远落在最后一行
// 各版本共用同一份文案，只有文本组件的写法不同（JSON / SNBT）

import { SETTING_OPTIONS } from './settings.mjs';

export { BORDER_RADII, HINT_RADII, HINT_RANGE_DEFAULT } from './settings.mjs';

export const BOOK_TITLE = '按钮游戏设置';
export const BOOK_AUTHOR = 'ybih';

// 一页显示多少行：书页文字区高 128 像素、行距 9 像素，128 / 9 = 14 行
export const BOOK_LINES = 14;

// 单行宽度上限（像素估算值）。书页文字区宽 114 像素，
// 这里留出余量：任何一行超过这个值就会折行，把页脚顶下去
export const BOOK_LINE_WIDTH = 100;

const COLUMN_GAP = '   ';

// 估算一行文字占多少像素：半角字符约 6 像素，全角字符 9 像素，空格 4 像素
export function textWidth(text, bold = false) {
  let width = 0;
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    if (ch === ' ') width += 4;
    else if (code < 0x2000) width += 6;
    else width += 9;
    if (bold) width += 1;
  }
  return width;
}

function settingItem({ name }, fields) {
  return { ...fields, cmd: `function ybih:config/${name}` };
}

// 档位取自配置目录；该组的文字、列数和标题只由书页决定。
function tierItems(options, { unit = '秒', columns = 2, tip, heading }) {
  return options.map((option, i) => settingItem(option, {
    label: unit ? `${option.value} ${unit}` : String(option.value),
    tip: typeof tip === 'function' ? tip(option.value) : tip,
    ...(i === 0 && heading ? { heading } : {}),
    sameRow: (i + 1) % columns !== 0 && i + 1 < options.length,
  }));
}

// 设置项：label 是书上的文字，cmd 或 page 决定点击后做什么。
const settingsPages = [
  {
    title: '开局操作',
    note: '先设好集合点',
    items: [
      { label: '查看当前设置', cmd: 'function ybih:config/notify', color: 'dark_purple', tip: '在聊天栏列出当前全部设置' },
      { label: '开始游戏', cmd: 'function ybih:start', color: 'dark_green', bold: true, tip: '集合点没设好会提示并拒绝开局' },
      { label: '中止当前对局', cmd: 'function ybih:stop', color: 'dark_red', bold: true, tip: '立刻结束本局，不结算、不播报排名' },
      { label: '重置全部数据', cmd: 'function ybih:reset', color: 'dark_red', bold: true, tip: '清空分数与按钮，保留设置和集合点' },
    ],
  },
  {
    title: '游戏模式',
    note: '对局中不能切换',
    lines: ['经典：每人各藏一个', '轮流：每轮只有一人藏'],
    items: [
      { label: '切到经典模式', cmd: 'function ybih:config/mode_1', color: 'dark_purple', tip: '每人各藏一个按钮，藏完一起找，按到别人的按钮得分' },
      { label: '切到轮流模式', cmd: 'function ybih:config/mode_2', color: 'dark_purple', tip: '每轮只有一人藏，其余人抢着按；按钮的分谁先按谁分高' },
    ],
  },
  {
    title: '放置确认',
    lines: ['开启：在聊天栏确认', '关闭：放下即生效', '超时扣 1 分'],
    items: [
      { label: '开启确认', cmd: 'function ybih:config/confirm_on', color: 'dark_green', tip: '放下后在聊天栏点【确认】才生效，点【取消重放】可以收回重放' },
      { label: '关闭确认', cmd: 'function ybih:config/confirm_off', color: 'dark_red', tip: '放下立刻生效，不再弹确认；藏匿超时照样扣 1 分' },
    ],
  },
  {
    title: '集合点与边界',
    note: '边长是半径的两倍',
    items: [
      { label: '集合点设在我脚下', cmd: 'function ybih:config/set_center_here', color: 'dark_purple', tip: '开局与搜寻阶段大家集合的位置；高空等待室建在它正上方' },
      { label: '边界开', cmd: 'function ybih:config/border_on', color: 'dark_green', tip: '开关只记设置，开局时才真正出现这圈边界', sameRow: true },
      { label: '边界关', cmd: 'function ybih:config/border_off', color: 'dark_red', tip: '立刻撤掉边界，恢复到没有边界的原版状态' },
      ...tierItems(SETTING_OPTIONS.border_radius, {
        unit: '', columns: 3, heading: '边界半径（格）',
        tip: (r) => `开局时按半径 ${r} 生效（边界边长 ${r * 2}）`,
      }),
      settingItem(SETTING_OPTIONS.border_manual[0], { label: '跟随手动', tip: '开局不重设尺寸，沿用你自己敲的 /worldborder set；点它会顺带列出手动命令写法' }),
    ],
  },
  {
    title: '准备时长',
    note: '开局后的准备时间',
    items: tierItems(SETTING_OPTIONS.prep, { tip: '准备阶段时长：点开始游戏到进入藏匿阶段' }),
  },
  {
    title: '藏匿时限',
    note: '超时没藏好扣 1 分',
    items: tierItems(SETTING_OPTIONS.hide, { tip: '从拿到按钮到确认藏好的时间上限' }),
  },
  {
    title: '搜寻时限',
    lines: ['在线玩家领完就结束', '否则走满倒计时'],
    items: tierItems(SETTING_OPTIONS.search, { tip: '搜寻阶段时长上限：在线玩家领完就提前结束，否则走满倒计时' }),
  },
  {
    title: '冷热提示',
    note: '末段更密，并报方位',
    items: [
      ...tierItems(SETTING_OPTIONS.hint, { heading: '提示间隔', tip: '每隔多久提示一次最近的别人的按钮在多远' }),
      ...tierItems(SETTING_OPTIONS.hint_radius, { unit: '格', heading: '探测半径', tip: '探测半径：别人的按钮要在这个半径内才会被提示' }),
      settingItem(SETTING_OPTIONS.hint_off[0], { label: '关闭提示', color: 'dark_red', tip: '关掉冷热提示，完全靠自己找；半径设置会留着，下次开回来还是它' }),
    ],
  },
  {
    title: '轮末围观',
    note: '在线参赛者全票可跳过',
    items: [
      { label: '围观开', cmd: 'function ybih:config/showcase_on', color: 'dark_green', tip: '轮末依次展示每个藏过的按钮', sameRow: true },
      { label: '围观关', cmd: 'function ybih:config/showcase_off', color: 'dark_red', tip: '轮末直接结算，不做传送展示' },
      ...tierItems(SETTING_OPTIONS.show, { heading: '单个按钮展示时长', tip: (seconds) => `每个按钮展示 ${seconds} 秒` }),
    ],
  },
  {
    title: '轮数与周期',
    lines: ['经典：选总轮数', '轮流：选总周期数', '每周期全员各藏一次'],
    items: tierItems(SETTING_OPTIONS.rounds, { unit: '轮', tip: '一局打几轮；轮流模式下这里填周期数，总轮数 = 周期数 × 人数' }),
  },
  {
    title: '规则与计分',
    lines: [
      '初始分：人数 - 1',
      '每人只领每个按钮一次',
      '先按多得，最低 1 分',
      '在线玩家领完即结束',
      '',
      '无人找到：物主得初始分',
      '末段才找到：得半份',
      '半份最低 1 分',
      '同分比找到次数与先后',
    ],
    items: [],
  },
];

export const BOOK_PAGES = [
  {
    title: '设置目录',
    items: settingsPages.map(({ title }, i) => {
      const page = i + 2;
      return { label: `${String(page).padStart(2, '0')}  ${title}`, page };
    }),
  },
  ...settingsPages,
];

// 把一页排成若干行；每行是若干个片段，空数组表示一个空行
//
// 配色约定 —— 书页是浅米黄底，十六色里只有深色系读得清，亮色一律发虚，所以只用这五个：
//   dark_red    页标题（朱批感，纸面上最跳）与关闭、危险操作
//   black       正文与普通设置项，写成墨色最像书
//   dark_green  开启 / 启动
//   dark_purple 查看、切换、定位这类动作，以及页脚的目录链接
//   dark_gray   分组标题、提示、页脚这些辅助信息
//
// 样式约定：可点项一律加下划线 —— 书页上没有按钮外观，下划线是「这一行能点」最直接的信号；
// 加粗用于页标题以及开局、中止、重置三个关键动作。
export function pageContentRows(page) {
  const rows = [];
  rows.push([{ text: page.title, color: 'dark_red', bold: true }]);
  if (page.note) rows.push([{ text: page.note, color: 'dark_gray' }]);

  const desc = page.lines ?? [];
  if (desc.length > 0 && page.items.length === 0) rows.push([]);
  for (const text of desc) rows.push(text ? [{ text, color: 'black' }] : []);
  if ((page.note || desc.length > 0) && page.items.length > 0) rows.push([]);

  let row = [];
  for (const item of page.items) {
    if (item.heading) rows.push([{ text: item.heading, color: 'dark_gray', bold: true }]);
    row.push({
      text: item.label,
      color: item.color ?? 'black',
      bold: item.bold,
      underlined: true,
      cmd: item.cmd,
      page: item.page,
      tip: item.tip,
    });
    if (item.sameRow) row.push({ text: COLUMN_GAP });
    else {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);
  return rows;
}

// 整页行数：内容 + 补足的空行 + 空行 + 页脚，页脚固定在第 BOOK_LINES 行
// 内容已经超出页面时不再补行（页脚会被顶下去，构建校验会直接报错）
export function pageLines(page, index) {
  const out = pageContentRows(page);
  const limit = BOOK_LINES - 2;
  if (out.length > limit) return out;
  while (out.length < limit) out.push([]);
  out.push([]);
  out.push(footerRow(index));
  return out;
}

function footerRow(index) {
  if (index === 0) return [{ text: '点击条目跳页', color: 'dark_gray' }];
  return [{ text: '返回目录', color: 'dark_purple', underlined: true, page: 1, tip: '回到目录页' }];
}

// JSON 文本组件（1.21.4 及以前）：真实换行交由 JSON.stringify 编码。
function pageToJson(rows) {
  const parts = [];
  rows.forEach((row) => {
    if (row.length === 0) {
      parts.push({ text: '\n' });
      return;
    }
    row.forEach((part, i) => {
      const o = { text: i === row.length - 1 ? `${part.text}\n` : part.text };
      if (part.color) o.color = part.color;
      if (part.bold) o.bold = true;
      if (part.italic) o.italic = true;
      if (part.underlined) o.underlined = true;
      if (part.cmd) o.clickEvent = { action: 'run_command', value: `/${part.cmd}` };
      if (part.page) o.clickEvent = { action: 'change_page', value: String(part.page) };
      if (part.tip) o.hoverEvent = { action: 'show_text', contents: part.tip };
      parts.push(o);
    });
  });
  return JSON.stringify(parts);
}

// 旧版 SNBT 的单引号字符串只对反斜杠和定界单引号转义。
function quoteString(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

// 1.21.5 起 SNBT 字符串可以直接用 \n 表示真实换行。
function snbtQuote(value) {
  return quoteString(value).replace(/\n/g, '\\n');
}

// SNBT 内联组件（1.21.5 起）：书页本身就是文本组件，跳页页号是整数，
// 悬停文字用 hover_event 的 value 字段
function pageToSnbt(rows) {
  const parts = [];
  rows.forEach((row) => {
    if (row.length === 0) {
      parts.push(`{text:${snbtQuote('\n')}}`);
      return;
    }
    row.forEach((part, i) => {
      const text = i === row.length - 1 ? `${part.text}\n` : part.text;
      let s = `{text:${snbtQuote(text)}`;
      if (part.color) s += `,color:${snbtQuote(part.color)}`;
      if (part.bold) s += ',bold:true';
      if (part.italic) s += ',italic:true';
      if (part.underlined) s += ',underlined:true';
      if (part.cmd) s += `,click_event:{action:${snbtQuote('run_command')},command:${snbtQuote('/' + part.cmd)}}`;
      if (part.page) s += `,click_event:{action:${snbtQuote('change_page')},page:${part.page}}`;
      if (part.tip) s += `,hover_event:{action:${snbtQuote('show_text')},value:${snbtQuote(part.tip)}}`;
      parts.push(s + '}');
    });
  });
  return '[' + parts.join(',') + ']';
}

// 生成 give 一本书的命令
// 1.21.4 及以前：书页是「装着 JSON 的字符串」，所以整页要用单引号包起来
// 1.21.5 起：书页本身就是文本组件，直接用组件列表，不再套字符串
function bookCommandFrom(pack, title, author, pages) {
  const titleField = `"${title}"`;
  const rows = pages.map((page, index) => pageLines(page, index));
  if (pack.bookStyle === 'component-snbt') {
    const pageList = rows.map((r) => pageToSnbt(r)).join(',');
    return `give @s minecraft:written_book[minecraft:written_book_content={pages:[${pageList}],title:${titleField},author:"${author}"}]`;
  }
  const pageList = rows.map((r) => quoteString(pageToJson(r))).join(',');
  if (pack.bookStyle === 'legacy') {
    return `give @s minecraft:written_book{pages:[${pageList}],title:${titleField},author:"${author}"}`;
  }
  return `give @s minecraft:written_book[minecraft:written_book_content={pages:[${pageList}],title:${titleField},author:"${author}"}]`;
}

export function bookCommand(pack) {
  return bookCommandFrom(pack, BOOK_TITLE, BOOK_AUTHOR, BOOK_PAGES);
}
