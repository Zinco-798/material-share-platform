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

  function absUrl(href) {
    try { return new URL(href, location.href).href; } catch (e) { return href; }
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
  function toast(text, url) {
    css();
    var old = document.getElementById('foToast');
    if (old) old.remove();
    var box = document.createElement('div');
    box.id = 'foToast';
    box.className = 'fo-toast';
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

  /* 对外：下载一份资料 */
  window.downloadFile = function (href, name) {
    var url = absUrl(href);
    save(url, name);
    toast('已开始下载 ' + (name || fileName(url)), url);
  };

  /* 拦截所有「新窗口打开文档」的链接 —— 内嵌预览里会被静默拦截 */
  document.addEventListener('click', function (e) {
    var el = e.target;
    var a = el && el.closest ? el.closest('a[href]') : null;
    if (!a) return;
    if (a.hasAttribute('data-no-dl')) return;
    var href = a.getAttribute('href') || '';
    if (!href || /^(#|javascript:)/i.test(href)) return;
    if (!DL_EXT.test(href.split('?')[0])) return;

    var url = absUrl(href);
    var name = a.getAttribute('download') || fileName(url);

    if (a.target === '_blank') {
      e.preventDefault();
      e.stopPropagation();
      save(url, name);
      toast('已开始下载 ' + name, url);
      return;
    }
    // 原本就是 download 链接：放行原生下载，只补一条反馈
    toast('已开始下载 ' + name, url);
  }, true);
})();
