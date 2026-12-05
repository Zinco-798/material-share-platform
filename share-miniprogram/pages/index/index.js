const materials = require('../../utils/materials')
const subjects = require('../../utils/subjects')
const categories = require('../../utils/categories')

const ALL = subjects.ALL

const EXT_MAP = {
    ppt: 'ppt', pptx: 'ppt',
    doc: 'doc', docx: 'doc',
    pdf: 'pdf',
    zip: 'zip', rar: 'zip', '7z': 'zip',
    png: 'img', jpg: 'img', jpeg: 'img', gif: 'img', webp: 'img',
    xls: 'doc', xlsx: 'doc',
}

function extOf(row) {
    let ext = String(row.file_type || '').replace(/^\./, '').toLowerCase()
    if (!ext) {
        const name = String(row.file_name || '')
        const dot = name.lastIndexOf('.')
        if (dot > -1) ext = name.slice(dot + 1).toLowerCase()
    }
    return ext
}

function dateText(value) {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value).slice(0, 10);
    const pad = (v) => (v < 10 ? '0' + v : String(v));
    return pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function decorate(row) {
    const ext = extOf(row)
    return Object.assign({}, row, {
        extText: (ext || 'file').slice(0, 4).toUpperCase(),
        extClass: EXT_MAP[ext] || '',
        dateText: dateText(row.created_at),
    })
}

