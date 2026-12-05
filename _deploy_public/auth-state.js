/* 前台页面共用：把登录态显示在导航栏上，并提供退出。
   兼容两种登录：WorkBuddy 邮箱/微信验证码（云端会话）与课程演示账号（share.user）。 */
(function () {
  'use strict';

  var PK = 'wbpk_DO4euFLjpguX0gcm7e7sku_WsON6cIPzM503q4W0q3JoL05SUuD15l8';
  /* 默认直连云；页面加 ?redis=1 时由 api-base.js 注入本机 Redis 代理地址 */
  var EP = window.SHARE_API_BASE || 'https://mp-api.app.workbuddy.host';
  var SESSION_KEY = 'workbuddy-cloud.session.' + PK;
  var USER_KEY = 'share.user';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function read() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && s.accessToken && s.user) {
          var u = s.user;
          return {
            name: u.name || u.nickname || u.email || '已登录用户',
            email: u.email || '',
            source: 'cloud'
          };
        }
      }
    } catch (e) {}

    try {
      var d = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
      if (d && (d.name || d.email)) {
        return {
          name: d.name || d.email,
          email: d.email || '',
          role: d.role || '',
          source: d.source || 'demo'
        };
      }
    } catch (e) {}
    return null;
  }

  /** 小程序里授权的微信头像/昵称会存到 share_profiles，网页端同步过来给所有用户显示 */
  var profileSyncing = false;
  function syncCloudProfile() {
    if (profileSyncing) return;
    var session = null;
    try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) {}
    var user = session && session.user;
    var ownerId = user && (user.id || user.email);
    if (!ownerId) return;
    profileSyncing = true;
    fetch(EP + '/.cloud/database/rest/share_profiles?owner_id=eq.'
      + encodeURIComponent(ownerId) + '&select=nickname,email,avatar_url', {
      headers: { 'x-wb-webapp-access-key': PK }
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) {
        var row = rows && rows[0];
        if (!row) return;
        var s = null;
        try { s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) {}
        if (!s || !s.user) return;
        if (row.nickname) s.user.name = row.nickname;
        if (row.nickname) s.user.nickname = row.nickname;
        if (row.email) s.user.email = row.email;
        if (row.avatar_url) s.user.avatar_url = row.avatar_url;
        localStorage.setItem(SESSION_KEY, JSON.stringify(s));
        apply();
      })
      .catch(function () {})
      .then(function () { profileSyncing = false; });
  }

  function logout() {
    try {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem('share_token');
      localStorage.removeItem('xl_nickname');
    } catch (e) {}
    location.reload();
  }

  function apply() {
    var user = read();
    window.SHARE_USER = user;
    window.shareLogout = logout;
    try { document.dispatchEvent(new CustomEvent('share:auth', { detail: user })); } catch (e) {}
    syncCloudProfile();

    if (user) {
      try {
        localStorage.setItem(USER_KEY, JSON.stringify({
          name: user.name,
          email: user.email,
          role: user.role,
          source: user.source
        }));
      } catch (e) {}
    }

    /* 从哪个页面点登录，登录完就回哪个页面 */
    Array.prototype.forEach.call(document.querySelectorAll('a[href*="auth.html"], a[data-to*="auth.html"]'), function (a) {
      var raw = a.getAttribute('data-to') || a.getAttribute('href') || '';
      if (raw.indexOf('dest=') > -1) return;
      var u = new URL(raw, location.href);
      u.searchParams.set('dest', location.pathname.split('/').pop());
      var next = u.pathname + u.search;
      if (a.hasAttribute('data-to')) a.setAttribute('data-to', next);
      a.href = next;
    });

    var nav = document.querySelector('.nav-r');
    if (!nav) return;
    if (!user) return;

    nav.innerHTML =
      '<span class="pill share-user" style="background:#ecfdf5;color:#047857;border-color:#a7f3d0;cursor:default">' + esc(user.name) + '</span>' +
      '<a class="pill solid" href="#" id="shareLogout" style="text-decoration:none">退出</a>';
    var btn = document.getElementById('shareLogout');
    if (btn) btn.addEventListener('click', function (e) { e.preventDefault(); logout(); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(apply, 0); });
  } else {
    apply();
  }
})();
