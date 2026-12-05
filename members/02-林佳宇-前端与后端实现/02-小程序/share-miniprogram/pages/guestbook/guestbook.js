const { cloud } = require('../../utils/cloud')
const { createTableAccess } = require('../../utils/workbuddy-data-access')

const COLUMNS = ['id', 'author', 'content', 'kind', 'status', 'likes', 'reply', 'created_at']
const KINDS = ['建议', '问题', '分享', '其他']
const STATUS_TEXT = { PENDING: '待解决', SOLVED: '已解决', REJECTED: '已驳回' }
const NAME_KEY = 'xl_guest_name'

const gb = createTableAccess(cloud, {
    table: 'share_guestbook',
    columns: COLUMNS,
    orderBy: { column: 'created_at', ascending: false },
})

function timeText(value) {
    if (!value) return ''
    const d = new Date(value)
    if (isNaN(d.getTime())) return String(value).slice(0, 10)
    const diff = (Date.now() - d.getTime()) / 1000
    if (diff < 60) return '刚刚'
    if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前'
    if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前'
    if (diff < 604800) return Math.floor(diff / 86400) + ' 天前'
    const pad = (v) => (v < 10 ? '0' + v : String(v))
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate())
}

Page({
    data: {
        loading: true,
        rows: [],
        kinds: KINDS,
        kindIndex: 0,
        name: '',
        text: '',
        len: 0,
        status: 'ALL',
        sort: 'new',
        sending: false,
        error: '',
    },

    onLoad() {
        const name = wx.getStorageSync(NAME_KEY) || ''
        this.setData({ name })
        this.load()
    },

    onPullDownRefresh() {
        this.load().then(() => wx.stopPullDownRefresh()).catch(() => wx.stopPullDownRefresh())
    },

    load() {
        this.setData({ loading: true, error: '' })
        return gb.list().then((res) => {
            if (res.error) throw new Error(res.error.message || '读取失败')
            const rows = (res.data || []).map((r) => Object.assign({}, r, {
                timeText: timeText(r.created_at),
                statusText: STATUS_TEXT[r.status] || '待解决',
                statusClass: String(r.status || 'PENDING').toLowerCase(),
                initial: String(r.author || '匿').slice(0, 1),
            }))
            this.setData({ rows, loading: false })
            this.filter()
        }).catch((err) => {
            this.setData({ loading: false, error: err.message || '加载失败' })
        })
    },

    filter() {
        const { rows, status, sort } = this.data
        let list = rows.slice()
        if (status !== 'ALL') list = list.filter((r) => (r.status || 'PENDING') === status)
        if (sort === 'hot') list.sort((a, b) => (b.likes || 0) - (a.likes || 0))
        this.setData({ view: list })
    },

    onStatus(e) {
        this.setData({ status: e.currentTarget.dataset.v }, () => this.filter())
    },

    onSort(e) {
        this.setData({ sort: e.currentTarget.dataset.v }, () => this.filter())
    },

    onName(e) {
        this.setData({ name: e.detail.value })
    },

    onText(e) {
        this.setData({ text: e.detail.value, len: e.detail.value.length })
    },

    onKind(e) {
        this.setData({ kindIndex: Number(e.detail.value) })
    },

    submit() {
        const name = (this.data.name || '').trim()
        const text = (this.data.text || '').trim()
        if (!name) { wx.showToast({ title: '先填昵称', icon: 'none' }); return }
        if (text.length < 2) { wx.showToast({ title: '内容太短', icon: 'none' }); return }
        if (this.data.sending) return
        this.setData({ sending: true })
        wx.setStorageSync(NAME_KEY, name)
        gb.create({
            author: name,
            content: text,
            kind: KINDS[this.data.kindIndex],
            status: 'PENDING',
            likes: 0,
        }).then((res) => {
            if (res.error) throw new Error(res.error.message || '发布失败')
            this.setData({ text: '', len: 0, sending: false })
            wx.showToast({ title: '已发布', icon: 'success' })
            return this.load()
        }).catch((err) => {
            this.setData({ sending: false })
            wx.showToast({ title: err.message || '发布失败', icon: 'none' })
        })
    },

    like(e) {
        const id = e.currentTarget.dataset.id
        const row = this.data.rows.filter((r) => String(r.id) === String(id))[0]
        if (!row) return
        const next = (row.likes || 0) + 1
        gb.update(id, { likes: next }).catch(() => {})
        const rows = this.data.rows.map((r) => String(r.id) === String(id) ? Object.assign({}, r, { likes: next }) : r)
        this.setData({ rows }, () => this.filter())
    },
})
