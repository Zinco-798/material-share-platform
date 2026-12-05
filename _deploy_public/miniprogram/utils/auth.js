const { cloud } = require('./cloud')
const profileStore = require('./profile')

const KEY_NICK = 'xl_nickname'
const KEY_EMAIL = 'xl_last_email'
const KEY_USER = 'xl_user'
const KEY_PROFILE = 'xl_profile_v1'

function read(key) {
    try {
        return wx.getStorageSync(key) || ''
    } catch (e) {
        return ''
    }
}

function write(key, value) {
    try {
        if (value) wx.setStorageSync(key, value)
        else wx.removeStorageSync(key)
    } catch (e) {}
}

function initialOf(name, email) {
    const text = String(name || email || '').trim()
    if (!text) return '同'
    // 邮箱取首字母大写，中文取第一个字
    return /^[a-z]/i.test(text) ? text.charAt(0).toUpperCase() : text.charAt(0)
}

function profiles() {
    try {
        const raw = wx.getStorageSync(KEY_PROFILE)
        return raw && typeof raw === 'object' ? raw : {}
    } catch (e) {
        return {}
    }
}

function profileOf(user) {
    if (!user) return {}
    const all = profiles()
    const key = String(user.id || user.email || 'guest')
    const item = all[key]
    return item && typeof item === 'object' ? item : {}
}

/** 当前账号的展示资料：昵称 / 邮箱 / 头像，全部可在「设置」里编辑 */
function displayUser(user) {
    if (!user) return null
    const p = profileOf(user)
    const email = p.email || user.email || ''
    const viaWechat = String(user.provider || '').indexOf('wechat') >= 0
        || String(user.id || '').indexOf('wx:') === 0
    const nickname = p.nickname || (user.name && user.name !== '同学' ? user.name : '')
    const name = nickname || (email ? email.split('@')[0] : '同学')
    return {
        id: user.id || '',
        email: email,
        name: name,
        nickname: nickname,
        avatarUrl: p.avatarUrl || user.avatarUrl || '',
        initial: initialOf(nickname || email || name),
        provider: user.provider || '',
        viaWechat: viaWechat,
        // 微信登录显示微信头像昵称；邮箱账号仍以邮箱为主标题
        displayName: viaWechat ? (nickname || name) : (email || name),
        displaySub: viaWechat
            ? (nickname ? '微信账号 · 已同步头像昵称' : '微信账号 · 点设置补充资料')
            : (nickname && nickname !== email ? nickname : (email ? '已登录' : '点设置补充资料')),
    }
}

function normalize(user) {
    if (!user) return null
    return displayUser(user)
}

/** 保存用户可编辑资料，并同步更新本地会话快照 */
function saveProfile(user, data) {
    if (!user) return null
    const all = profiles()
    const key = String(user.id || user.email || 'guest')
    const prev = all[key] && typeof all[key] === 'object' ? all[key] : {}
    all[key] = {
        nickname: data.nickname || '',
        email: data.email || '',
        avatarUrl: data.avatarUrl || '',
    }
    try { wx.setStorageSync(KEY_PROFILE, all) } catch (e) {}

    const merged = Object.assign({}, user, all[key])
    const normalized = normalize(merged)
    try { wx.setStorageSync(KEY_USER, normalized) } catch (e) {}
    return normalized
}

/** 读会话，未登录返回 null（不抛错） */
async function getSession() {
    try {
        const result = await cloud.auth.getSession()
        if (result.error || !result.data) return null
        return result.data
    } catch (e) {
        return null
    }
}

