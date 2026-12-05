/* 星链 Link · 知识图谱组件（纯 SVG，无依赖）
 * SpokeGraph：一份资料 → 若干知识点（星型）
 * StarGraph：课程 → 专题（环形展开）
 */
(function () {
  var NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) n.setAttribute(k, attrs[k]);
    return n;
  }

  function truncate(s, n) {
    s = String(s || '');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  /* 圆环布局：中心 + n 个节点 */
  function ringLayout(n, r, cx, cy) {
    var out = [];
    for (var i = 0; i < n; i++) {
      var a = (-Math.PI / 2) + (i * 2 * Math.PI / n);
      out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, a: a });
    }
    return out;
  }

  /* ============ 单份资料的星型图谱 ============ */
  function spoke(container, opts) {
    var title = opts.title || '资料';
    var nodes = (opts.nodes || []).slice(0, 10);
    var W = 760, H = 520, cx = W / 2, cy = H / 2;

    container.innerHTML = '';
    var svg = el('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      width: '100%', height: '100%',
      style: 'display:block;overflow:visible'
    });

    var defs = el('defs', {});
    var grad = el('linearGradient', { id: 'kgGrad', x1: '0', y1: '0', x2: '1', y2: '1' });
    grad.appendChild(el('stop', { offset: '0%', 'stop-color': 'var(--lime)', 'stop-opacity': '.9' }));
    grad.appendChild(el('stop', { offset: '100%', 'stop-color': 'var(--lime-d)', 'stop-opacity': '.55' }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    // 连线
    var RAD = nodes.length === 1 ? 130 : Math.min(190, 80 + nodes.length * 13);
    var pos = ringLayout(Math.max(nodes.length, 1), RAD, cx, cy);
    nodes.forEach(function (p, i) {
      var q = pos[i];
      var mx = (cx + q.x) / 2 + Math.cos(q.a + Math.PI / 2) * 18;
      var my = (cy + q.y) / 2 + Math.sin(q.a + Math.PI / 2) * 18;
      svg.appendChild(el('path', {
        d: 'M' + cx + ',' + cy + ' Q' + mx + ',' + my + ' ' + q.x + ',' + q.y,
        fill: 'none',
        stroke: 'rgba(var(--lime-rgb),.42)',
        'stroke-width': '1.6'
      }));
    });

    // 中心
    var centerG = el('g', { style: 'cursor:default' });
    centerG.appendChild(el('circle', { cx: cx, cy: cy, r: 60, fill: 'url(#kgGrad)', opacity: '.16' }));
    centerG.appendChild(el('circle', { cx: cx, cy: cy, r: 60, fill: 'none', stroke: 'var(--lime)', 'stroke-width': '1.6' }));
    var lines = wrapCn(title, 8, 2);
    var startY = cy - (lines.length > 1 ? 8 : 1);
    lines.forEach(function (ln, i) {
      var t = el('text', {
        x: cx, y: startY + i * 16, 'text-anchor': 'middle',
        fill: 'var(--ink)', 'font-size': '12.5', 'font-weight': '800'
      });
      t.textContent = ln;
      centerG.appendChild(t);
    });
    var sub = el('text', {
      x: cx, y: cy + 34, 'text-anchor': 'middle',
      fill: 'var(--muted)', 'font-size': '10.5'
    });
    sub.textContent = nodes.length + ' 个知识点';
    centerG.appendChild(sub);
    svg.appendChild(centerG);

    // 节点
    nodes.forEach(function (name, i) {
      var q = pos[i];
      var r = 30 + Math.min(10, name.length);
      var g = el('g', { style: 'cursor:pointer' });
      g.appendChild(el('circle', { cx: q.x, cy: q.y, r: r, fill: 'rgba(var(--lime-rgb),.12)', stroke: 'rgba(var(--lime-rgb),.55)', 'stroke-width': '1.2' }));
      var txt = el('text', {
        x: q.x, y: q.y + 4, 'text-anchor': 'middle',
        fill: 'var(--ink2)', 'font-size': '10.5', 'font-weight': '700'
      });
      txt.textContent = truncate(name, 6);
      g.appendChild(txt);

      var tip = el('title', {});
      tip.textContent = name;
      g.appendChild(tip);

      g.addEventListener('click', function () {
        if (opts.onPick) opts.onPick(name);
      });
      g.addEventListener('mouseenter', function () {
        g.querySelector('circle').setAttribute('fill', 'rgba(var(--lime-rgb),.28)');
      });
      g.addEventListener('mouseleave', function () {
        g.querySelector('circle').setAttribute('fill', 'rgba(var(--lime-rgb),.12)');
      });
      svg.appendChild(g);
    });

    container.appendChild(svg);
  }

  function wrapCn(s, per, maxLines) {
    s = String(s || '');
    var out = [];
    for (var i = 0; i < maxLines && i * per < s.length; i++) out.push(s.slice(i * per, (i + 1) * per));
    if (s.length > per * maxLines) out[maxLines - 1] = out[maxLines - 1].slice(0, per - 1) + '…';
    return out.length ? out : ['—'];
  }

  /* ============ 课程 → 专题 环形图谱 ============ */
  function star(container, opts) {
    var courses = opts.courses || [];
    var W = 780, H = 440, cx = W / 2, cy = H / 2;
    container.innerHTML = '';
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', height: '100%', style: 'display:block' });

    var pos = ringLayout(courses.length, 168, cx, cy);
    var R = 150;

    // 外环虚线
    svg.appendChild(el('circle', {
      cx: cx, cy: cy, r: R, fill: 'none',
      stroke: 'rgba(var(--w),.08)', 'stroke-dasharray': '4 8'
    }));

    // 中心
    svg.appendChild(el('circle', { cx: cx, cy: cy, r: 46, fill: 'rgba(var(--lime-rgb),.14)', stroke: 'var(--lime)', 'stroke-width': '1.5' }));
    var c1 = el('text', { x: cx, y: cy - 2, 'text-anchor': 'middle', fill: 'var(--ink)', 'font-size': '14', 'font-weight': '900' });
    c1.textContent = '知识图谱';
    svg.appendChild(c1);
    var c2 = el('text', { x: cx, y: cy + 20, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': '10.5' });
    c2.textContent = courses.length + ' 门课程';
    svg.appendChild(c2);

    courses.forEach(function (c, i) {
      var q = pos[i];
      // 连接中心
      svg.appendChild(el('line', {
        x1: cx, y1: cy, x2: q.x, y2: q.y,
        stroke: 'rgba(var(--lime-rgb),.22)', 'stroke-width': '1.2'
      }));

      var g = el('g', { style: 'cursor:pointer' });
      var r = 40;
      g.appendChild(el('circle', { cx: q.x, cy: q.y, r: r, fill: 'var(--bg-deep)', stroke: c.color || 'var(--lime)', 'stroke-width': '1.6', opacity: '.96' }));
      var t1 = el('text', { x: q.x, y: q.y - 2, 'text-anchor': 'middle', fill: 'var(--ink)', 'font-size': '11.5', 'font-weight': '800' });
      t1.textContent = truncate(c.name, 6);
      g.appendChild(t1);
      var t2 = el('text', { x: q.x, y: q.y + 16, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': '9.5' });
      t2.textContent = c.topics + ' 专题 · ' + c.docs + ' 份';
      g.appendChild(t2);

      g.addEventListener('click', function () { if (opts.onPick) opts.onPick(c); });
      g.addEventListener('mouseenter', function () { g.querySelector('circle').setAttribute('stroke-width', '2.6'); });
      g.addEventListener('mouseleave', function () { g.querySelector('circle').setAttribute('stroke-width', '1.6'); });
      svg.appendChild(g);
    });

    container.appendChild(svg);
  }


  /* ============ 资料思维导图（白底，可导出） ============ */
  function mindmap(container, opts) {
    var title = opts.title || '资料';
    var items = (opts.nodes || []).slice(0, 10);
    var W = 960, H = 560;
    var cx = W / 2, cy = H / 2;

    container.innerHTML = '';
    var svg = el('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      width: '100%', height: '100%',
      xmlns: NS,
      style: 'display:block;background:#ffffff;border-radius:10px'
    });
    svg.setAttribute('data-kg-svg', '1');

    // 白底
    svg.appendChild(el('rect', { x: 0, y: 0, width: W, height: H, fill: '#ffffff' }));

    // 左右分列
    var half = Math.ceil(items.length / 2);
    var left = items.slice(0, half);
    var right = items.slice(half);
    function column(list, dir) {
      var out = [];
      var gapY = Math.min(92, (H - 120) / Math.max(list.length, 1));
      var startY = cy - (list.length - 1) * gapY / 2;
      list.forEach(function (name, i) {
        out.push({ name: name, x: cx + dir * 300, y: startY + i * gapY, dir: dir });
      });
      return out;
    }
    var nodes = column(left, -1).concat(column(right, 1));

    // 中心标题框
    var tw = Math.min(230, Math.max(150, String(title).length * 15));
    var th = 62;
    svg.appendChild(el('rect', {
      x: cx - tw / 2, y: cy - th / 2, width: tw, height: th, rx: 14,
      fill: '#0f2f4d', stroke: '#22d3ee', 'stroke-width': 1.6
    }));
    var lines = wrapCn(title, Math.max(6, Math.floor((tw - 24) / 15)), 2);
    lines.forEach(function (ln, i) {
      var t = el('text', {
        x: cx, y: cy - (lines.length > 1 ? 6 : 1) + i * 18,
        'text-anchor': 'middle', fill: '#ffffff',
        'font-size': '13.5', 'font-weight': '800',
        'font-family': 'Microsoft YaHei, sans-serif'
      });
      t.textContent = ln;
      svg.appendChild(t);
    });

    // 分支
    nodes.forEach(function (n) {
      var mx = (cx + n.x) / 2;
      svg.appendChild(el('path', {
        d: 'M' + (cx + n.dir * tw / 2) + ',' + cy + ' C' + mx + ',' + cy + ' ' + mx + ',' + n.y + ' ' + n.x + ',' + n.y,
        fill: 'none', stroke: '#7dd3fc', 'stroke-width': 1.8
      }));

      var label = String(n.name);
      var w = Math.min(250, Math.max(96, label.length * 13 + 26));
      var h = 38;
      var x = n.dir > 0 ? n.x : n.x - w;
      svg.appendChild(el('rect', {
        x: x, y: n.y - h / 2, width: w, height: h, rx: 9,
        fill: '#f0f9ff', stroke: '#7dd3fc', 'stroke-width': 1.2
      }));
      var t = el('text', {
        x: x + w / 2, y: n.y + 4.5, 'text-anchor': 'middle',
        fill: '#0f2f4d', 'font-size': '12', 'font-weight': '700',
        'font-family': 'Microsoft YaHei, sans-serif'
      });
      t.textContent = truncate(label, 14);
      svg.appendChild(t);
    });

    // 角标
    var mark = el('text', {
      x: W - 16, y: H - 14, 'text-anchor': 'end',
      fill: '#94a3b8', 'font-size': '10',
      'font-family': 'Microsoft YaHei, sans-serif'
    });
    mark.textContent = '星链 Link · 系统自动生成';
    svg.appendChild(mark);

    container.appendChild(svg);
  }

  /* 导出 SVG → PNG */
  function exportPng(svgEl, filename) {
    var clone = svgEl.cloneNode(true);
    var vb = (svgEl.getAttribute('viewBox') || '0 0 960 560').split(/\s+/);
    var w = Number(vb[2]) || 960, h = Number(vb[3]) || 560;
    clone.setAttribute('width', w);
    clone.setAttribute('height', h);
    var data = new XMLSerializer().serializeToString(clone);
    var blob = new Blob([data], { type: 'image/svg+xml;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var img = new Image();
    img.onload = function () {
      var scale = 2;
      var cv = document.createElement('canvas');
      cv.width = w * scale; cv.height = h * scale;
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      cv.toBlob(function (b) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(b);
        a.download = (filename || 'mindmap') + '.png';
        a.click();
        setTimeout(function(){ URL.revokeObjectURL(a.href); }, 2000);
      }, 'image/png');
    };
    img.src = url;
  }

  window.KG = { spoke: spoke, star: star, mindmap: mindmap, exportPng: exportPng, truncate: truncate };
})();
