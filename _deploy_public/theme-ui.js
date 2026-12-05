/* 星链 Link · 多主题切换（11 套，默认=原版青蓝） */
(function () {
  var THEMES = [
    { id: '', n: '星链（默认）', ic: '🛰', sw: ['#0a2540', '#22d3ee', '#7dd3fc'] },
    { id: 'light', n: '浅色', ic: '☀', sw: ['#ffffff', '#0891b2', '#38bdf8'] },
    { id: 'dark', n: '深色', ic: '🌙', sw: ['#0f172a', '#22d3ee', '#0b1220'] },
    { id: 'sepia', n: '古典', ic: '📜', sw: ['#F5E6C8', '#8B5A2B', '#5C3A1A'] },
    { id: 'ocean', n: '海洋', ic: '🌊', sw: ['#F0F9FF', '#0EA5E9', '#0369A1'] },
    { id: 'forest', n: '森林', ic: '🌲', sw: ['#F0FDF4', '#16A34A', '#166534'] },
    { id: 'nord', n: '极地', ic: '❄', sw: ['#ECEFF4', '#5E81AC', '#2E3440'] },
    { id: 'rose', n: '玫瑰', ic: '🌹', sw: ['#FFF5F7', '#E85A7C', '#7B3B52'] },
    { id: 'cyberpunk', n: '赛博', ic: '⚡', sw: ['#0a0014', '#FF00FF', '#00FFFF'] },
    { id: 'terminal', n: '终端', ic: '>_', sw: ['#0a0f0a', '#00FF41', '#111a11'] },
    { id: 'volcano', n: '火山', ic: '🌋', sw: ['#1a0a05', '#FF4500', '#2e1008'] }
  ];

  var CSS = ''
    + '.sl-theme-wrap{position:relative;display:inline-flex}'
    + '.sl-theme-btn{display:inline-flex;align-items:center;gap:6px;padding:8px 13px;border-radius:999px;'
    + 'border:1px solid rgba(var(--w),.18);background:rgba(var(--w),.06);color:var(--ink);'
    + 'font:inherit;font-size:13px;font-weight:800;cursor:pointer;transition:.18s}'
    + '.sl-theme-btn:hover{border-color:rgba(var(--lime-rgb),.5);color:var(--lime-2)}'
    + '.sl-theme-menu{position:absolute;right:0;top:calc(100% + 10px);width:238px;padding:8px;'
    + 'background:var(--bg-deep);border:1px solid var(--line);border-radius:14px;'
    + 'box-shadow:0 24px 60px rgba(0,0,0,.45);display:none;max-height:430px;overflow:auto;z-index:9999}'
    + '.sl-theme-menu.on{display:block}'
    + '.sl-theme-item{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:9px;'
    + 'cursor:pointer;font-size:13.5px;font-weight:700;color:var(--ink);transition:.15s;white-space:nowrap}'
    + '.sl-theme-item:hover{background:rgba(var(--lime-rgb),.12)}'
    + '.sl-theme-item.on{background:rgba(var(--lime-rgb),.18);color:var(--lime-2)}'
    + '.sl-theme-item .tic{width:20px;text-align:center;font-size:14px;flex:none}'
    + '.sl-theme-item .sw{margin-left:auto;display:flex;gap:4px}'
    + '.sl-theme-item .sw i{width:12px;height:12px;border-radius:4px;border:1px solid rgba(var(--w),.2)}'
    + '.sl-theme-fab{position:fixed;right:22px;bottom:22px;z-index:9998;width:46px;height:46px;border-radius:50%;'
    + 'display:none;align-items:center;justify-content:center;border:1px solid rgba(var(--w),.2);'
    + 'background:var(--bg-deep);color:var(--ink);cursor:pointer;box-shadow:0 12px 30px rgba(0,0,0,.35);font-size:19px}'
    + '.sl-theme-fab.show{display:flex}'
    + '.sl-theme-fab + .sl-theme-menu{position:fixed;right:22px;bottom:78px;top:auto}';

  function injectCSS() {
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function build() {
    var cur = '';
    try { cur = localStorage.getItem('sl-theme') || ''; } catch (e) {}

    var wrap = document.createElement('div');
    wrap.className = 'sl-theme-wrap';
    var isNav = false;
    var navR = document.querySelector('.nav-r');
    if (navR && window.innerWidth > 760) {
      navR.insertBefore(wrap, navR.firstChild);
      isNav = true;
    }

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = isNav ? 'sl-theme-btn' : 'sl-theme-btn sl-theme-fab show';
    btn.title = '切换主题';
    btn.innerHTML = isNav
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="10.5" r="2.5"/><circle cx="8.5" cy="7.5" r="2.5"/><circle cx="6.5" cy="12.5" r="2.5"/><path d="M12 2a10 10 0 100 20 2.5 2.5 0 000-5 5 5 0 010-10 2.5 2.5 0 000-5z"/></svg>主题'
      : '🎨';
    wrap.appendChild(btn);

    var menu = document.createElement('div');
    menu.className = 'sl-theme-menu';
    menu.innerHTML = THEMES.map(function (t) {
      return '<div class="sl-theme-item' + (t.id === cur ? ' on' : '') + '" data-t="' + t.id + '">'
        + '<span class="tic">' + t.ic + '</span><span>' + t.n + '</span>'
        + '<span class="sw">' + t.sw.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') + '</span></div>';
    }).join('');

    if (isNav) wrap.appendChild(menu);
    else document.body.appendChild(menu);

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      menu.classList.toggle('on');
    });
    menu.addEventListener('click', function (e) {
      var item = e.target.closest('.sl-theme-item');
      if (!item) return;
      var id = item.getAttribute('data-t');
      if (id) {
        document.documentElement.setAttribute('data-theme', id);
        try { localStorage.setItem('sl-theme', id); } catch (err) {}
      } else {
        document.documentElement.removeAttribute('data-theme');
        try { localStorage.removeItem('sl-theme'); } catch (err) {}
      }
      [].forEach.call(menu.children, function (c) { c.classList.toggle('on', c === item); });
      menu.classList.remove('on');
    });
    document.addEventListener('click', function () { menu.classList.remove('on'); });
  }

  function init() {
    injectCSS();
    build();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
