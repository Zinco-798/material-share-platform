/**
 * 网页端统一资料数据源
 * 与小程序共用云端 share_materials，任何一端上传/审核的资料都会在这里出现。
 * 加载成功后原地替换 window.DOCS，并派发 docs:ready 让各页重绘；
 * 云端不可达时保留 data.js 的静态清单不动。
 */
(function () {
  /* 默认直连云；页面加 ?redis=1 时由 api-base.js 注入本机 Redis 代理地址 */
  /* 云端表没有 kp 字段，这里先留住静态清单里的知识点，云端记录按标题/专题回填 */
  window.__STATIC_DOCS = (window.DOCS || []).slice();
  var ENDPOINT = window.SHARE_API_BASE || 'https://mp-api.app.workbuddy.host';
  var KEY = 'wbpk_DO4euFLjpguX0gcm7e7sku_WsON6cIPzM503q4W0q3JoL05SUuD15l8';
  var REST = ENDPOINT + '/.cloud/database/rest';
  var CACHE_KEY = 'share_cloud_docs_v1';
  var TTL = 5 * 60 * 1000;
  var COLS = 'id,title,subject,sub_category,description,file_type,file_name,file_path,file_size,downloads,favorites,images,created_at';

  var G = {
    ppt: '课件', pptx: '课件', doc: '文档', docx: '文档', pdf: 'PDF',
    xls: '表格', xlsx: '表格', zip: '压缩包', rar: '压缩包', '7z': '压缩包',
    png: '图片', jpg: '图片', jpeg: '图片', gif: '图片', webp: '图片', txt: '文本', md: '文本'
  };

  function rest(path, opts) {
    var o = opts || {};
    var headers = { 'x-wb-webapp-access-key': KEY };
    if (o.body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(REST + path, {
      method: o.method || 'GET',
      headers: headers,
      body: o.body === undefined ? undefined : JSON.stringify(o.body)
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then(function (text) {
      return text ? JSON.parse(text) : null;
    });
  }

  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var box = JSON.parse(raw);
      if (!box || !box.t || !Array.isArray(box.rows) || !box.rows.length) return null;
      if (Date.now() - box.t > TTL) return null;
      return box.rows;
    } catch (e) { return null; }
  }

  function writeCache(rows) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), rows: rows })); } catch (e) {}
  }

  /** 云端行 -> 网页端 DOCS 结构（不丢静态页的既有字段约定） */
  function toDoc(row) {
    var ext = String(row.file_type || '').replace(/^\./, '').toLowerCase();
    if (!ext && row.file_name) {
      var dot = String(row.file_name).lastIndexOf('.');
      if (dot > -1) ext = String(row.file_name).slice(dot + 1).toLowerCase();
    }
    if (!ext && row.images && row.images.length) ext = 'png';
    var path = row.file_path || (row.images && row.images[0]) || '';
    var byName = {}, topicByName = {};
    (window.COURSES || []).forEach(function (c) { byName[c.name] = c.id; });
    (window.TOPICS || []).forEach(function (t) { topicByName[t.name] = t.id; });
    return {
      i: row.id,
      t: row.title || '未命名资料',
      s: row.subject || '',
      c: byName[row.subject] || '',
      /* 细分映射回网页端专题 key，课程页才能按专题分组；新分类没有 key 时保留中文名 */
      tp: topicByName[row.sub_category] || row.sub_category || '',
      d: row.description || '',
      u: path,
      n: row.file_name || row.title || '资料.' + (ext || 'bin'),
      k: ext,
      z: Number((Number(row.file_size || 0) / 1048576).toFixed(2)) || 0,
      /* 知识点：先按标题找静态清单，找不到就按专题取该专题的知识点名称 */
      kp: (function () {
        var byT = {};
        (window.__STATIC_DOCS || []).forEach(function (x) { if (x && x.t) byT[x.t] = x.kp || []; });
        if (byT[row.title] && byT[row.title].length) return byT[row.title].slice();
        var topic = (window.TOPICS || []).filter(function (t) { return t.name === row.sub_category; })[0];
        if (!topic) {
          var key = topicByName[row.sub_category] || '';
          topic = (window.TOPICS || []).filter(function (t) { return t.id === key; })[0];
        }
        return topic && topic.kps ? topic.kps.map(function (k) { return k.n; }) : [];
      })(),
      g: G[ext] || '资料',
      kp: [],
      images: row.images || [],
      downloads: row.downloads || 0,
      favorites: row.favorites || 0,
      created_at: row.created_at || ''
    };
  }

  /* 用 id + 关键字段生成指纹，数据没变就不重绘，避免轮询造成闪烁 */
  function fingerprint(rows) {
    if (!Array.isArray(rows)) return '';
    return rows.map(function (r) {
      return [r.id, r.title, r.downloads, r.favorites, r.status, r.sub_category, r.updated_at || r.created_at].join('|');
    }).join(';');
  }
  var lastFingerprint = '';

  function install(rows, offline) {
    if (!Array.isArray(rows) || !rows.length) return;
    var docs = rows.map(toDoc);
    /* 云端没有 kp 字段：按标题从静态清单回填知识点 */
    (function () {
      var byT = {};
      (window.__STATIC_DOCS || []).forEach(function (x) { if (x && x.t) byT[x.t] = x.kp || []; });
      docs.forEach(function (d) {
        if ((!d.kp || !d.kp.length) && byT[d.t] && byT[d.t].length) d.kp = byT[d.t].slice();
      });
    })();
    var target = window.DOCS || (window.DOCS = []);
    /* 原地替换，之前拿走 window.DOCS 引用的页面变量也同步更新 */
    target.splice.apply(target, [0, target.length].concat(docs));
    window.CLOUD_DOCS = docs;
    window.CLOUD_DOCS_OFFLINE = !!offline;
    try {
      window.dispatchEvent(new CustomEvent('docs:ready', { detail: docs }));
    } catch (e) {
      window.dispatchEvent(new Event('docs:ready'));
    }
  }

  function withTimeout(promise, ms) {
    var timer;
    return Promise.race([
      promise,
      new Promise(function (_, reject) {
        timer = setTimeout(function () { reject(new Error('云端请求超时')); }, ms);
      })
    ]).then(function (v) { clearTimeout(timer); return v; },
      function (e) { clearTimeout(timer); throw e; });
  }

  function fetchCloud(forcePaint) {
    return withTimeout(
      rest('/share_materials?select=' + COLS + '&status=eq.APPROVED&order=created_at.desc&limit=1000'),
      6000
    ).then(function (rows) {
      if (!Array.isArray(rows) || !rows.length) throw new Error('云端暂无资料');
      writeCache(rows);
      var fp = fingerprint(rows);
      var changed = fp !== lastFingerprint;
      if (changed) lastFingerprint = fp;
      /* 数据变了 或 首次加载 才重绘；纯轮询且无变化则跳过 */
      if (forcePaint || changed || !window.CLOUD_DOCS) install(rows, false);
      else window.CLOUD_DOCS_OFFLINE = false;
      return { data: rows, offline: false, changed: changed };
    });
  }

  function load() {
    return fetchCloud(true).catch(function () {
      var cached = readCache();
      if (cached) {
        install(cached, true);
        return { data: cached, offline: true };
      }
      return { data: null, offline: false };
    });
  }

  /* ---------- 实时同步：页面切回前台 / 定时轮询，数据变化才重绘 ---------- */
  var SYNC_INTERVAL = 15 * 1000;
  var syncTimer = null;
  var syncing = false;
  function sync() {
    if (syncing || document.visibilityState !== 'visible') return Promise.resolve(null);
    syncing = true;
    return fetchCloud(false).catch(function () { return null; }).then(function (r) {
      syncing = false;
      return r;
    });
  }
  function startAutoSync() {
    if (syncTimer) return;
    syncTimer = setInterval(sync, SYNC_INTERVAL);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') sync();
    });
    /* 同浏览器多标签页：一个页面上传后，其他标签页立刻收到通知刷新 */
    window.addEventListener('storage', function (e) {
      if (e.key === CACHE_KEY) sync();
    });
  }

  window.CLOUD_DATA = {
    load: load,
    sync: sync,
    install: install,
    toDoc: toDoc,
    rest: rest,
    refresh: function () { return load(); },
    /* 管理端在本地后端缺席时直接取同一张表的原始行 */
    rows: function () {
      return fetchCloud(true).then(function (r) { return r.data; });
    },
    ready: load().then(function (r) { startAutoSync(); return r; })
  };
})();
