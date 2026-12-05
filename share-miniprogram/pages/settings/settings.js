const auth = require('../../utils/auth')
const materials = require('../../utils/materials')

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** 微信头像组件返回临时路径，读成 base64 才能保存到本地资料 */
function readAvatar(path) {
    return new Promise((resolve, reject) => {
        wx.getFileSystemManager().readFile({
            filePath: path,
            encoding: 'base64',
            success(res) {
                if (res.data.length > 250000) {
                    reject(new Error('头像图片太大，换一张小点的'));
                    return;
                }
                const mime = /\.png$/i.test(path) ? 'image/png' : 'image/jpeg';
                resolve('data:' + mime + ';base64,' + res.data);
            },
            fail: reject,
        });
    });
}

function initialOf(email, nickname) {
    const text = String(email || nickname || '').trim();
    return text ? text.charAt(0).toUpperCase() : '同';
}

Page({
    data: {
        user: null,
        nickname: '',
        email: '',
        initial: '同',
        avatarUrl: '',
        checking: true,
        saving: false,
        errorText: '',
    },

    async onLoad() {
        const user = await auth.currentUser() || auth.cachedUser();
        if (!user) {
            wx.showToast({ title: '请先登录', icon: 'none' });
            setTimeout(() => wx.navigateTo({ url: '/pages/login/login' }), 500);
            return;
        }
        this.setData({
            user: user,
            nickname: user.nickname || '',
            email: user.email || '',
            initial: initialOf(user.email, user.nickname),
            avatarUrl: user.avatarUrl || '',
            checking: false,
        });
    },

    onNick(e) {
        const nickname = e.detail.value || '';
        this.setData({ nickname: nickname, initial: initialOf(this.data.email, nickname), errorText: '' });
    },

    onEmail(e) {
        const email = e.detail.value || '';
        this.setData({ email: email, initial: initialOf(email, this.data.nickname), errorText: '' });
    },

    /** 微信头像：官方 chooseAvatar 组件授权后带回临时文件 */
    async onWxAvatar(e) {
        const path = e.detail && e.detail.avatarUrl;
        if (!path) return;
        try {
            const url = await readAvatar(path);
            this.setData({ avatarUrl: url, errorText: '' });
        } catch (err) {
            this.setData({ errorText: err && err.message ? err.message : '读取微信头像失败' });
        }
    },

    /** 选一张头像，压缩后存本地；太小/太大都不强求 */
    chooseAvatar() {
        wx.chooseMedia({
            count: 1,
            mediaType: ['image'],
            sourceType: ['album', 'camera'],
            sizeType: ['compressed'],
            success: (res) => {
                const file = res.tempFiles && res.tempFiles[0];
                if (!file) return;
                try {
                    wx.getFileSystemManager().readFile({
                        filePath: file.tempFilePath,
                        encoding: 'base64',
                        success: (r) => {
                            if (r.data.length > 250000) {
                                wx.showToast({ title: '图片太大，换一张小点的', icon: 'none' });
                                return;
                            }
                            this.setData({ avatarUrl: 'data:image/jpeg;base64,' + r.data });
                        },
                        fail: () => wx.showToast({ title: '读取图片失败', icon: 'none' }),
                    });
                } catch (e) {
                    wx.showToast({ title: '这台手机不支持换头像', icon: 'none' });
                }
            },
        });
    },

    clearAvatar() {
        this.setData({ avatarUrl: '' });
    },

    async save() {
        if (this.data.saving) return;
        const nickname = (this.data.nickname || '').trim();
        const email = (this.data.email || '').trim();
        if (email && !EMAIL_RE.test(email)) {
            this.setData({ errorText: '邮箱格式不对，检查一下再保存' });
            return;
        }
        if (!nickname && !email) {
            this.setData({ errorText: '昵称和邮箱至少填一个' });
            return;
        }

        this.setData({ saving: true, errorText: '' });
        const user = await auth.saveProfileAsync(this.data.user, {
            nickname: nickname,
            email: email,
            avatarUrl: this.data.avatarUrl,
        });
        this.setData({ user: user });

        // 昵称同步到已上传资料的上传者名字，网页端看到的一致
        if (user && user.id) {
            await materials.renameOwner(user.name, user.id);
        }

        this.setData({ saving: false });
        wx.showToast({ title: '已保存', icon: 'success' });
        setTimeout(() => wx.navigateBack(), 600);
    },
});