/** 读当前用户（含昵称兜底），未登录返回 null；头像昵称从云端同步，任何用户换设备都能恢复 */
async function currentUser() {
    const session = await getSession()
    if (!session) return null
    const raw = session.user || {}
    const cloudProfile = await profileStore.cloudGet(raw)
    let user
    if (cloudProfile && (cloudProfile.nickname || cloudProfile.avatarUrl || cloudProfile.email)) {
        user = saveProfile(raw, {
            nickname: cloudProfile.nickname,
            email: cloudProfile.email || raw.email || '',
            avatarUrl: cloudProfile.avatarUrl,
        })
    } else {
        user = normalize(raw)
    }
    // 本地会话快照：启动页同步判断用，避免首屏闪一下登录页
    try { wx.setStorageSync(KEY_USER, user) } catch (e) {}
    return user
}

/** 同步读上次登录的用户（仅用于启动页快速决定是否跳过登录） */
function cachedUser() {
    try {
        const raw = wx.getStorageSync(KEY_USER)
        return raw && typeof raw === 'object' ? normalize(raw) : null
    } catch (e) {
        return null
    }
}

/** 登录后清掉本地缓存；支持同时写入微信头像/昵称，并同步到云端 */
async function afterSignIn(user, nickname, profile) {
    if (nickname) write(KEY_NICK, nickname)
    const data = (profile && (profile.nickname || profile.avatarUrl)) ? {
        nickname: profile.nickname || nickname || '',
        email: profile.email || (user && user.email) || '',
        avatarUrl: profile.avatarUrl || '',
    } : null
    let normalized
    if (data) {
        normalized = saveProfile(user, data)
        try { await profileStore.cloudSave(user, data) } catch (e) {}
    } else {
        normalized = normalize(user)
    }
    try { wx.setStorageSync(KEY_USER, normalized) } catch (e) {}
    return normalized
}

/** 设置页保存资料：本地立即生效，云端异步同步，失败不影响本地使用 */
async function saveProfileAsync(user, data) {
    const normalized = saveProfile(user, data)
    try { await profileStore.cloudSave(user, data) } catch (e) {}
    return normalized
}

async function signOut() {
    try {
        await cloud.auth.signOut()
    } catch (e) {}
    write(KEY_USER, '')
    return true
}

function rememberEmail(email) {
    write(KEY_EMAIL, email || '')
}

function lastEmail() {
    return read(KEY_EMAIL)
}

function nickname() {
    return read(KEY_NICK)
}

function setNickname(name) {
    write(KEY_NICK, name || '')
}

function appId() {
    try {
        const info = wx.getAccountInfoSync()
        return (info && info.miniProgram && info.miniProgram.appId) || ''
    } catch (e) {
        return ''
    }
}

/**
 * 需要登录才能用的页面调这个。
 * 已登录返回 user；未登录跳登录页并返回 null。
 */
async function requireLogin(redirect) {
    const user = await currentUser()
    if (user) return user
    const target = redirect ? ('?redirect=' + encodeURIComponent(redirect)) : ''
    wx.navigateTo({ url: '/pages/login/login' + target })
    return null
}

/** 登录成功后回跳：有 redirect 走 redirect，否则回上一页 */
function backAfterLogin(redirect) {
    if (redirect) {
        const url = String(redirect).charAt(0) === '/' ? String(redirect) : '/' + String(redirect)
        const isTab = ['/pages/index/index', '/pages/upload/upload', '/pages/mine/mine'].indexOf(url.split('?')[0]) >= 0
        if (isTab) {
            wx.switchTab({ url: url.split('?')[0] })
            return
        }
        wx.redirectTo({
            url: url,
            fail: () => wx.switchTab({ url: '/pages/index/index' }),
        })
        return
    }
    // 没有指定回跳就回上一页；登录页是按需弹出的
    wx.navigateBack({
        delta: 1,
        fail: () => wx.switchTab({ url: '/pages/index/index' }),
    })
}

module.exports = {
    KEY_NICK,
    KEY_EMAIL,
    getSession,
    currentUser,
    cachedUser,
    normalize,
    displayUser,
    saveProfile,
    saveProfileAsync,
    afterSignIn,
    KEY_PROFILE,
    signOut,
    requireLogin,
    backAfterLogin,
    rememberEmail,
    lastEmail,
    nickname,
    setNickname,
    appId,
}
