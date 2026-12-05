/**
 * 星链 Link 前端核心逻辑单元测试（Jest）
 *
 * 与 03-单测/core.test.js 同源，只是把 runner 从 node:test 换成 Jest，
 * 断言仍用 node:assert，保证迁移前后用例完全一致。
 *
 * 运行：npx jest
 * 覆盖率：npx jest --coverage
 */
const assert = require('node:assert');
const core = require('./core.js');

/* ---------------- 热度分 ---------------- */

test('热度分：下载 1 分、收藏 2 分', () => {
  assert.strictEqual(core.hotScore({ downloads: 38, favorites: 9 }), 56);
  assert.strictEqual(core.hotScore({ downloads: 0, favorites: 0 }), 0);
});

test('热度分：缺字段按 0 处理，不抛错', () => {
  assert.strictEqual(core.hotScore({}), 0);
  assert.strictEqual(core.hotScore(null), 0);
  assert.strictEqual(core.hotScore({ downloads: '12' }), 12);
});

test('热度分：收藏权重是下载的两倍', () => {
  const a = core.hotScore({ downloads: 10, favorites: 0 });
  const b = core.hotScore({ downloads: 0, favorites: 5 });
  assert.strictEqual(a, b, '10 次下载应等于 5 次收藏');
});

test('取前 n 条：按热度降序，不改原数组', () => {
  const docs = [
    { t: 'A', downloads: 1, favorites: 0 },
    { t: 'B', downloads: 5, favorites: 3 },
    { t: 'C', downloads: 3, favorites: 0 },
  ];
  const before = docs.map((d) => d.t).join('');
  const top = core.topByHot(docs, 2);
  assert.deepStrictEqual(top.map((d) => d.t), ['B', 'C']);
  assert.strictEqual(docs.map((d) => d.t).join(''), before, '原数组顺序不能被改');
});

/* ---------------- 筛选 ---------------- */

const DOCS = [
  { t: '第2章 进程的描述与控制', n: 'ch2.pptx', d: '进程状态、PCB', c: 'os', tp: 'os-proc', g: '课件', kp: ['进程五状态', 'PCB 与上下文'] },
  { t: 'Shell 编程作业', n: 'shell.docx', d: '脚本练习', c: 'os', tp: 'os-shell', g: '作业', kp: ['变量与位置参数'] },
  { t: '第1章 软件测试基础', n: 'ch1.pptx', d: '测试原则', c: 'test', tp: 'test-base', g: '课件', kp: ['测试原则'] },
];

test('筛选：按课程', () => {
  assert.strictEqual(core.filterDocs(DOCS, { c: 'os' }).length, 2);
  assert.strictEqual(core.filterDocs(DOCS, { c: 'test' }).length, 1);
});

test('筛选：按专题', () => {
  assert.strictEqual(core.filterDocs(DOCS, { tp: 'os-proc' }).length, 1);
});

test('筛选：按用途', () => {
  assert.strictEqual(core.filterDocs(DOCS, { g: '课件' }).length, 2);
});

test('筛选：关键词命中标题、文件名、描述、知识点', () => {
  assert.strictEqual(core.filterDocs(DOCS, { kw: '进程' }).length, 1);
  assert.strictEqual(core.filterDocs(DOCS, { kw: 'shell' }).length, 1, '文件名小写也要命中');
  assert.strictEqual(core.filterDocs(DOCS, { kw: 'PCB' }).length, 1, '知识点也要能搜到');
  assert.strictEqual(core.filterDocs(DOCS, { kw: '不存在的词' }).length, 0);
});

test('筛选：多条件叠加，空关键字不算条件', () => {
  assert.strictEqual(core.filterDocs(DOCS, { c: 'os', g: '课件' }).length, 1);
  assert.strictEqual(core.filterDocs(DOCS, { c: 'os', kw: '  ' }).length, 2, '空白关键字应忽略');
});

/* ---------------- 排序 ---------------- */

test('排序：按标题拼音，按体积降序，按类型', () => {
  const docs = [
    { t: 'B 章', z: 2, k: 'pptx' },
    { t: 'A 章', z: 9, k: 'pdf' },
    { t: 'C 章', z: 5, k: 'docx' },
  ];
  assert.deepStrictEqual(core.sortDocs(docs, 'size').map((d) => d.z), [9, 5, 2]);
  assert.deepStrictEqual(core.sortDocs(docs, 'kind').map((d) => d.k), ['docx', 'pdf', 'pptx']);
  assert.strictEqual(core.sortDocs(docs, 'name')[0].t, 'A 章');
});

test('排序：def 保持原序，且不修改入参', () => {
  const docs = [{ t: 'B' }, { t: 'A' }];
  const out = core.sortDocs(docs, 'def');
  assert.deepStrictEqual(out.map((d) => d.t), ['B', 'A']);
  assert.notStrictEqual(out, docs, '应返回新数组');
});

/* ---------------- 相对时间 ---------------- */

test('相对时间：刚刚 / 分钟 / 小时 / 天', () => {
  const now = new Date('2026-12-03T12:00:00Z').getTime();
  assert.strictEqual(core.fmtRelative('2026-12-03T11:59:30Z', now), '刚刚');
  assert.strictEqual(core.fmtRelative('2026-12-03T11:30:00Z', now), '30 分钟前');
  assert.strictEqual(core.fmtRelative('2026-12-03T09:00:00Z', now), '3 小时前');
  assert.strictEqual(core.fmtRelative('2026-12-01T12:00:00Z', now), '2 天前');
});

