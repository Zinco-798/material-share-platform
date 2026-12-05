const { cloud } = require('../../utils/cloud')
const auth = require('../../utils/auth')
const materials = require('../../utils/materials')
const subjects = require('../../utils/subjects')
const categories = require('../../utils/categories')

const DEFAULT_SUBJECTS = subjects.ORDER.slice()

const MAX_IMAGES = 9

const MIME = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    txt: 'text/plain',
    md: 'text/markdown',
    zip: 'application/zip',
    rar: 'application/vnd.rar',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
}

const EXT_MAP = {
    ppt: 'ppt', pptx: 'ppt',
    doc: 'doc', docx: 'doc',
    pdf: 'pdf',
    zip: 'zip', rar: 'zip', '7z': 'zip',
    png: 'img', jpg: 'img', jpeg: 'img', gif: 'img', webp: 'img',
    xls: 'doc', xlsx: 'doc',
}

const EMPTY_FILE = {
    fileName: '',
    fileSize: 0,
    fileSizeText: '',
    fileType: '',
    extClass: '',
    tempFilePath: '',
}

function formatSize(n) {
    if (!n) return '0 B'
    if (n < 1024) return n + ' B'
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB'
    return (n / 1024 / 1024).toFixed(1) + ' MB'
}

function stripExt(name) {
    const dot = name.lastIndexOf('.')
    return dot > 0 ? name.slice(0, dot) : name
}

/**
 * 小程序 SDK 的 fetch 不支持 ArrayBuffer/FormData body，
 * 所以走「签名上传地址 + wx.request arraybuffer」这条原生路径。
 */
async function uploadBuffer(path, body, contentType) {
    const signed = await cloud.storage.createSignedUploadUrl(path, { upsert: false })
    if (signed.error || !signed.data || !signed.data.signedUrl) {
        throw new Error(signed.error ? signed.error.message : '获取上传地址失败')
    }
    return new Promise((resolve, reject) => {
        wx.request({
            url: signed.data.signedUrl,
            method: 'PUT',
            data: body,
            header: {
                'Content-Type': contentType || 'application/octet-stream',
                'Cache-Control': 'max-age=3600',
                'x-upsert': 'false',
            },
            success(res) {
                if (res.statusCode >= 200 && res.statusCode < 300) resolve(path)
                else reject(new Error('上传失败（HTTP ' + res.statusCode + '）'))
            },
            fail(err) {
                reject(new Error(err.errMsg || '上传失败'))
            },
        })
    })
}

/** 从临时路径里取扩展名，微信图片临时路径带 .jpg/.png，取不到就按 jpg 处理 */
function extOfPath(path) {
    const clean = String(path || '').split('?')[0]
    const dot = clean.lastIndexOf('.')
    if (dot < 0) return 'jpg'
    const ext = clean.slice(dot + 1).toLowerCase()
    return /^[a-z0-9]{2,5}$/.test(ext) ? ext : 'jpg'
}

