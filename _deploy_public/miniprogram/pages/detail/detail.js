const { cloud } = require('../../utils/cloud')
const materials = require('../../utils/materials')
const auth = require('../../utils/auth')

const EXT_MAP = {
    ppt: 'ppt', pptx: 'ppt',
    doc: 'doc', docx: 'doc',
    pdf: 'pdf',
    zip: 'zip', rar: 'zip', '7z': 'zip',
    png: 'img', jpg: 'img', jpeg: 'img',
    xls: 'doc', xlsx: 'doc',
}

/** 老静态文件不在云存储里，直接拼站点的完整地址 */
function staticUrl(path) {
    const p = String(path || '').trim();
    if (/^https?:\/\//i.test(p)) return p;
    if (/^files\//i.test(p)) return 'https://material-share-mini.app.workbuddy.host/' + p;
    return '';
}

/** 老静态文件已按文件名备份到云数据库 share_file_blobs，小程序从 mp-api 域名取，绕开 downloadFile 域名限制 */
function staticBlobKey(path) {
    const p = String(path || '').trim();
    /* 网页端管理后台新上传的资料：file_path = blobdb:<file_key> */
    if (p.indexOf('blobdb:') === 0) return p.slice(7).split('?')[0];
    let m = p.match(/\/files\/([^?#]+)/i);
    if (!m && /^files\//i.test(p)) m = p.match(/^files\/([^?#]+)/i);
    if (!m) return '';
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
}

function blobLocalPath(key) {
    const safe = String(key || 'file').replace(/[^a-zA-Z0-9_.-]/g, '_');
    return wx.env.USER_DATA_PATH + '/blob-' + safe;
}

/** 从云数据库取 base64 内容，写到本地临时文件后交给微信预览；同一文件只写一次 */
async function loadBlobFile(key) {
    if (!key) return '';
    const local = blobLocalPath(key);
    try {
        wx.getFileSystemManager().accessSync(local);
        return local;
    } catch (e) {}
    const result = await cloud.database.from('share_file_blobs')
        .select('content')
        .eq('file_key', key)
        .maybeSingle();
    if (result.error || !result.data || !result.data.content) return '';
    const buf = wx.base64ToArrayBuffer(String(result.data.content).replace(/\s/g, ''));
    try {
        wx.getFileSystemManager().writeFileSync(local, buf);
        return local;
    } catch (e) {
        return '';
    }
}

/** 下载二进制到本地，再用微信自带文档预览打开 */
function downloadDocument(url) {
    return new Promise((resolve, reject) => {
        wx.downloadFile({
            url: url,
            success(res) {
                if (res.statusCode === 200 && res.tempFilePath) resolve(res.tempFilePath);
                else reject(new Error('HTTP ' + res.statusCode));
            },
            fail: reject,
        });
    });
}

/** downloadFile 域名被拦时的兜底：request 取二进制后写入本地临时文件 */
function requestDocument(url, ext) {
    return new Promise((resolve, reject) => {
        wx.request({
            url: url,
            method: 'GET',
            responseType: 'arraybuffer',
            success(res) {
                if (res.statusCode !== 200 || !(res.data instanceof ArrayBuffer)) {
                    reject(new Error('HTTP ' + res.statusCode));
                    return;
                }
                const filePath = wx.env.USER_DATA_PATH + '/preview-' + Date.now() + '.' + (ext || 'bin');
                wx.getFileSystemManager().writeFile({
                    filePath: filePath,
                    data: res.data,
                    success: () => resolve(filePath),
                    fail: reject,
                });
            },
            fail: reject,
        });
    });
}

function decorate(row) {
    if (!row) return row
    let ext = String(row.file_type || '').replace(/^\./, '').toLowerCase()
    if (!ext) {
        const name = String(row.file_name || '')
        const dot = name.lastIndexOf('.')
        if (dot > -1) ext = name.slice(dot + 1).toLowerCase()
    }
    const images = Array.isArray(row.images) ? row.images.filter(Boolean) : []
    return Object.assign({}, row, {
        ext: ext,
        extText: (ext || 'file').slice(0, 4).toUpperCase(),
        extClass: EXT_MAP[ext] || '',
        images: images,
        imageCount: images.length,
        canPreviewImage: images.length > 0 || ['jpg', 'jpeg', 'png', 'gif', 'webp'].indexOf(ext) >= 0,
    })
}

Page({
    data: {
        id: null,
        row: null,
        viewState: 'loading',
        errorText: '',
        opening: false,
    },

    onLoad(options) {
        this.setData({
            id: options && options.id ? options.id : null,
            autoOpen: !!(options && options.autoOpen === '1'),
        });
        this.load();
    },


    onShareAppMessage() {
        const row = this.data.row;
        return {
            title: row ? row.title : '星链 · 课程资料',
            path: '/pages/detail/detail?id=' + (this.data.id || ''),
        };
    },

    onShareTimeline() {
        const row = this.data.row;
        return {
            title: row ? row.title : '星链 · 课程资料',
            query: 'id=' + (this.data.id || ''),
        };
    },

    async load() {
        if (!this.data.id) {
            this.setData({ viewState: 'error', errorText: '缺少资料编号' });
            return;
        }
        this.setData({ viewState: 'loading', errorText: '' });
        const result = await materials.get(this.data.id);
        if (result.error || !result.data) {
            this.setData({
                viewState: 'error',
                errorText: result.error ? (result.error.message || '读取失败') : '资料不存在',
            });
            return;
        }
        this.setData({ row: decorate(result.data), viewState: 'ready' });
        // 从登录页回跳过来，资料加载完就自动接着下载
        if (this.data.autoOpen) {
            this.setData({ autoOpen: false });
            this.openFile();
        }
    },

    /* ---------- 打开 / 下载 ---------- */
    /** 网页预览链接：试用版小程序不能配置 web-view 业务域名，改为复制给浏览器打开 */
    openPreview() {
        const row = this.data.row;
        if (!row) return;
        const path = (row.file_path || (row.images && row.images[0]) || '').trim();
        if (!path) {
            this.setData({ errorText: '这份资料没有附带文件，暂时无法预览' });
            return;
        }
        const fileUrl = /^https?:\/\//i.test(path)
            ? path
            : (/^files\//i.test(path)
                ? 'https://material-share-mini.app.workbuddy.host/' + path
                : path);
        const pv = 'https://material-share-mini.app.workbuddy.host/preview.html?'
            + 'u=' + encodeURIComponent(fileUrl)
            + '&n=' + encodeURIComponent(row.file_name || row.title || '资料')
            + '&sharecode=CLPGWIEOQR';
        wx.setClipboardData({
            data: pv,
            success: () => {
                wx.showModal({
                    title: '请在浏览器打开',
                    content: '微信内不支持直接预览这类文件，链接已复制，粘贴到浏览器即可查看。',
                    showCancel: false,
                });
            },
            fail: () => {
                wx.showModal({ title: '查看链接', content: pv, showCancel: false });
            },
        });
        materials.bumpDownload(row);
    },

    /** 云存储路径取签名地址；老的 files/ 静态文件用站点完整地址 */
    async resolveUrl(path) {
        const p = String(path || '').trim();
        if (/^https?:\/\//i.test(p)) return p;
        if (/^files\//i.test(p)) return staticUrl(p);
        if (!/^(users|shared)\//i.test(p)) return '';
        const signed = await cloud.storage.createSignedUrl(p, 600);
        if (signed.error || !signed.data) return '';
        return signed.data.signedUrl || signed.data.url || '';
    },

    /** 图片优先从云数据库 blob 落成本地文件；云存储图片继续走签名地址 */
    async imageUrl(path) {
        const p = String(path || '').trim();
        const key = staticBlobKey(p);
        if (key) {
            const local = await loadBlobFile(key);
            if (local) return local;
        }
        if (/^https?:\/\//i.test(p)) return p;
        if (/^files\//i.test(p)) return 'https://material-share-mini.app.workbuddy.host/' + p;
        return this.resolveUrl(p);
    },

    async openFile() {
        const row = this.data.row;
        if (!row || this.data.opening) return;
        const hasFile = !!(row.file_path || (row.images && row.images.length));
        if (!hasFile) {
            this.setData({ errorText: '这份资料只同步了标题和分类，没有附带文件。' });
            return;
        }

        /* 下载/预览先登录：启动已强制登录，这里只兜底老会话 */
        const user = await auth.currentUser() || auth.cachedUser();
        if (!user) {
            const redirect = '/pages/detail/detail?id=' + encodeURIComponent(this.data.id || '') + '&autoOpen=1';
            wx.navigateTo({ url: '/pages/login/login?redirect=' + encodeURIComponent(redirect) });
            return;
        }
        this.setData({ errorText: '', opening: true });

        /* 图片资料：云端上传的图片走全屏预览，可左右滑 */
        if (row.canPreviewImage) {
            wx.showLoading({ title: '正在加载图片', mask: true });
            const urls = [];
            const paths = row.images && row.images.length ? row.images : (row.file_path ? [row.file_path] : []);
            for (let i = 0; i < paths.length; i += 1) {
                const url = await this.imageUrl(paths[i]);
                if (url) urls.push(url);
            }
            wx.hideLoading();
            this.setData({ opening: false });
            if (!urls.length) {
                // 图片链接拿不到就退回内嵌网页预览，不让用户看到报错
                this.openPreview();
                return;
            }
            wx.previewImage({ urls: urls, current: urls[0] });
            await materials.bumpDownload(row);
            return;
        }

        /* 文档：老资料先从云数据库 blob 落到本地，新云存储资料继续走下载/打开 */
        const path = (row.file_path || '').trim();
        const ext = row.ext || '';
        const fileType = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'].indexOf(ext) >= 0 ? ext : 'pdf';
        const blobKey = staticBlobKey(path);
        wx.showLoading({ title: '正在打开', mask: true });
        try {
            let localPath = '';
            if (blobKey) {
                try { localPath = await loadBlobFile(blobKey); } catch (e) {}
            }
            if (!localPath) {
                const fileUrl = path ? await this.resolveUrl(path) : '';
                if (fileUrl) {
                    try {
                        localPath = await downloadDocument(fileUrl);
                    } catch (e) {
                        localPath = await requestDocument(fileUrl, ext);
                    }
                }
            }
            if (localPath) {
                await new Promise((resolve, reject) => {
                    wx.openDocument({
                        filePath: localPath,
                        fileType: fileType,
                        showMenu: true,
                        success: resolve,
                        fail: reject,
                    });
                });
                this.setData({ opening: false });
                wx.hideLoading();
                await materials.bumpDownload(row);
                return;
            }
        } catch (e) {
            // 下载或打开失败就走浏览器链接兜底
        }
        wx.hideLoading();
        this.setData({ opening: false });
        this.openPreview();
    },

    /* ---------- 跳转 ---------- */
    goIndex() {
        wx.switchTab({
            url: '/pages/index/index',
            fail: () => wx.navigateBack(),
        });
    },

    goMine() {
        wx.switchTab({ url: '/pages/mine/mine' });
    },

    goLogin() {
        wx.navigateTo({ url: '/pages/login/login' });
    },
});