test('相对时间：超过一周显示日期，空值与非法值返回空串', () => {
  const now = new Date('2026-12-03T12:00:00Z').getTime();
  assert.match(core.fmtRelative('2026-10-01T12:00:00Z', now), /^\d{4}\.\d{2}\.\d{2}$/);
  assert.strictEqual(core.fmtRelative('', now), '');
  assert.strictEqual(core.fmtRelative('不是日期', now), '');
});

/* ---------------- 环形布局 ---------------- */

test('环形布局：第一个节点在正上方，其余均匀分布', () => {
  const pts = core.ringLayout(4, 100, 200, 200);
  assert.strictEqual(pts.length, 4);
  assert.ok(Math.abs(pts[0].x - 200) < 1e-6, '第一个点 x 应在圆心');
  assert.ok(Math.abs(pts[0].y - 100) < 1e-6, '第一个点 y 应在圆心上方 r 处');
  assert.ok(Math.abs(pts[1].x - 300) < 1e-6, '第二个点应在正右');
  assert.ok(Math.abs(pts[1].y - 200) < 1e-6);
});

test('环形布局：0 个与负数不出点，1 个点仍在正上方', () => {
  assert.strictEqual(core.ringLayout(0, 100, 0, 0).length, 0);
  assert.strictEqual(core.ringLayout(-3, 100, 0, 0).length, 0);
  const one = core.ringLayout(1, 80, 50, 50);
  assert.strictEqual(one.length, 1);
  assert.ok(Math.abs(one[0].y - (50 - 80)) < 1e-6);
});

/* ---------------- 中文折行 ---------------- */

test('折行：按字数切分，超长加省略号', () => {
  assert.deepStrictEqual(core.wrapCn('一二三四五六七八', 4, 2), ['一二三四', '五六七八']);
  const cut = core.wrapCn('一二三四五六七八九', 4, 2);
  assert.strictEqual(cut.length, 2);
  assert.ok(cut[1].endsWith('…'));
});

test('折行：空值返回占位符', () => {
  assert.deepStrictEqual(core.wrapCn('', 4, 2), ['—']);
  assert.deepStrictEqual(core.wrapCn(null, 4, 2), ['—']);
});

/* ---------------- 留言筛选 ---------------- */

const BOARD = [
  { author: '张三', status: 'PENDING', likes: 3, created_at: '2026-12-01T10:00:00Z' },
  { author: '李四', status: 'SOLVED', likes: 9, created_at: '2026-12-02T10:00:00Z' },
  { author: '张三', status: 'SOLVED', likes: 1, created_at: '2026-12-03T10:00:00Z' },
];

test('留言：按状态筛选', () => {
  assert.strictEqual(core.filterBoard(BOARD, { status: 'SOLVED' }).length, 2);
  assert.strictEqual(core.filterBoard(BOARD, { status: 'PENDING' }).length, 1);
  assert.strictEqual(core.filterBoard(BOARD, { status: 'ALL' }).length, 3);
});

test('留言：只看我的', () => {
  const mine = core.filterBoard(BOARD, { scope: 'mine', author: '张三' });
  assert.strictEqual(mine.length, 2);
  assert.strictEqual(core.filterBoard(BOARD, { scope: 'mine', author: '王五' }).length, 0);
});

test('留言：最新按时间倒序，最热按点赞倒序', () => {
  assert.strictEqual(core.filterBoard(BOARD, { sort: 'new' })[0].author, '张三');
  assert.strictEqual(core.filterBoard(BOARD, { sort: 'new' })[0].likes, 1, '最新那条点赞最少');
  assert.strictEqual(core.filterBoard(BOARD, { sort: 'hot' })[0].likes, 9);
});

/* ---------------- 缓存键 ---------------- */

test('缓存键：前缀与主键拼成 holdqty:1:1 形式', () => {
  assert.strictEqual(core.cacheKey('holdqty', 1, 1), 'holdqty:1:1');
  assert.strictEqual(core.cacheKey('inv', 3, 7), 'inv:3:7');
});

/* ---------------- 分支补齐 ---------------- */

test('取前 n 条：不传 n 时默认 6 条', () => {
  const docs = Array.from({ length: 10 }, (_, i) => ({ t: 'D' + i, downloads: i }));
  assert.strictEqual(core.topByHot(docs).length, 6);
});

test('排序：未知排序键按原序返回', () => {
  const docs = [{ t: 'B' }, { t: 'A' }];
  assert.deepStrictEqual(core.sortDocs(docs, 'unknown').map((d) => d.t), ['B', 'A']);
});

test('筛选：传空条件返回全部，传 null 不抛错', () => {
  assert.strictEqual(core.filterDocs(DOCS, {}).length, 3);
  assert.strictEqual(core.filterDocs(DOCS, null).length, 3);
  assert.strictEqual(core.filterDocs(null, { c: 'os' }).length, 0);
});

test('折行：正好等于容量时不加省略号', () => {
  const lines = core.wrapCn('一二三四五六七八', 4, 2);
  assert.ok(!lines[1].endsWith('…'));
});

test('留言：默认排序为最新', () => {
  assert.strictEqual(core.filterBoard(BOARD, {}).length, 3);
  assert.strictEqual(core.filterBoard(BOARD, {})[0].created_at, '2026-12-03T10:00:00Z');
});
