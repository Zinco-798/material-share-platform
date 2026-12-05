/**
 * 星链 Link 前端核心逻辑（可测版本）
 *
 * 这些函数原本内联在各页面的 <script> 里，为了做单元测试抽出来单独放一份。
 * 逻辑与页面里保持一字不差，页面改动时这里要同步。
 * 依赖只有 JS 标准库，Node 与浏览器都能跑。
 */

/** 热度分：下载记 1 分，收藏记 2 分 */
function hotScore(doc) {
  const downloads = Number(doc && doc.downloads) || 0;
  const favorites = Number(doc && doc.favorites) || 0;
  return downloads + favorites * 2;
}

/** 按热度降序，取前 n 条 */
function topByHot(docs, n) {
  return (docs || [])
    .slice()
    .sort((a, b) => hotScore(b) - hotScore(a))
    .slice(0, n || 6);
}

/**
 * 资料筛选
 * @param {Array} docs 资料列表
 * @param {Object} q 条件：c 课程、tp 专题、g 用途、kw 关键词
 */
function filterDocs(docs, q) {
  const kw = String((q && q.kw) || '').trim().toLowerCase();
  return (docs || []).filter((d) => {
    if (q && q.c && d.c !== q.c) return false;
    if (q && q.tp && d.tp !== q.tp) return false;
    if (q && q.g && d.g !== q.g) return false;
    if (!kw) return true;
    const hay = [d.t, d.n, d.d, (d.kp || []).join(' ')].join(' ').toLowerCase();
    return hay.indexOf(kw) > -1;
  });
}

/** 排序：def 保持原序、name 按标题、size 按体积、kind 按类型 */
function sortDocs(docs, key) {
  const list = (docs || []).slice();
  if (key === 'name') list.sort((a, b) => String(a.t).localeCompare(String(b.t), 'zh'));
  else if (key === 'size') list.sort((a, b) => (b.z || 0) - (a.z || 0));
  else if (key === 'kind') list.sort((a, b) => String(a.k).localeCompare(String(b.k)));
  return list;
}

/** 相对时间：刚刚 / n 分钟前 / n 小时前 / n 天前 / 年月日 */
function fmtRelative(input, now) {
  if (!input) return '';
  const d = new Date(input);
  if (isNaN(d.getTime())) return '';
  const base = now === undefined ? Date.now() : now;
  const diff = (base - d.getTime()) / 1000;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
  if (diff < 604800) return Math.floor(diff / 86400) + ' 天前';
  const pad = (v) => (v < 10 ? '0' + v : String(v));
  return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate());
}

/** 环形布局：n 个节点均匀分布，从正上方开始 */
function ringLayout(n, r, cx, cy) {
  const out = [];
  const count = Math.max(0, n | 0);
  for (let i = 0; i < count; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, a });
  }
  return out;
}

/** 中文按字数折行，超出加省略号 */
function wrapCn(s, per, maxLines) {
  s = String(s || '');
  const out = [];
  for (let i = 0; i < maxLines && i * per < s.length; i++) {
    out.push(s.slice(i * per, (i + 1) * per));
  }
  if (s.length > per * maxLines) {
    out[maxLines - 1] = out[maxLines - 1].slice(0, per - 1) + '…';
  }
  return out.length ? out : ['—'];
}

/** 留言筛选：scope=all|mine，status=ALL|PENDING|SOLVED|REJECTED，sort=new|hot */
function filterBoard(rows, opt) {
  const o = opt || {};
  let list = (rows || []).slice();
  if (o.scope === 'mine') list = list.filter((r) => (r.author || '') === (o.author || ''));
  if (o.status && o.status !== 'ALL') list = list.filter((r) => (r.status || 'PENDING') === o.status);
  if (o.sort === 'hot') list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
  else list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return list;
}

/** 资料所属的缓存键，与后端 holdqty / inv 的命名保持一致 */
function cacheKey(prefix, skuId, locationId) {
  return prefix + ':' + skuId + ':' + locationId;
}

module.exports = {
  hotScore, topByHot, filterDocs, sortDocs,
  fmtRelative, ringLayout, wrapCn, filterBoard, cacheKey,
};
