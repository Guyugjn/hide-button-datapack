import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { BOOK_LINES, BOOK_PAGES, bookCommand, pageLines } from '../src/book.mjs';
import { BORDER_RADII, HINT_RADII, HINT_RANGE_DEFAULT, SETTING_FUNCS } from '../src/settings.mjs';

const fingerprint = (text) => createHash('sha256').update(text).digest('hex');

// 先按旧版 Brigadier 的单引号字符串规则读取每页，再按 JSON 读文本组件。
function readJsonPages(command) {
  const pagesPrefix = 'pages:[';
  const start = command.indexOf(pagesPrefix);
  assert.notEqual(start, -1);
  const quotedPage = /'((?:[^'\\\r\n]|\\['\\])*)'/y;
  const pages = [];
  quotedPage.lastIndex = start + pagesPrefix.length;
  while (true) {
    const match = quotedPage.exec(command);
    assert.ok(match, `不能读取第 ${pages.length + 1} 页的外层字符串`);
    pages.push(JSON.parse(match[1].replace(/\\(['\\])/g, '$1')));
    const separator = command[quotedPage.lastIndex];
    if (separator === ']') {
      assert.match(command.slice(quotedPage.lastIndex + 1), /^,title:/);
      return pages;
    }
    assert.equal(separator, ',');
    quotedPage.lastIndex++;
  }
}

test('三种版本现有书页命令逐字节一致', () => {
  const before = {
    legacy: '306b2952f658ada523aa556525089cc782f47b3bd8234620373a13aa3a130eda',
    'component-json': '8a8d61006c2f7226e99d59dcad6a07ed85450b6cad2be5a6c9456cd3a7507d94',
    'component-snbt': 'a69f08a016c3ad7f4870d0c27dc02ccee325f5b594a2436128e86f7b8238a40c',
  };
  for (const [bookStyle, expected] of Object.entries(before)) {
    assert.equal(fingerprint(bookCommand({ bookStyle })), expected, bookStyle);
  }
});

for (const bookStyle of ['legacy', 'component-json']) {
  test(`${bookStyle}：解码后保留十二页布局、页脚和全部点击命令`, () => {
    const pages = readJsonPages(bookCommand({ bookStyle }));
    assert.equal(pages.length, 12);
    for (const [index, components] of pages.entries()) {
      const rows = pageLines(BOOK_PAGES[index], index);
      const text = components.map((component) => component.text).join('');
      assert.equal(rows.length, BOOK_LINES);
      assert.deepEqual(text.split('\n'), [...rows.map((row) => row.map((part) => part.text).join('')), '']);
      const expectedClicks = rows.flat().flatMap(({ cmd, page }) => {
        if (cmd) return [{ action: 'run_command', value: `/${cmd}` }];
        if (page) return [{ action: 'change_page', value: String(page) }];
        return [];
      });
      assert.deepEqual(components.flatMap(({ clickEvent }) => clickEvent ? [clickEvent] : []), expectedClicks);
    }
  });

  test(`${bookStyle}：书页和悬停文字中的特殊字符经过两层解析无损还原`, () => {
    const oddText = 'O\'Brien 的 "路径" C:\\目录\\n\n第二行';
    const item = BOOK_PAGES[1].items[0];
    const original = { ...item };
    try {
      item.label = oddText;
      item.tip = oddText;
      const command = bookCommand({ bookStyle });
      assert.doesNotMatch(command, /[\r\n]/);
      const component = readJsonPages(command)[1].find(({ clickEvent }) => clickEvent?.value === `/${original.cmd}`);
      assert.ok(component);
      assert.equal(component.text, `${oddText}\n`);
      assert.deepEqual(component.hoverEvent, { action: 'show_text', contents: oddText });
    } finally {
      Object.assign(item, original);
    }
  });
}

test('共享档位保持原来的配置函数，且每档在书中恰有一个入口', () => {
  assert.equal(fingerprint(JSON.stringify(SETTING_FUNCS)), 'c0456a86ed563e108d71f6f314bc487a46c16e4855f6c8a6ca029f9d66b3149d');
  assert.equal(new Set(SETTING_FUNCS.map(({ name }) => name)).size, SETTING_FUNCS.length);
  const commands = BOOK_PAGES.flatMap((page) => page.items.map(({ cmd }) => cmd));
  for (const { name } of SETTING_FUNCS) {
    assert.equal(commands.filter((command) => command === `function ybih:config/${name}`).length, 1, name);
  }
  const values = (score) => SETTING_FUNCS.filter((option) => option.score === score).map(({ value }) => value);
  assert.deepEqual(values('#hint_range'), HINT_RADII);
  assert.ok(HINT_RADII.includes(HINT_RANGE_DEFAULT));
  assert.deepEqual(values('#border_r'), [...BORDER_RADII, 0]);
});
