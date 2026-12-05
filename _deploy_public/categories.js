/* ============================================================
   分类中心 · 网页端
   - 分类主数据在云端 share_categories（小程序共用同一张表）
   - 页面加载时拉取已审核分类，与 data.js 的静态基线合并
   - 云端不可达时退化为静态基线，页面功能不受影响
   - 申请 / 审核也走这张表：申请写入 status=PENDING，审核改成 APPROVED
   ============================================================ */
(function () {
  /* 默认直连云；页面加 ?redis=1 时由 api-base.js 注入本机 Redis 代理地址 */
  var ENDPOINT = window.SHARE_API_BASE || 'https://mp-api.app.workbuddy.host';
  var KEY = 'wbpk_DO4euFLjpguX0gcm7e7sku_WsON6cIPzM503q4W0q3JoL05SUuD15l8';
  var REST = ENDPOINT + '/.cloud/database/rest';
  var CACHE_KEY = 'share.cats.cache.v1';
  var TTL = 5 * 60 * 1000;

  function headers() {
    return {
      'x-wb-webapp-access-key': KEY,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation'
    };
  }

  async function rest(path, opts) {
    opts = opts || {};
    var res = await fetch(REST + path, {
      method: opts.method || 'GET',
      headers: headers(),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    var text = await res.text();
    var data;
    try { data = text ? JSON.parse(text) : null; } catch (e) { throw new Error('云端返回异常：' + text.slice(0, 60)); }
    if (!res.ok) throw new Error((data && (data.message || data.code)) || ('HTTP ' + res.status));
    return data;
  }

  /* ---------- 静态基线：data.js 的 COURSES + knowledge.js 的 TOPICS ---------- */
  function baseline() {
    var C = window.COURSES || [];
    var T = window.TOPICS || [];
    var lv1 = C.map(function (c, i) {
      return { key: c.id, name: c.name, parent_key: '', color: c.color || '', sort: i + 1 };
    });
    var lv2 = {};
    var per = {};
    T.forEach(function (t) {
      per[t.c] = (per[t.c] || 0) + 1;
      (lv2[t.c] = lv2[t.c] || []).push({ key: t.id, name: t.name, parent_key: t.c, sort: per[t.c] });
    });
    return { level1: lv1, level2: lv2 };
  }

  function group(list) {
    var lv1 = [], lv2 = {};
    list.filter(function (r) { return !r.parent_key; })
      .sort(function (a, b) { return (a.sort || 99) - (b.sort || 99); })
      .forEach(function (r) { lv1.push(r); });
    list.filter(function (r) { return r.parent_key; })
      .sort(function (a, b) { return (a.sort || 99) - (b.sort || 99); })
      .forEach(function (r) { (lv2[r.parent_key] = lv2[r.parent_key] || []).push(r); });
    return { level1: lv1, level2: lv2 };
  }

  var state = { level1: [], level2: {}, loaded: false, source: 'static' };

  function merge(base, cloud) {
    var map1 = {};
    base.level1.forEach(function (c) { map1[c.key] = c; });
    var out1 = base.level1.slice();
    var out2 = {};
    Object.keys(base.level2).forEach(function (k) { out2[k] = base.level2[k].slice(); });

    cloud.filter(function (r) { return !r.parent_key; }).forEach(function (c) {
      if (!map1[c.key]) { out1.push(c); map1[c.key] = c; }
      else { map1[c.key].name = c.name; }
    });
    cloud.filter(function (r) { return r.parent_key; }).forEach(function (r) {
      var list = out2[r.parent_key] = out2[r.parent_key] || [];
      var hit = list.filter(function (x) { return x.key === r.key; })[0];
      if (hit) hit.name = r.name;
      else list.push(r);
    });
    return { level1: out1, level2: out2 };
  }

  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var box = JSON.parse(raw);
      if (!box || Date.now() - box.t > TTL) return null;
      return box.v;
    } catch (e) { return null; }
  }

  function writeCache(v) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), v: v })); } catch (e) {}
  }

  var ready = null;
  function load(fresh) {
    if (ready && !fresh) return ready;
    var base = baseline();
    state.level1 = base.level1; state.level2 = base.level2; state.source = 'static';

    var cached = !fresh && readCache();
    if (cached) {
      var mergedCache = merge(base, cached);
      state.level1 = mergedCache.level1; state.level2 = mergedCache.level2;
      state.source = 'cloud';
      state.loaded = true;
      ready = Promise.resolve(state);
      // 后台静默刷新
      rest('/share_categories?status=eq.APPROVED&select=*&order=sort.asc,id.asc')
        .then(function (rows) { adopt(base, rows || []); })
        .catch(function () {});
      return ready;
    }

    ready = rest('/share_categories?status=eq.APPROVED&select=*&order=sort.asc,id.asc')
      .then(function (rows) { adopt(base, rows || []); return state; })
      .catch(function () { state.loaded = true; return state; });
    return ready;
  }

  function adopt(base, rows) {
    var merged = merge(base, rows);
    state.level1 = merged.level1;
    state.level2 = merged.level2;
    state.loaded = true;
    state.source = 'cloud';
    writeCache(rows);
    try { document.dispatchEvent(new CustomEvent('cats:ready', { detail: state })); } catch (e) {}
  }

  function children(key) { return (state.level2[key] || []).slice(); }

  function nameOf(key) {
    if (!key) return '';
    var hit = state.level1.filter(function (c) { return c.key === key; })[0];
    if (hit) return hit.name;
    var all = [];
    Object.keys(state.level2).forEach(function (k) { all = all.concat(state.level2[k]); });
    hit = all.filter(function (c) { return c.key === key; })[0];
    return hit ? hit.name : key;
  }

  function keyFor(name, parentKey) {
    return (parentKey || 'c') + '-u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  }

  /* 提交申请：status 由数据库默认值给 PENDING，前端不传，避免被改成已通过 */
  async function apply(payload) {
    var name = String(payload.name || '').trim();
    if (name.length < 2) throw new Error('分类名称至少 2 个字');
    var parent = payload.parent_key || '';
    var scope = parent ? children(parent) : state.level1;
    if (scope.filter(function (c) { return c.name === name; }).length) {
      throw new Error(parent ? '这门课下已经有这个分类了' : '这个分类已经有了');
    }

    var body = {
      key: keyFor(name, parent),
      name: name,
      parent_key: parent,
      color: '',
      sort: 90,
      note: String(payload.note || '').trim(),
      requested_by: payload.requested_by || '',
      requested_by_name: payload.requested_by_name || ''
    };
    var rows = await rest('/share_categories', { method: 'POST', body: body });
    return rows && rows[0] ? rows[0] : body;
  }

  async function pending() {
    return rest('/share_categories?status=eq.PENDING&select=*&order=created_at.desc');
  }

  async function review(id, status) {
    var body = { status: status, reviewed_at: new Date().toISOString() };
    if (status === 'APPROVED') body.sort = 90;
    return rest('/share_categories?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: body });
  }

  window.CATS = {
    load: load,
    ready: load(),
    children: children,
    nameOf: nameOf,
    apply: apply,
    pending: pending,
    review: review,
    state: state,
    reload: function () { ready = null; return load(true); }
  };
})();
