const auth = require('../../utils/auth')
const categories = require('../../utils/categories')

Page({
    data: {
        checking: true,
        user: null,
        subjects: [],
        subject: '',
        newLevel: false,
        name: '',
        note: '',
        errorText: '',
        submitting: false,
        done: false,
    },

    onLoad(options) {
        const pre = decodeURIComponent((options && options.subject) || '');
        this.init(pre);
    },

    async init(pre) {
        const user = await auth.currentUser();
        await categories.load();
        const tree = categories.tree();
        const subjects = tree.level1.map((c) => c.name);
        const subject = subjects.indexOf(pre) >= 0 ? pre : (subjects[0] || '');
        this.setData({
            checking: false,
            user: user,
            subjects: subjects,
            subject: subject,
        });
    },

    onName(e) {
        this.setData({ name: e.detail.value || '', errorText: '' });
    },

    onNote(e) {
        this.setData({ note: e.detail.value || '' });
    },

    pickSubject(e) {
        const name = e.currentTarget.dataset.s || '';
        this.setData({ subject: name, newLevel: false });
    },

    pickNewLevel() {
        this.setData({ newLevel: true });
    },

    async submit() {
        if (this.data.submitting) return;
        const name = (this.data.name || '').trim();
        if (!name) {
            this.setData({ errorText: '先填分类名称' });
            return;
        }
        if (name.length < 2) {
            this.setData({ errorText: '分类名称至少 2 个字' });
            return;
        }
        this.setData({ submitting: true, errorText: '' });
        const user = this.data.user;
        const result = await categories.apply({
            name: name,
            subject: this.data.newLevel ? '' : this.data.subject,
            note: this.data.note,
            by: (user && (user.name || user.email)) || '',
        });
        if (result.error) {
            this.setData({
                submitting: false,
                errorText: result.error.message || '提交失败，稍后再试',
            });
            return;
        }
        this.setData({ submitting: false, done: true });
    },

    goBack() {
        const pages = getCurrentPages();
        if (pages.length > 1) wx.navigateBack();
        else wx.switchTab({ url: '/pages/upload/upload' });
    },

    goApplyAgain() {
        this.setData({ done: false, name: '', note: '' });
    },

    goLogin() {
        wx.navigateTo({ url: '/pages/login/login' });
    },
});
