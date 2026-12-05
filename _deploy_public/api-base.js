/* ============================================================
 * 星链 Link · Redis 代理开关
 * ------------------------------------------------------------
 * 星链网页原本直接请求云端 REST，没有本机服务端。
 * 这里给页面加一个可选开关：打开后所有数据请求先走本机 Redis 代理，
 * 由代理把「读」的结果缓存进 Redis，写入后自动失效。
 *
 * 开启：在任意页面地址后加  ?redis=1
 *       例：home.html?sharecode=XXX&redis=1
 * 关闭：改成 ?redis=0（会清掉本地记忆的地址）
 * 换端口：?redis=1&api=http://127.0.0.1:8090
 *
 * 不开这个开关时，页面行为和线上完全一致（仍然直连云端）。
 * 代理没启动时页面会自动报错并回退到 localStorage 缓存，不会白屏。
 * ============================================================ */
(function () {
  'use strict';

  var LS = 'share.api.base';
  var DEFAULT_BASE = 'http://127.0.0.1:8088';
  var PROXY_PORTS = ['8088'];
  var base = '';

  /* 如果当前页面本身就是代理服务发出来的（http://127.0.0.1:8088/...），
     那数据和页面同源，直接用当前 origin，不存在跨域与混合内容问题。 */
  function proxyOriginHere() {
    try {
      if (!/^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname)) return '';
      if (PROXY_PORTS.indexOf(location.port) < 0) return '';
      return location.origin;
    } catch (e) { return ''; }
  }

  try {
    var q = new URLSearchParams(location.search);
    var mode = q.get('redis');
    var here = proxyOriginHere();
    if (mode === '0') {
      try { localStorage.removeItem(LS); } catch (e) {}
      base = '';
    } else if (here) {
      base = here;
    } else if (mode === '1') {
      base = q.get('api') || DEFAULT_BASE;
      try { localStorage.setItem(LS, base); } catch (e) {}
    } else {
      try { base = localStorage.getItem(LS) || ''; } catch (e) { base = ''; }
    }
  } catch (e) { base = ''; }

  window.SHARE_API_BASE = base;
  window.SHARE_PROXY = base;

  var stat = { hit: 0, miss: 0, bypass: 0, err: 0 };
  window.SHARE_PROXY_STATS = stat;

  if (!base) return;

  /* ---------- 统计每次响应的 X-Cache ---------- */
  var rawFetch = window.fetch ? window.fetch.bind(window) : null;
  if (rawFetch) {
    window.fetch = function () {
      var p = rawFetch.apply(null, arguments);
      return p.then(function (res) {
        try {
          var c = res.headers.get('X-Cache');
          if (c) {
            var k = c.toLowerCase();
            if (stat[k] === undefined) stat[k] = 0;
            stat[k] += 1;
            paint();
          }
        } catch (e) {}
        return res;
      }, function (err) {
        stat.err += 1;
        stat.lastError = (err && err.message) || String(err);
        paint();
        throw err;
      });
    };
  }

  /* ---------- 右下角小徽标 ---------- */
  var badge = null;
  function paint() {
    if (!badge) return;
    var total = stat.hit + stat.miss;
    var rate = total ? Math.round(stat.hit / total * 100) : 0;
    var color = stat.err ? '#f87171' : (stat.hit ? '#22d3ee' : '#94a3b8');
    badge.title = stat.lastError
      ? '代理请求失败：' + stat.lastError + '\n（确认 start-share-proxy.bat 已运行；?redis=0 可关闭）'
      : '数据经本机 Redis 代理（点我看详情，?redis=0 可关闭）';
    badge.innerHTML =
      '<i style="width:7px;height:7px;border-radius:50%;background:' + color +
      ';display:inline-block;margin-right:6px;box-shadow:0 0 8px ' + color + '"></i>' +
      '<b style="color:#22d3ee;font-weight:800">Redis</b>' +
      '<span style="color:#cbd5e1">HIT ' + stat.hit + ' · MISS ' + stat.miss +
      ' · ' + rate + '%</span>';
  }

  function mount() {
    if (document.getElementById('__redisBadge')) { badge = document.getElementById('__redisBadge'); paint(); return; }
    badge = document.createElement('div');
    badge.id = '__redisBadge';
    badge.title = '数据经本机 Redis 代理（点我看详情，?redis=0 可关闭）';
    badge.style.cssText = [
      'position:fixed', 'right:14px', 'bottom:14px', 'z-index:2147483000',
      'display:flex', 'align-items:center', 'gap:4px',
      'padding:6px 11px', 'border-radius:999px',
      'background:rgba(7,26,51,.94)', 'border:1px solid rgba(34,211,238,.35)',
      'box-shadow:0 8px 22px rgba(0,0,0,.35)',
      'font:12px/1.2 -apple-system,"Segoe UI",system-ui,sans-serif',
      'color:#e2e8f0', 'cursor:pointer', 'user-select:none',
      'backdrop-filter:blur(6px)'
    ].join(';');
    badge.addEventListener('click', function () {
      window.open(base + '/__stats', '_blank');
    });
    document.body.appendChild(badge);
    paint();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