Page({
    data: {
        subjects: [ALL],
        subjectIndex: 0,
        subs: [],
        sub: '',
        subAnchor: '',
        keyword: '',
        sortMode: 'latest', // latest | hot
        allRows: [],
        rows: [],
        total: 0,
        catCount: 0,
        dlTotal: 0,
        viewState: 'loading',
        errorText: '',
        offline: false,
    },

    onShow() {
        this.load();
        this.startAutoSync();
    },

    onHide() {
        this.stopAutoSync();
    },

    onUnload() {
        this.stopAutoSync();
    },

    /** 停留页内每 20 秒静默拉一次云端：有更新就无感替换，不用下拉 */
    startAutoSync() {
        this.stopAutoSync();
        this._syncTimer = setInterval(() => {
            if (wx.getStorageSync) {
                materials.listForHome({
                    onFresh: (rows) => {
                        if (this.data.viewState === 'ready') this.applyRows(rows, false);
                    },
                });
            }
        }, 20000);
    },

    stopAutoSync() {
        if (this._syncTimer) {
            clearInterval(this._syncTimer);
            this._syncTimer = null;
        }
    },

    onPullDownRefresh() {
        this.load().then(() => wx.stopPullDownRefresh());
    },

    /** 把一批资料行渲染到页面（缓存秒开 / 云端刷新都走这里） */
    applyRows(rows, offline) {
        const allRows = (rows || [])
            .filter((row) => row.status === 'APPROVED')
            .map(decorate);

        // 分类从已有资料里抽，按课程优先序排
        const seen = subjects.pick(allRows);
        const subjectList = [ALL].concat(seen);
        const subjectIndex = Math.min(this.data.subjectIndex, subjectList.length - 1);

        let dlTotal = 0;
        allRows.forEach((row) => { dlTotal += Number(row.downloads || 0); });

        this.setData({
            allRows,
            subjects: subjectList,
            subjectIndex,
            total: allRows.length,
            catCount: seen.length,
            dlTotal,
            offline: !!offline,
            viewState: 'ready',
        });
        this.syncSubs();
        this.applyFilter();
    },

    async load() {
        this.setData({ viewState: 'loading', errorText: '', offline: false });
        // 分类只是筛选项，后台加载即可，不挡住资料列表；加载完再补一次细分
        categories.load().then(() => {
            if (this.data.viewState === 'ready' && this.data.subjectIndex > 0) this.syncSubs();
        }).catch(() => {});
        const page = this;
        const result = await materials.listForHome({
            onFresh(rows) {
                // 云端内容和缓存不同：无感替换，不闪 loading
                if (page.data.viewState === 'ready') page.applyRows(rows, false);
            },
        });
        if (result.error) {
            this.setData({
                viewState: 'error',
                errorText: result.error.message || '网络异常，请稍后重试',
                rows: [],
                allRows: [],
                total: 0,
                catCount: 0,
                dlTotal: 0,
                subs: [],
                sub: '',
            });
            return;
        }
        this.applyRows(result.data, result.offline);
    },

    /** 当前课程下的细分（云端分类为准，资料里出现的未登记细分也接在后面） */
    syncSubs() {
        const subject = this.data.subjects[this.data.subjectIndex];
        if (!subject || subject === ALL) {
            this.setData({ subs: [], sub: '' });
            return;
        }
        const fromCloud = categories.namesOf(subject);
        const extra = [];
        this.data.allRows.forEach((row) => {
            if (row.subject !== subject) return;
            const s = String(row.sub_category || '').trim();
            if (s && fromCloud.indexOf(s) < 0 && extra.indexOf(s) < 0) extra.push(s);
        });
        const subs = fromCloud.concat(extra);
        const keep = subs.indexOf(this.data.sub) >= 0 ? this.data.sub : '';
        this.setData({ subs: subs, sub: keep, subAnchor: this.anchorOf(subs, keep) });
    },

    /** 让选中的细分自动滚到可见位置 */
    anchorOf(subs, sub) {
        const i = subs.indexOf(sub);
        return i >= 0 ? 'sub-' + i : 'sub-all';
    },

    applyFilter() {
        const keyword = (this.data.keyword || '').trim().toLowerCase();
        const subject = this.data.subjects[this.data.subjectIndex];
        const sub = this.data.sub || '';
        const rows = this.data.allRows.filter((row) => {
            if (subject !== ALL && row.subject !== subject) return false;
            if (sub && String(row.sub_category || '').trim() !== sub) return false;
            if (!keyword) return true;
            const text = [row.title, row.subject, row.sub_category, row.file_name, row.description]
                .join(' ').toLowerCase();
            return text.indexOf(keyword) >= 0;
        });
        if (this.data.sortMode === 'hot') {
            // 优先按云端定时任务算好的 hot_score（下载+收藏×3，含时间衰减）
            // 字段缺失时退回前端实时估算，保证旧缓存也能用
            const score = (r) => {
                if (r.hot_score !== undefined && r.hot_score !== null) return Number(r.hot_score);
                const ageDays = Math.max(0, (Date.now() - new Date(r.created_at || Date.now()).getTime()) / 86400000);
                return (Number(r.downloads || 0) + Number(r.favorites || 0) * 3) / Math.pow(ageDays + 2, 1.2);
            };
            rows.sort((a, b) => {
                const sa = score(a), sb = score(b);
                if (sb !== sa) return sb - sa;
                return String(b.updated_at || b.created_at || '').localeCompare(String(a.updated_at || a.created_at || ''));
            });
        }
        this.setData({ rows });
    },

    onSortMode(event) {
        const mode = event.currentTarget.dataset.mode === 'hot' ? 'hot' : 'latest';
        this.setData({ sortMode: mode });
        this.applyFilter();
    },

    onKeyword(event) {
        this.setData({ keyword: event.detail.value || '' });
        this.applyFilter();
    },

    clearKeyword() {
        this.setData({ keyword: '' });
        this.applyFilter();
    },

    onSubject(event) {
        this.setData({ subjectIndex: Number(event.currentTarget.dataset.i || 0), sub: '' });
        this.syncSubs();
        this.applyFilter();
    },

    onSub(event) {
        const sub = event.currentTarget.dataset.s || '';
        this.setData({ sub: sub, subAnchor: this.anchorOf(this.data.subs, sub) });
        this.applyFilter();
    },

    goUpload() {
        wx.switchTab({ url: '/pages/upload/upload' });
    },

    goMine() {
        wx.switchTab({ url: '/pages/mine/mine' });
    },

    openDetail(event) {
        const id = event.currentTarget.dataset.id;
        wx.navigateTo({ url: '/pages/detail/detail?id=' + id });
    },
});