Page({
    data: {
        user: null,
        checking: true,
        subjects: DEFAULT_SUBJECTS,
        subject: DEFAULT_SUBJECTS[0],
        subs: [],
        sub: '',
        title: '',
        description: '',
        // 单个文件
        fileName: '',
        fileSize: 0,
        fileSizeText: '',
        fileType: '',
        extClass: '',
        tempFilePath: '',
        // 图片（与文件二选一）
        images: [],
        imageTotalText: '',
        maxImages: MAX_IMAGES,
        progressText: '',
        errorText: '',
        submitting: false,
    },

    onShow() {
        this.init();
    },

    async init() {
        const user = await auth.currentUser();
        this.setData({ user: user, checking: false });
        if (user) {
            await categories.load();
            this.loadSubjects();
        }
    },

    /** 分类优先取云端已有资料里出现过的，兜底用默认清单 */
    async loadSubjects() {
        const result = await materials.list();
        if (result.error) return;
        const seen = subjects.pick(result.data);
        const list = (seen.length ? seen : DEFAULT_SUBJECTS.slice()).slice(0, 10);
        if (list.indexOf(subjects.FALLBACK) < 0) list.push(subjects.FALLBACK);
        const keep = list.indexOf(this.data.subject);
        this.setData({
            subjects: list,
            subject: keep >= 0 ? this.data.subject : list[0],
        });
        this.syncSubs();
    },

    /** 切换课程时刷新它下面的细分 */
    syncSubs() {
        const subs = categories.namesOf(this.data.subject);
        const keep = subs.indexOf(this.data.sub) >= 0 ? this.data.sub : '';
        this.setData({ subs: subs, sub: keep });
    },

    /* ---------- 表单 ---------- */
    onTitle(e) {
        this.setData({ title: e.detail.value || '', errorText: '' });
    },

    onDescription(e) {
        this.setData({ description: e.detail.value || '' });
    },

    pickSubject(e) {
        this.setData({ subject: e.currentTarget.dataset.s, sub: '' });
        this.syncSubs();
    },

    pickSub(e) {
        this.setData({ sub: e.currentTarget.dataset.s || '' });
    },

    /** 细分不够用 → 提交新增分类申请 */
    goApplyCategory() {
        wx.navigateTo({
            url: '/pages/category-apply/category-apply?subject=' + encodeURIComponent(this.data.subject || ''),
        });
    },

    /* ---------- 选文件 ---------- */
    chooseFile() {
        wx.chooseMessageFile({
            count: 1,
            type: 'file',
            success: (res) => {
                const file = res.tempFiles && res.tempFiles[0];
                if (!file) return;
                const name = file.name || '未命名文件';
                const dot = name.lastIndexOf('.');
                const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : 'bin';
                if (file.size > 20 * 1024 * 1024) {
                    this.setData({ errorText: '文件超过 20MB，建议压缩后再传' });
                    return;
                }
                this.setData(Object.assign({}, EMPTY_FILE, {
                    fileName: name,
                    fileSize: file.size,
                    fileSizeText: formatSize(file.size),
                    fileType: ext.toUpperCase(),
                    extClass: EXT_MAP[ext] || '',
                    tempFilePath: file.path,
                    title: this.data.title || stripExt(name),
                    // 文件和图片二选一，选文件就清掉图片
                    images: [],
                    imageTotalText: '',
                    errorText: '',
                }));
            },
            fail: () => {},
        });
    },

    clearFile() {
        this.setData(EMPTY_FILE);
    },

    /* ---------- 选图片 ---------- */
    chooseFromAlbum() {
        this.pickImages(['album']);
    },

    chooseFromCamera() {
        this.pickImages(['camera']);
    },

    pickImages(sourceType) {
        const remain = MAX_IMAGES - this.data.images.length;
        if (remain <= 0) {
            wx.showToast({ title: '最多 ' + MAX_IMAGES + ' 张', icon: 'none' });
            return;
        }
        wx.chooseMedia({
            count: remain,
            mediaType: ['image'],
            sourceType: sourceType,
            sizeType: ['compressed'],
            success: (res) => {
                const picked = (res.tempFiles || []).map((file) => {
                    const size = file.size || 0;
                    return {
                        path: file.tempFilePath,
                        size: size,
                        sizeText: formatSize(size),
                        ext: extOfPath(file.tempFilePath),
                    };
                }).filter((item) => {
                    if (item.size > 20 * 1024 * 1024) {
                        this.setData({ errorText: '单张图片超过 20MB，已自动跳过' });
                        return false;
                    }
                    return true;
                });
                if (!picked.length) return;

                const images = this.data.images.concat(picked).slice(0, MAX_IMAGES);
                let total = 0;
                images.forEach((item) => { total += item.size; });

                this.setData(Object.assign({}, EMPTY_FILE, {
                    images: images,
                    imageTotalText: images.length + ' 张 · ' + formatSize(total),
                    errorText: '',
                }));
            },
            fail: () => {},
        });
    },

    removeImage(e) {
        const index = Number(e.currentTarget.dataset.i);
        const images = this.data.images.slice();
        images.splice(index, 1);
        let total = 0;
        images.forEach((item) => { total += item.size; });
        this.setData({
            images: images,
            imageTotalText: images.length ? images.length + ' 张 · ' + formatSize(total) : '',
        });
    },

    previewImage(e) {
        const index = Number(e.currentTarget.dataset.i);
        const urls = this.data.images.map((item) => item.path);
        if (!urls.length) return;
        wx.previewImage({ urls: urls, current: urls[index] });
    },

    readArrayBuffer(path) {
        return new Promise((resolve, reject) => {
            wx.getFileSystemManager().readFile({
                filePath: path,
                success: (res) => resolve(res.data),
                fail: (error) => reject(error),
            });
        });
    },

    /** 逐张上传，返回云端对象路径 */
    async uploadImage(image, uid, index) {
        const objectName = 'materials/' + Date.now() + '_' + Math.random().toString(36).slice(2)
            + '_' + index + '.' + image.ext;
        const path = cloud.storage.sharedPath(uid, objectName);
        const body = await this.readArrayBuffer(image.path);
        try {
            return await uploadBuffer(path, body, MIME[image.ext] || 'image/jpeg');
        } catch (err) {
            throw new Error('第 ' + (index + 1) + ' 张图片上传失败：' + (err && err.message ? err.message : '未知错误'));
        }
    },

    /* ---------- 提交 ---------- */
    async submit() {
        if (this.data.submitting) return;
        const title = (this.data.title || '').trim();
        const images = this.data.images || [];
        const isImageMode = images.length > 0;

        if (!title) {
            this.setData({ errorText: '先给这份资料起个标题' });
            return;
        }
        if (!isImageMode && !this.data.tempFilePath) {
            this.setData({ errorText: '还没选内容，选一份文件或者传几张图片' });
            return;
        }
        const user = await auth.currentUser() || auth.cachedUser();
        if (!user) {
            wx.navigateTo({
                url: '/pages/login/login?redirect=' + encodeURIComponent('/pages/upload/upload'),
            });
            return;
        }

        this.setData({ submitting: true, errorText: '', progressText: '' });
        try {
            let payloadFile;

            if (isImageMode) {
                const paths = [];
                for (let i = 0; i < images.length; i += 1) {
                    this.setData({
                        progressText: '上传图片 ' + (i + 1) + '/' + images.length,
                    });
                    wx.showLoading({ title: '上传 ' + (i + 1) + '/' + images.length, mask: true });
                    paths.push(await this.uploadImage(images[i], user.id, i));
                }
                let total = 0;
                images.forEach((item) => { total += item.size; });
                payloadFile = {
                    file_path: paths[0],
                    file_name: title + '.' + images[0].ext,
                    file_type: images[0].ext.toUpperCase(),
                    file_size: total,
                    images: paths,
                };
            } else {
                wx.showLoading({ title: '正在上传', mask: true });
                const ext = (this.data.fileType || 'BIN').toLowerCase();
                const objectName = 'materials/' + Date.now() + '_' + Math.random().toString(36).slice(2) + '.' + ext;
                const path = cloud.storage.sharedPath(user.id, objectName);
                const body = await this.readArrayBuffer(this.data.tempFilePath);
                await uploadBuffer(path, body, MIME[ext] || 'application/octet-stream');
                payloadFile = {
                    file_path: path,
                    file_name: this.data.fileName,
                    file_type: this.data.fileType,
                    file_size: this.data.fileSize,
                    images: [],
                };
            }

            wx.showLoading({ title: '正在保存', mask: true });
            const created = await materials.create({
                title: title,
                subject: this.data.subject,
                sub_category: this.data.sub || '',
                description: (this.data.description || '').trim(),
                file_type: payloadFile.file_type,
                file_name: payloadFile.file_name,
                file_path: payloadFile.file_path,
                file_size: payloadFile.file_size,
                images: payloadFile.images,
                owner_name: user.name || null,
                status: 'APPROVED',
                updated_at: new Date().toISOString(),
            });
            if (created.error || !created.data) {
                throw new Error(created.error ? created.error.message : '资料保存失败');
            }
            wx.hideLoading();
            this.setData(Object.assign({}, EMPTY_FILE, {
                submitting: false,
                progressText: '',
                title: '',
                description: '',
                images: [],
                imageTotalText: '',
            }));
            // 清掉首页缓存，回到广场时立刻拉到最新数据
            if (materials.invalidateHome) materials.invalidateHome();
            wx.showToast({ title: '上传成功', icon: 'success' });
            setTimeout(() => {
                wx.navigateTo({ url: '/pages/detail/detail?id=' + created.data.id });
            }, 600);
        } catch (error) {
            wx.hideLoading();
            this.setData({
                submitting: false,
                progressText: '',
                errorText: error && error.message ? error.message : '上传失败，请稍后重试',
            });
        }
    },

    goLogin() {
        wx.navigateTo({ url: '/pages/login/login' });
    },

    goSquare() {
        wx.switchTab({ url: '/pages/index/index' });
    },
});
