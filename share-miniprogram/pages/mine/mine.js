const auth = require('../../utils/auth')
const materials = require('../../utils/materials')

const EXT_MAP = {
    ppt: 'ppt', pptx: 'ppt',
    doc: 'doc', docx: 'doc',
    pdf: 'pdf',
    zip: 'zip', rar: 'zip', '7z': 'zip',
    png: 'img', jpg: 'img', jpeg: 'img',
    xls: 'doc', xlsx: 'doc',
}

function decorate(row) {
    let ext = String(row.file_type || '').replace(/^\./, '').toLowerCase()
    if (!ext) {
        const name = String(row.file_name || '')
        const dot = name.lastIndexOf('.')
        if (dot > -1) ext = name.slice(dot + 1).toLowerCase()
    }
    return Object.assign({}, row, {
        extText: (ext || 'file').slice(0, 4).toUpperCase(),
        extClass: EXT_MAP[ext] || '',
        online: row.status === 'APPROVED',
    })
}

Page({
    data: {
        user: null,
        rows: [],
        stats: { count: 0, downloads: 0, online: 0 },
        checking: true,
        viewState: 'loading',
        errorText: '',
        acting: '',
    },

    onShow() {
        this.refresh();
    },

    onPullDownRefresh() {
        this.refresh().then(() => wx.stopPullDownRefresh());
    },

    async refresh() {
        this.setData({ viewState: 'loading', errorText: '' });
        const user = await auth.currentUser() || auth.cachedUser();
        if (!user) {
            this.setData({ user: null, rows: [], checking: false, viewState: 'ready' });
            return;
        }
        this.setData({ user: user, checking: false });
        const result = await materials.list();
        if (result.error) {
            this.setData({
                viewState: 'error',
                errorText: result.error.message || '加载失败',
                rows: [],
            });
            return;
        }
        const rows = (result.data || [])
            .filter((row) => String(row.owner_id) === String(user.id))
            .map(decorate);
        const downloads = rows.reduce((sum, row) => sum + Number(row.downloads || 0), 0);
        const online = rows.filter((row) => row.status === 'APPROVED').length;
        this.setData({
            rows: rows,
            stats: { count: rows.length, downloads: downloads, online: online },
            viewState: 'ready',
        });
    },

    findRow(id) {
        return this.data.rows.find((row) => String(row.id) === String(id));
    },

    /* ---------- 上下架 ---------- */
    async toggleStatus(e) {
        const row = this.findRow(e.currentTarget.dataset.id);
        if (!row || this.data.acting) return;
        const next = row.status === 'APPROVED' ? 'HIDDEN' : 'APPROVED';
        this.setData({ acting: row.id });
        const result = await materials.update(row.id, {
            status: next,
            updated_at: new Date().toISOString(),
        });
        this.setData({ acting: '' });
        if (result.error || !result.data) {
            this.setData({ errorText: result.error ? result.error.message : '状态更新失败' });
            return;
        }
        wx.showToast({ title: next === 'APPROVED' ? '已重新上架' : '已下架', icon: 'none' });
        this.refresh();
    },

    /* ---------- 删除 ---------- */
    remove(e) {
        const row = this.findRow(e.currentTarget.dataset.id);
        if (!row) return;
        wx.showModal({
            title: '删除这份资料？',
            content: '「' + row.title + '」删除后其他同学就看不到了，且无法恢复。',
            confirmText: '删除',
            confirmColor: '#dc2626',
            success: async (res) => {
                if (!res.confirm) return;
                this.setData({ acting: row.id });
                const result = await materials.remove(row.id);
                this.setData({ acting: '' });
                if (result.error) {
                    this.setData({ errorText: result.error.message || '删除失败' });
                    return;
                }
                wx.showToast({ title: '已删除', icon: 'none' });
                this.refresh();
            },
        });
    },

    /* ---------- 跳转 ---------- */
    openDetail(e) {
        wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id });
    },

    goUpload() {
        wx.switchTab({ url: '/pages/upload/upload' });
    },

    goGuestbook() {
        wx.navigateTo({ url: '/pages/guestbook/guestbook' });
    },

    goApplyCategory() {
        wx.navigateTo({ url: '/pages/category-apply/category-apply' });
    },

    goLogin() {
        wx.navigateTo({ url: '/pages/login/login' });
    },

    goAccount() {
        wx.navigateTo({ url: '/pages/login/login' });
    },

    goSettings() {
        wx.navigateTo({ url: '/pages/settings/settings' });
    },

    goSquare() {
        wx.switchTab({ url: '/pages/index/index' });
    },
});
