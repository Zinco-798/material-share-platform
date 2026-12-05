/**
 * 内嵌网页版在线查看页：在微信里直接翻 Word / PPT / PDF 正文。
 * 文档文件本身放在网页域名上，小程序 downloadFile 受合法域名白名单限制
 * （试用版小程序由平台托管，白名单无法自行修改），所以改用 web-view 打开
 * 网页版的 PDF.js 预览页，用户无需下载就能看全文。
 */
Page({
    data: {
        url: '',
        tip: '',
    },

    onLoad(options) {
        const q = options || {};
        let url = q.url ? decodeURIComponent(q.url) : '';
        if (!/^https:\/\//i.test(url)) {
            this.setData({ tip: '链接无效，请返回资料详情重试' });
            return;
        }
        this.setData({ url: url });
    },

    /** web-view 加载失败：给可操作的兜底，不出现冷冰冰的报错 */
    onLoadError() {
        const url = this.data.url;
        this.setData({
            tip: '当前微信版本无法内嵌打开，已为你复制查看链接，请用浏览器打开',
        });
        if (url && wx.setClipboardData) {
            wx.setClipboardData({ data: url, fail: () => {} });
        }
    },
});
