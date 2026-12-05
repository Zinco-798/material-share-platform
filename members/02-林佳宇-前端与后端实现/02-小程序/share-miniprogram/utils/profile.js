// 用户资料云端同步：任意用户微信登录后都能把自己的头像/昵称存到云端。
// 存的是用户主动授权的头像（base64）和昵称，换设备或清缓存后仍能恢复。
const { cloud } = require('./cloud')

function ownerKey(user) {
    if (!user) return ''
    return String(user.id || user.email || '').trim()
}

function clean(data) {
    const d = data || {}
    return {
        nickname: String(d.nickname || '').trim(),
        email: String(d.email || '').trim(),
        avatarUrl: String(d.avatarUrl || d.avatar_url || '').trim(),
    }
}

/** 读云端资料。没写过或读失败都返回 null，不阻断登录。 */
async function cloudGet(user) {
    const key = ownerKey(user)
    if (!key) return null
    try {
        const result = await cloud.database.from('share_profiles')
            .select('owner_id,nickname,email,avatar_url,updated_at')
            .eq('owner_id', key)
            .maybeSingle()
        if (result.error || !result.data) return null
        return {
            nickname: result.data.nickname || '',
            email: result.data.email || '',
            avatarUrl: result.data.avatar_url || '',
            updatedAt: result.data.updated_at || '',
        }
    } catch (e) {
        return null
    }
}

/** 写入云端资料：有记录就更新，没有就新建；所有登录用户都走同一套。 */
async function cloudSave(user, data) {
    const key = ownerKey(user)
    if (!key) return { data: null, error: { message: '缺少用户标识' } }
    const value = clean(data)
    if (!value.nickname && !value.email && !value.avatarUrl) {
        return { data: null, error: null }
    }
    const payload = {
        owner_id: key,
        nickname: value.nickname,
        email: value.email,
        avatar_url: value.avatarUrl,
        updated_at: new Date().toISOString(),
    }
    try {
        const exists = await cloudGet(user)
        if (exists) {
            const result = await cloud.database.from('share_profiles')
                .update({ nickname: payload.nickname, email: payload.email, avatar_url: payload.avatar_url, updated_at: payload.updated_at })
                .eq('owner_id', key)
                .select('owner_id')
            return { data: result.data, error: result.error }
        }
        const result = await cloud.database.from('share_profiles').insert(payload).select('owner_id')
        return { data: result.data, error: result.error }
    } catch (e) {
        return { data: null, error: { message: e && e.message ? e.message : '资料保存失败' } }
    }
}

module.exports = {
    cloudGet,
    cloudSave,
}
