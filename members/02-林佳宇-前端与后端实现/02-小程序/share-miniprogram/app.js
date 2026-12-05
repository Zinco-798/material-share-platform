const auth = require('./utils/auth');

App({
    globalData: {
        appName: '星链',
    },

    /**
     * 启动即登录：一打开小程序就先校验会话，没登录直接进登录页，
     * 不用等用户点开某个功能才弹出登录。本机有会话快照时先放行，
     * 再由各页面用云端会话复核，避免弱网站在登录页转圈。
     */
    onLaunch() {
        if (auth.cachedUser()) return;
        (async () => {
            let user = null;
            try {
                user = await auth.currentUser();
            } catch (e) {}
            if (!user) {
                wx.reLaunch({ url: '/pages/login/login?launch=1' });
            }
        })();
    },
});
