/* 云数据库文件（blobdb:）解析器
 *
 * 背景：网页端只有 webapp access key，没有用户登录凭证，云存储接口
 * （/.cloud/storage/...）一律返回 401 MISSING_CREDENTIALS，所以管理端
 * 之前的上传必然失败。改成把文件 base64 存进 share_file_blobs（实测
 * 单文件 20MB 可入库），资料行的 file_path 记为 blobdb:<file_key>。
 *
 * 这里负责把 blobdb: 地址解析成浏览器能用的 objectURL，供下载与预览复用。
 */
(function () {
  var REST = (window.SHARE_API_BASE || 'https://mp-api.app.workbuddy.host') + '/.cloud/database/rest';
  var KEY = 'wbpk_DO4euFLjpguX0gcm7e7sku_WsON6cIPzM503q4W0q3JoL05SUuD15l8';
  var PREFIX = 'blobdb:';
  var MIME = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
    txt: 'text/plain;charset=utf-8', md: 'text/markdown;charset=utf-8',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml'
  };
  var cache = {};

  function keyOf(path) {
    var p = String(path || '');
    if (p.indexOf(PREFIX) !== 0) return '';
    return p.slice(PREFIX.length).split('?')[0];
  }

  function extOf(path, name) {
    var s = String(name || path || '').split('?')[0];
    var dot = s.lastIndexOf('.');
    return dot > 0 ? s.slice(dot + 1).toLowerCase() : '';
  }

  function toBytes(b64) {
    var bin = atob(String(b64).replace(/\s/g, ''));
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  function fetchRow(key) {
    var url = REST + '/share_file_blobs?select=content,content_type&file_key=eq.' + encodeURIComponent(key);
    return fetch(url, { headers: { 'x-wb-webapp-access-key': KEY } })
      .then(function (r) {
        if (!r.ok) throw new Error('读取文件失败（HTTP ' + r.status + '）');
        return r.json();
      })
      .then(function (rows) {
        var row = rows && rows[0];
        if (!row || !row.content) throw new Error('这份文件的内容没找到，可能已被清理');
        return row;
      });
  }

  window.BLOBBY = {
    prefix: PREFIX,
    isBlob: function (path) { return keyOf(path) !== ''; },

    /** blobdb:xxx -> Promise<objectURL>，同一文件只取一次 */
    url: function (path, name) {
      var key = keyOf(path);
      if (!key) return Promise.reject(new Error('不是云数据库文件'));
      if (cache[key]) return Promise.resolve(cache[key]);
      return fetchRow(key).then(function (row) {
        var type = row.content_type || MIME[extOf(key, name)] || 'application/octet-stream';
        var blob = new Blob([toBytes(row.content)], { type: type });
        cache[key] = URL.createObjectURL(blob);
        return cache[key];
      });
    },

    /** 直接下载 */
    save: function (path, name) {
      var self = this;
      return self.url(path, name).then(function (objUrl) {
        var a = document.createElement('a');
        a.href = objUrl;
        a.download = name || keyOf(path).split('/').pop() || '资料';
        a.rel = 'noopener';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { a.remove(); }, 0);
        return true;
      });
    },

    /** 存一份文件到云数据库，返回 file_key */
    put: function (file) {
      var ext = extOf('', file.name) || 'bin';
      var key = 'up/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      return new Promise(function (resolve, reject) {
        var fr = new FileReader();
        fr.onerror = function () { reject(new Error('文件读取失败')); };
        fr.onload = function () {
          var b64 = String(fr.result || '').split(',')[1] || '';
          if (!b64) return reject(new Error('文件读取失败'));
          fetch(REST + '/share_file_blobs', {
            method: 'POST',
            headers: {
              'x-wb-webapp-access-key': KEY,
              'Content-Type': 'application/json',
              'Prefer': 'return=minimal'
            },
            body: JSON.stringify([{
              file_key: key,
              content: b64,
              content_type: file.type || MIME[ext] || 'application/octet-stream',
              updated_at: new Date().toISOString()
            }])
          }).then(function (r) {
            if (!r.ok) throw new Error('文件保存失败（HTTP ' + r.status + '）');
            resolve(key);
          }).catch(reject);
        };
        fr.readAsDataURL(file);
      });
    },

    /** 上传失败时把已经写进去的内容删掉（走 SQL 通道的替代：REST 删除无效，只能置空） */
    drop: function (key) {
      if (!key) return Promise.resolve();
      return fetch(REST + '/share_file_blobs?file_key=eq.' + encodeURIComponent(key), {
        method: 'DELETE',
        headers: { 'x-wb-webapp-access-key': KEY }
      }).catch(function () {});
    }
  };
})();
