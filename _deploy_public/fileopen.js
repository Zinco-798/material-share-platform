/* 统一「打开资料」行为
 * 背景：pptx/docx/xlsx/zip 这类文件浏览器无法预览，原来用 target="_blank"
 * 在新的标签页打开，遇到内嵌预览窗口会直接被拦掉 —— 表现就是「点了没反应」。
 * 这里改成同窗触发浏览器原生下载（<a download>），并给出明确反馈 + 兜底取链。
 */
(function () {
  var DL_EXT = /\.(pptx|ppt|docx|doc|xlsx|xls|zip|rar|7z|tar|gz|epub)$/i;

  function fileName(url) {
    try {
      var p = decodeURIComponent(String(url).split('?')[0].split('#')[0].split('/').pop());
      return p || '资料';
    } catch (e) {
      return '资料';
    }
  }

  /* 本地 file:// 打开时，路径后面不能挂 ?sharecode=… 这类 query，
     否则浏览器会去找一个带问号的“文件名”，结果就是下载失败「没有文件」。 */
  function absUrl(href) {
    try {
      var u = new URL(href, location.href);
      if (u.protocol === 'file:') { u.search = ''; u.hash = ''; }
      return u.href;
    } catch (e) { return href; }
  }

  function save(url, name) {
    var a = document.createElement('a');
    a.href = url;
    a.download = name || fileName(url);
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); }, 0);
  }

  function css() {
    if (document.getElementById('foStyle')) return;
    var s = document.createElement('style');
    s.id = 'foStyle';
    s.textContent = [
      '.fo-toast{position:fixed;left:20px;bottom:22px;z-index:99999;display:flex;align-items:center;gap:10px;',
      'background:#0b1f16;color:#e7f7ee;font:13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;',
      'padding:11px 12px 11px 14px;border-radius:12px;box-shadow:0 14px 34px -12px rgba(4,24,16,.6);',
      'max-width:min(90vw,430px);transform:translateY(14px);opacity:0;transition:transform .26s ease,opacity .26s ease}',
      '.fo-toast.in{transform:none;opacity:1}',
      '.fo-toast.bad{background:#2b1416;color:#fdeaea}',
      '.fo-toast.bad .fo-dot{background:#f87171;box-shadow:0 0 0 3px rgba(248,113,113,.2)}',
      '.fo-toast.bad .fo-b{color:#fca5a5;border-color:rgba(252,165,165,.34);background:rgba(252,165,165,.08)}',
      '.fo-dot{width:7px;height:7px;border-radius:50%;background:#34d399;flex:0 0 auto;box-shadow:0 0 0 3px rgba(52,211,153,.18)}',
      '.fo-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.fo-b{flex:0 0 auto;font:600 12.5px/1 inherit;font-family:inherit;color:#6ee7b7;background:rgba(110,231,183,.08);',
      'border:1px solid rgba(110,231,183,.34);padding:6px 10px;border-radius:8px;cursor:pointer;transition:.18s}',
      '.fo-b:hover{background:rgba(110,231,183,.18)}',
      '@media (max-width:480px){.fo-toast{left:12px;right:12px;bottom:14px;max-width:none}}'
    ].join('');
    document.head.appendChild(s);
  }

  var timer = null;
  function toast(text, url, bad) {
    css();
    var old = document.getElementById('foToast');
    if (old) old.remove();
    var box = document.createElement('div');
    box.id = 'foToast';
    box.className = 'fo-toast' + (bad ? ' bad' : '');
    box.innerHTML = '<i class="fo-dot"></i><span class="fo-t">' + text + '</span>';
    if (url) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'fo-b';
      b.textContent = '复制链接';
      b.addEventListener('click', function () {
        var done = function () {
          b.textContent = '已复制';
          setTimeout(function () { b.textContent = '复制链接'; }, 1800);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(done, fallback);
        } else {
          fallback();
        }
        function fallback() {
          var t = document.createElement('textarea');
          t.value = url;
          t.style.cssText = 'position:fixed;left:-9999px;top:0';
          document.body.appendChild(t);
          t.select();
          try { document.execCommand('copy'); done(); } catch (e) {}
          t.remove();
        }
      });
      box.appendChild(b);
    }
    document.body.appendChild(box);
    requestAnimationFrame(function () { box.classList.add('in'); });
    clearTimeout(timer);
    timer = setTimeout(function () {
      box.classList.remove('in');
      setTimeout(function () { box.remove(); }, 300);
    }, 6000);
  }

  /* 服务器上找不到就直接说清楚，别让下载栏只留一句「没有文件」 */
  function verify(url) {
    if (!/^https?:/i.test(url)) return;
    try {
      fetch(url, { method: 'HEAD', cache: 'no-store' }).then(function (r) {
        if (r.status === 404 || r.status === 410) {
          toast('这份文件在服务器上不存在（' + r.status + '），请联系管理员补传', url, true);
        }
      }, function () {});
    } catch (e) {}
  }

  /* file:// 下浏览器不认 download 属性里的名字，会退回用地址尾段（doc001.pptx），
     这里补一句提示，免得下完对不上号。 */
  function localNote(url, name) {
    if (location.protocol !== 'file:') return '';
    var base = fileName(url);
    return base && base !== name ? '（本地保存为 ' + base + '）' : '';
  }

  /* 对外：下载一份资料 */
  window.downloadFile = function (href, name) {
    /* 云数据库文件（blobdb:）取不到可直接下载的地址，先取出内容再存盘 */
    if (window.BLOBBY && BLOBBY.isBlob(href)) {
      var n0 = name || '资料';
      BLOBBY.save(href, n0).then(function () {
        toast('已开始下载 ' + n0);
      }).catch(function (err) {
        toast(err && err.message ? err.message : '文件读取失败', '', true);
      });
      return;
    }
    var url = absUrl(href);
    var n = name || fileName(url);
    save(url, n);
    toast('已开始下载 ' + n + localNote(url, n), url);
    verify(url);
  };

  /* 拦截所有「新窗口打开文档」的链接 —— 内嵌预览里会被静默拦截 */
  document.addEventListener('click', function (e) {
    var el = e.target;
    var a = el && el.closest ? el.closest('a[href]') : null;
    if (!a) return;
    if (a.hasAttribute('data-no-dl')) return;
    var href = a.getAttribute('href') || '';
    /* 云数据库文件没有扩展名，靠前缀识别 */
    if (window.BLOBBY && BLOBBY.isBlob(href)) {
      e.preventDefault();
      e.stopPropagation();
      window.downloadFile(href, a.getAttribute('download') || a.dataset.name || '资料');
      return;
    }
    if (!href || /^(#|javascript:)/i.test(href)) return;
    if (!DL_EXT.test(href.split('?')[0])) return;

    var url = absUrl(href);
    var name = a.getAttribute('download') || fileName(url);

    if (a.target === '_blank') {
      e.preventDefault();
      e.stopPropagation();
      save(url, name);
      toast('已开始下载 ' + name + localNote(url, name), url);
      verify(url);
      return;
    }
    // 原本就是 download 链接：放行原生下载，只补一条反馈
    toast('已开始下载 ' + name + localNote(url, name), url);
    verify(url);
  }, true);
})();
