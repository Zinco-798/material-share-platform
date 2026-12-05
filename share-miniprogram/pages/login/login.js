const { cloud } = require('../../utils/cloud')
const auth = require('../../utils/auth')
const materials = require('../../utils/materials')

const SC = '?sharecode=CLPGWIEOQR'

/** 微信头像组件返回的是临时文件，转成 base64 才能跨次启动保留 */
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

function errText(error) {
    if (!error) return '操作失败，请稍后重试';
    const msg = String(error.message || error);
    if (/network|timeout|fetch|请求超时|Failed/i.test(msg)) {
        // 带上原始错误，方便定位真机到底拦在哪（如域名未生效 / 证书）
        return '网络不太稳定：' + (msg.length > 90 ? msg.slice(0, 90) + '…' : msg);
    }
    if (/invalid|expired|incorrect/i.test(msg) && /code|token|otp/i.test(msg)) return '验证码不正确或已过期，请重新获取';
    return msg.length > 70 ? msg.slice(0, 70) + '…' : msg;
}

Page({
    data: {
        tab: 'mail',
        email: '',
        code: '',
        nickname: '',
        pending: null,
        isNew: false,
        countdown: 0,
        sending: false,
        submitting: false,
        agreed: true,
        errorText: '',
        hint: '',
        redirect: '',
        launch: false,
        checking: true,
        user: null,
        wxBusy: false,
        wxAvatar: '',
        wxNick: '',
        savingProfile: false,
    },

    onLoad(options) {
        const redirect = options && options.redirect ? decodeURIComponent(options.redirect) : '';
        const launch = !!(options && options.launch === '1');
        const cached = auth.cachedUser();
        this.setData({
            redirect: redirect,
            launch: launch,
            email: auth.lastEmail() || '',
            nickname: auth.nickname() || '',
            wxAvatar: cached && cached.viaWechat ? (cached.avatarUrl || '') : '',
            wxNick: cached && cached.viaWechat ? (cached.nickname || '') : '',
        });
        this.restore();
    },

    onUnload() {
        this.stopTimer();
    },

    /** 登录完成后的去向：启动首屏直接进广场，其他按来源回跳 */
    goAfterSignIn() {
        if (this.data.launch) {
            wx.switchTab({ url: '/pages/index/index' });
            return;
        }
        auth.backAfterLogin(this.data.redirect);
    },

    async restore() {
        // 先查云端会话；网络失败时用本地快照，保证弱网也能进
        let user = await auth.currentUser();
        if (!user) user = auth.cachedUser();
        if (user) {
            this.setData({ user: user, checking: false });
            wx.setNavigationBarTitle({ title: '我的账号' });
            // 下载前跳来登录的：已经登录就直接回原页面继续
            if (this.data.redirect) {
                setTimeout(() => this.goAfterSignIn(), 0);
            }
            return;
        }
        this.setData({ user: null, checking: false });
        wx.setNavigationBarTitle({ title: '登录' });
    },

    /* ---------- 输入 ---------- */
    switchTab(e) {
        this.setData({ tab: e.currentTarget.dataset.tab, errorText: '' });
    },

    onEmail(e) {
        this.setData({ email: e.detail.value || '', errorText: '', pending: null, isNew: false });
    },

    clearEmail() {
        this.setData({ email: '', pending: null, isNew: false, errorText: '' });
    },

    onCode(e) {
        this.setData({ code: e.detail.value || '', errorText: '' });
    },

    onNick(e) {
        this.setData({ nickname: e.detail.value || '' });
    },

    /** 微信昵称：input type=nickname 会给出微信昵称候选 */
    onWxNick(e) {
        this.setData({ wxNick: e.detail.value || '' });
    },

    /** 微信头像：chooseAvatar 返回临时文件，读成 base64 保存 */
    async onWxAvatar(e) {
        const path = e.detail && e.detail.avatarUrl;
        if (!path) return;
        try {
            const url = await readAvatar(path);
            this.setData({ wxAvatar: url, errorText: '' });
        } catch (err) {
            this.setData({ errorText: err && err.message ? err.message : '读取微信头像失败' });
        }
    },

    toggleAgree() {
        this.setData({ agreed: !this.data.agreed, errorText: '' });
    },

    /* ---------- 倒计时 ---------- */
    startTimer() {
        this.stopTimer();
        this.setData({ countdown: 60 });
        this.timer = setInterval(() => {
            const next = this.data.countdown - 1;
            if (next <= 0) {
                this.stopTimer();
                this.setData({ countdown: 0 });
            } else {
                this.setData({ countdown: next });
            }
        }, 1000);
    },

    stopTimer() {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    },

    /* ---------- 发验证码 ---------- */
    async sendCode() {
        if (this.data.sending || this.data.countdown > 0) return;
        const email = (this.data.email || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            this.setData({ errorText: '请输入正确的邮箱地址' });
            return;
        }
        this.setData({ sending: true, errorText: '', hint: '' });
        const sent = await cloud.auth.sendOtp({ email: email });
        if (sent.error) {
            this.setData({ sending: false, errorText: errText(sent.error) });
            return;
        }
        const isNew = !sent.data.isExistingUser;
        this.setData({
            sending: false,
            pending: {
                email: email,
                verificationId: sent.data.verificationId,
                isExistingUser: sent.data.isExistingUser,
            },
            isNew: isNew,
            hint: isNew
                ? '验证码已发到 ' + email + '，填完就完成注册，昵称可以改'
                : '验证码已发到 ' + email + '，10 分钟内有效',
            focusCode: true,
        });
        this.startTimer();
        wx.showToast({ title: '验证码已发送', icon: 'none' });
    },

    /* ---------- 邮箱 + 验证码登录 ---------- */
    async submit() {
        if (this.data.submitting) return;
        const email = (this.data.email || '').trim();
        const code = (this.data.code || '').trim();
        if (!email) {
            this.setData({ errorText: '请填写邮箱' });
            return;
        }
        if (!this.data.pending || this.data.pending.email !== email) {
            this.setData({ errorText: '验证码还没发送，或者邮箱改过了，请重新获取' });
            return;
        }
        if (!code) {
            this.setData({ errorText: '请填写验证码' });
            return;
        }
        if (!this.data.agreed) {
            this.setData({ errorText: '请先同意用户协议和隐私政策' });
            return;
        }
        this.setData({ submitting: true, errorText: '' });
        const done = await cloud.auth.verifyOtp({
            email: email,
            verificationId: this.data.pending.verificationId,
            isExistingUser: !!this.data.pending.isExistingUser,
            token: code,
        });
        if (done.error) {
            this.setData({ submitting: false, errorText: errText(done.error) });
            return;
        }
        auth.rememberEmail(email);
        const user = await auth.afterSignIn(done.data.user, (this.data.nickname || '').trim());
        this.setData({ submitting: false, user: user });
        wx.showToast({ title: '登录成功', icon: 'success' });
        setTimeout(() => this.goAfterSignIn(), 600);
    },

    /* ---------- 微信一键登录 ---------- */
    wechatLogin() {
        if (this.data.wxBusy) return;
        if (!this.data.agreed) {
            this.setData({ errorText: '请先同意用户协议和隐私政策' });
            return;
        }
        const appid = auth.appId();
        if (!appid || appid === 'touristappid') {
            this.setData({ errorText: '微信登录还没配置正式 AppID，先用邮箱验证码登录吧' });
            return;
        }
        this.setData({ wxBusy: true, errorText: '' });
        wx.login({
            success: async (res) => {
                if (!res.code) {
                    this.setData({ wxBusy: false, errorText: '微信授权失败，换邮箱验证码登录试试' });
                    return;
                }
                const done = await cloud.auth.signInWithWechat(res.code, appid);
                if (done.error) {
                    this.setData({ wxBusy: false, errorText: errText(done.error) });
                    return;
                }
                const rawUser = done.data.user || {};
                // 用户没手动选时，优先用云端微信登录返回的头像昵称；没有就留空，不随便造名字。
                const nickname = (this.data.wxNick || '').trim()
                    || rawUser.nickname || rawUser.nick_name || '';
                const avatarUrl = this.data.wxAvatar || rawUser.avatar_url || rawUser.avatarUrl || '';
                const user = await auth.afterSignIn(rawUser, nickname, {
                    nickname: nickname,
                    avatarUrl: avatarUrl,
                });
                // 微信昵称同步到已上传资料的上传者显示名
                if (nickname && user && user.id) await materials.renameOwner(nickname, user.id);
                this.setData({ wxBusy: false, user: user });
                wx.showToast({ title: '登录成功', icon: 'success' });
                setTimeout(() => this.goAfterSignIn(), 600);
            },
            fail: () => {
                this.setData({ wxBusy: false, errorText: '微信授权失败，请稍后重试' });
            },
        });
    },

    /* ---------- 退出 ---------- */
    logout() {
        wx.showModal({
            title: '退出登录',
            content: '退出后要重新验证邮箱或用微信登录。',
            confirmText: '退出',
            confirmColor: '#dc2626',
            success: async (res) => {
                if (!res.confirm) return;
                await auth.signOut();
                this.setData({ user: null, code: '', pending: null, isNew: false, hint: '' });
                wx.setNavigationBarTitle({ title: '登录' });
                wx.showToast({ title: '已退出', icon: 'none' });
            },
        });
    },

    goBack() {
        this.goAfterSignIn();
    },

    goSettings() {
        wx.navigateTo({ url: '/pages/settings/settings' });
    },

    goMine() {
        wx.switchTab({ url: '/pages/mine/mine' });
    },

    goUpload() {
        wx.switchTab({ url: '/pages/upload/upload' });
    },

    openAgreement() {
        wx.showModal({
            title: '用户协议',
            content: '星链用于同学之间共享课程资料。请勿上传侵权、涉密或违规内容；所有资料仅限课程学习使用。',
            showCancel: false,
            confirmText: '我知道了',
        });
    },
});
