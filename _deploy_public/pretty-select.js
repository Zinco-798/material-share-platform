/* pretty-select.js —— 深色主题下的原生 select 替换
 * 原生 select 的弹出列表由系统绘制，深色页面上是白底浅灰字，看不清。
 * 这里保留原生 select（值、change 事件、表单提交全部照旧），
 * 只在其旁边挂一个同尺寸的触发按钮 + 自绘深色菜单。
 * 用法：<script src="pretty-select.js"></script>，页面里所有 select 自动接管；
 *       个别想保留原生的加 data-native。
 */
(function () {
  if (window.PRETTY_SELECT) return;
  window.PRETTY_SELECT = true;

  var CSS = [
    '.cs{position:relative;vertical-align:top;max-width:100%}',
    '.cs-native{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;',
    ' border:0!important;margin:0!important;opacity:0!important;overflow:hidden!important;',
    ' clip:rect(0 0 0 0)!important;clip-path:inset(50%)!important;pointer-events:none!important}',
    '.cs-btn{display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;',
    ' border:1px solid var(--line,rgba(255,255,255,.14));border-radius:12px;background:rgba(255,255,255,.07);',
    ' color:var(--ink2,#e5e7eb);font:inherit;font-size:13.5px;font-weight:600;line-height:1.45;',
    ' cursor:pointer;text-align:left;white-space:nowrap;transition:border-color .18s,background .18s,box-shadow .18s}',
    '.cs-btn:hover{border-color:rgba(34,211,238,.45);background:rgba(255,255,255,.09)}',
    '.cs.open .cs-btn,.cs-btn:focus-visible{border-color:#22d3ee;background:rgba(34,211,238,.10);',
    ' box-shadow:0 0 0 3px rgba(34,211,238,.16);outline:none}',
    '.cs-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}',
    '.cs-a{flex:none;width:14px;height:14px;opacity:.62;transition:transform .2s,opacity .2s}',
    '.cs.open .cs-a{transform:rotate(180deg);opacity:1}',
    '.cs-menu{position:fixed;left:0;top:0;width:max-content;max-width:min(320px,86vw);padding:6px;',
    ' border-radius:14px;background:#0d2b4b;border:1px solid rgba(255,255,255,.15);',
    ' box-shadow:0 22px 58px rgba(2,8,23,.72),0 2px 8px rgba(2,8,23,.5);',
    ' z-index:1300;max-height:min(288px,60vh);overflow:auto;overscroll-behavior:contain;',
    ' opacity:0;transform:translateY(-5px) scale(.985);transform-origin:top center;visibility:hidden;',
    ' pointer-events:none;transition:opacity .15s ease,transform .15s ease,visibility .15s}',
    '.cs-menu.open{opacity:1;transform:none;visibility:visible;pointer-events:auto}',
    '.cs-menu.scrollable::after{content:"";display:block;position:sticky;bottom:0;height:24px;margin-top:-24px;',
    ' border-radius:0 0 12px 12px;pointer-events:none;',
    ' background:linear-gradient(to top,#0d2b4b 12%,rgba(13,43,75,0))}',
    '.cs-menu::-webkit-scrollbar{width:9px}',
    '.cs-menu::-webkit-scrollbar-thumb{background:rgba(255,255,255,.16);border-radius:9px}',
    '.cs-menu::-webkit-scrollbar-track{background:transparent}',
    '.cs-o{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:9px 11px;',
    ' border-radius:9px;font-size:13.5px;font-weight:600;color:#c9d6e5;cursor:pointer;',
    ' white-space:nowrap;transition:background .13s,color .13s}',
    '.cs-o:hover,.cs-o.hl{background:rgba(34,211,238,.16);color:#a5f3fc}',
    '.cs-o.on{background:rgba(34,211,238,.20);color:#22d3ee}',
    '.cs-ck{flex:none;font-size:11.5px;font-weight:900;opacity:0}',
    '.cs-o.on .cs-ck{opacity:1}',
    '@media (prefers-reduced-motion:reduce){.cs-menu,.cs-a,.cs-btn{transition:none}}'
  ].join('');

  var st = document.createElement('style');
  st.id = 'pretty-select-css';
  st.textContent = CSS;
  (document.head || document.documentElement).appendChild(st);

  var OPEN = null;

  function mount(sel) {
    if (!sel || sel.__cs) return null;
    if (sel.hasAttribute('data-native')) return null;
    sel.__cs = true;

    var box = document.createElement('div');
    box.className = 'cs';
    var c = getComputedStyle(sel);
    box.style.marginTop = c.marginTop;
    box.style.marginBottom = c.marginBottom;
    if (c.display === 'inline-block' || c.display === 'inline-flex') {
      box.style.display = 'inline-block';
      var w = parseFloat(c.width);
      if (w > 0 && w < 1600) box.style.width = w + 'px';
    } else {
      // block / flex item / grid item：交给父级布局，宽度和原生 select 的 width:auto|100% 表现一致
      box.style.display = 'block';
    }

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cs-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    if (sel.id) btn.id = sel.id + '__btn';
    btn.innerHTML = '<span class="cs-t"></span>' +
      '<svg class="cs-a" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

    var menu = document.createElement('div');
    menu.className = 'cs-menu';
    menu.setAttribute('role', 'listbox');
    if (sel.getAttribute('aria-label')) menu.setAttribute('aria-label', sel.getAttribute('aria-label'));

    var txt = btn.querySelector('.cs-t');

    function curText() {
      var o = sel.options[sel.selectedIndex];
      return o ? o.textContent : '';
    }
    function sync() {
      var t = curText();
      if (txt.textContent !== t) txt.textContent = t;
      btn.title = t;
    }
    function build() {
      var frag = document.createDocumentFragment();
      Array.prototype.forEach.call(sel.options, function (o, i) {
        var it = document.createElement('div');
        it.className = 'cs-o' + (i === sel.selectedIndex ? ' on' : '');
        it.setAttribute('role', 'option');
        it.setAttribute('aria-selected', i === sel.selectedIndex ? 'true' : 'false');
        it.dataset.idx = i;
        var a = document.createElement('span');
        a.textContent = o.textContent;
        var b = document.createElement('span');
        b.className = 'cs-ck';
        b.textContent = '✓';
        it.appendChild(a); it.appendChild(b);
        frag.appendChild(it);
      });
      menu.innerHTML = '';
      menu.appendChild(frag);
    }
    function fade() {
      var more = menu.scrollHeight - menu.clientHeight - menu.scrollTop > 2;
      menu.classList.toggle('scrollable', more);
    }
    menu.addEventListener('scroll', fade);
    function fire() {
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      sel.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function close() {
      box.classList.remove('open');
      menu.classList.remove('open');
      btn.setAttribute('aria-expanded', 'false');
      if (OPEN === api) OPEN = null;
    }
    function open() {
      if (OPEN && OPEN !== api) OPEN.close();
      build();
      sync();
      // 先以不可见状态参与布局，量到真实尺寸再定位，避免首帧闪在左上角
      menu.style.visibility = 'hidden';
      box.classList.add('open');
      menu.classList.add('open');
      btn.setAttribute('aria-expanded', 'true');
      OPEN = api;

      var r = btn.getBoundingClientRect();
      var mw = menu.offsetWidth;
      var mh = menu.offsetHeight;
      var gap = 7;
      menu.style.minWidth = Math.round(r.width) + 'px';
      var left = Math.max(10, Math.min(r.left, window.innerWidth - Math.max(mw, r.width) - 10));
      menu.style.left = left + 'px';
      if (window.innerHeight - r.bottom < mh + gap + 10 && r.top > mh + gap + 10) {
        menu.style.top = 'auto';
        menu.style.bottom = Math.round(window.innerHeight - r.top + gap) + 'px';
      } else {
        menu.style.bottom = 'auto';
        menu.style.top = Math.round(r.bottom + gap) + 'px';
      }
      menu.style.visibility = '';

      var on = menu.querySelector('.cs-o.on');
      if (on) menu.scrollTop = Math.max(0, on.offsetTop - 84);
      fade();
    }
    function pick(i) {
      if (i < 0 || i >= sel.options.length) return;
      if (sel.selectedIndex !== i) { sel.selectedIndex = i; fire(); }
      sync(); close(); btn.focus();
    }
    function hl(d) {
      var list = menu.querySelectorAll('.cs-o');
      if (!list.length) return;
      var cur = menu.querySelector('.cs-o.hl') || menu.querySelector('.cs-o.on') || list[0];
      var i = Array.prototype.indexOf.call(list, cur) + d;
      i = Math.max(0, Math.min(list.length - 1, i));
      Array.prototype.forEach.call(list, function (x) { x.classList.remove('hl'); });
      list[i].classList.add('hl');
      list[i].scrollIntoView({ block: 'nearest' });
    }

    btn.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (box.classList.contains('open')) close(); else open();
    });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!box.classList.contains('open')) open();
        else hl(e.key === 'ArrowUp' ? -1 : 1);
      } else if (e.key === 'Escape' && box.classList.contains('open')) {
        e.stopPropagation(); close();
      }
    });
    menu.addEventListener('click', function (e) {
      var it = e.target.closest('.cs-o');
      if (!it) return;
      pick(+it.dataset.idx);
    });
    menu.addEventListener('mousemove', function (e) {
      var it = e.target.closest('.cs-o');
      if (!it) return;
      Array.prototype.forEach.call(menu.querySelectorAll('.cs-o.hl'), function (x) { x.classList.remove('hl'); });
    });

    sel.classList.add('cs-native');
    sel.parentNode.insertBefore(box, sel.nextSibling);
    box.appendChild(btn);
    // 挂到 body：弹窗/抽屉里常有 transform 与 overflow，会把 fixed 菜单错位或裁切
    (document.body || document.documentElement).appendChild(menu);
    sel.setAttribute('tabindex', '-1');

    var api = { box: box, menu: menu, close: close, open: open, sync: sync };
    sel.__csSync = sync;

    // option 被动态重建（异步拉分类）后同步文字；innerHTML 与 sel.value 通常在同一同步块内完成，
    // 微任务在这里正好读到最终选中的那一项。
    var mo = new MutationObserver(function () {
      sync();
      if (menu.classList.contains('open')) build();
    });
    mo.observe(sel, { childList: true, subtree: true });

    sync();
    return api;
  }

  function boot() {
    Array.prototype.forEach.call(document.querySelectorAll('select'), mount);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  // 点外面收起；滚动/resize 也收起，避免菜单飘走
  document.addEventListener('pointerdown', function (e) {
    if (OPEN && !OPEN.box.contains(e.target) && !OPEN.menu.contains(e.target)) OPEN.close();
  }, true);
  window.addEventListener('resize', function () { if (OPEN) OPEN.close(); });
  window.addEventListener('scroll', function (e) {
    if (OPEN && !OPEN.menu.contains(e.target)) OPEN.close();
  }, true);
})();
