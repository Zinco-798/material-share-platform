/**
 * 分类中心（小程序）
 * 主数据在云端 share_categories，与网页端共用同一张表：
 *   key / name / parent_key（空=一级课程）/ sort / status(APPROVED|PENDING|REJECTED)
 * 读取失败时退化为 subjects.ORDER 的静态清单，保证首页还能用。
 */

const { cloud } = require('./cloud')
const subjects = require('./subjects')

const TABLE = 'share_categories'
const CACHE_KEY = 'share_categories_v1'
const TTL = 5 * 60 * 1000

const state = {
    loaded: false,
    level1: [],
    level2: {},
}

function bySort(a, b) {
    const sa = Number(a.sort == null ? 99 : a.sort)
    const sb = Number(b.sort == null ? 99 : b.sort)
    if (sa !== sb) return sa - sb
    return Number(a.id || 0) - Number(b.id || 0)
}

function group(rows) {
    const level1 = []
    const level2 = {}
    rows.forEach((row) => {
        if (!row || !row.name) return
        if (!row.parent_key) level1.push(row)
        else {
            if (!level2[row.parent_key]) level2[row.parent_key] = []
            level2[row.parent_key].push(row)
        }
    })
    level1.sort(bySort)
    Object.keys(level2).forEach((key) => level2[key].sort(bySort))
    return { level1, level2 }
}

function fallbackTree() {
    return {
        level1: subjects.ORDER.map((name, i) => ({ key: 'static-' + i, name: name, parent_key: '', sort: i + 1 })),
        level2: {},
    }
}

function readCache() {
    try {
        const box = wx.getStorageSync(CACHE_KEY)
        if (!box || !box.t || !box.rows || !box.rows.length) return null
        if (Date.now() - box.t > TTL) return null
        return box.rows
    } catch (error) {
        return null
    }
}

function writeCache(rows) {
    try {
        wx.setStorageSync(CACHE_KEY, { t: Date.now(), rows: rows })
    } catch (error) {}
}

async function fetchApproved() {
    let timer;
    try {
        const result = await Promise.race([
            cloud.database.from(TABLE)
                .select('*')
                .eq('status', 'APPROVED')
                .order('sort', { ascending: true })
                .order('id', { ascending: true }),
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('分类请求超时')), 5000);
            }),
        ]);
        if (result.error) return { error: result.error };
        return { data: result.data || [] };
    } catch (error) {
        return { error: { message: error && error.message ? error.message : '分类请求失败' } };
    } finally {
        if (timer) clearTimeout(timer);
    }
}

async function load(force) {
    if (state.loaded && !force) return { data: snapshot() }

    let rows = force ? null : readCache()
    if (!rows) {
        const res = await fetchApproved()
        if (res.error) {
            if (!state.loaded) {
                const f = fallbackTree()
                state.level1 = f.level1
                state.level2 = f.level2
                state.loaded = true
            }
            return { data: snapshot(), error: res.error }
        }
        rows = res.data
        writeCache(rows)
    }

    if (rows && rows.length) {
        const g = group(rows)
        state.level1 = g.level1
        state.level2 = g.level2
        state.loaded = true
    }
    return { data: snapshot() }
}

function snapshot() {
    return { level1: state.level1.slice(), level2: state.level2 }
}

function keyOf(subjectName) {
    const hit = state.level1.filter((c) => c.name === subjectName)[0]
    return hit ? hit.key : ''
}

/** 某门课下的细分（按 sort） */
function children(subjectName) {
    const key = keyOf(subjectName)
    if (!key || !state.level2[key]) return []
    return state.level2[key].slice()
}

function namesOf(subjectName) {
    return children(subjectName).map((c) => c.name)
}

/** 细分名反查所属课程名 */
function parentNameOf(subName) {
    const keys = Object.keys(state.level2)
    for (let i = 0; i < keys.length; i += 1) {
        const hit = state.level2[keys[i]].filter((c) => c.name === subName)[0]
        if (hit) {
            const p = state.level1.filter((c) => c.key === keys[i])[0]
            return p ? p.name : ''
        }
    }
    return ''
}

/**
 * 提交新分类申请。status 不传，交给数据库默认值 PENDING，
 * 这样即使有人改了请求也发布不出一个「已审核」的分类。
 */
async function apply(payload) {
    const name = String((payload && payload.name) || '').trim()
    if (name.length < 2) return { error: { message: '分类名称至少 2 个字' } };

    const subjectName = String((payload && payload.subject) || '').trim()
    const parentKey = subjectName ? keyOf(subjectName) : ''
    const scope = subjectName ? children(subjectName) : state.level1
    if (scope.filter((c) => c.name === name).length) {
        return { error: { message: subjectName ? '这门课下已经有这个分类了' : '这个分类已经有了' } }
    }

    const row = {
        key: (parentKey || 'c') + '-u' + Date.now().toString(36),
        name: name,
        parent_key: parentKey,
        color: '',
        sort: 90,
        note: String((payload && payload.note) || '').trim(),
        requested_by_name: String((payload && payload.by) || '').trim(),
    }
    const result = await cloud.database.from(TABLE).insert(row)
    if (result.error) return { error: result.error }
    return { data: row }
}

module.exports = {
    load: load,
    tree: snapshot,
    keyOf: keyOf,
    children: children,
    namesOf: namesOf,
    parentNameOf: parentNameOf,
    apply: apply,
}
