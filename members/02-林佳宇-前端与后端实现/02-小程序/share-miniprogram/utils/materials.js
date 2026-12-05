const { cloud } = require('./cloud')
const { createTableAccess } = require('./workbuddy-data-access')
const seedRows = require('./seed-materials')

const CACHE_KEY = 'xl_materials_cache_v1'
const CACHE_TTL = 10 * 60 * 1000

const COLUMNS = [
    'id', 'owner_id', 'owner_name', 'title', 'subject', 'sub_category', 'description',
    'file_type', 'file_name', 'file_path', 'file_size', 'downloads',
    'favorites', 'hot_score', 'status', 'images', 'created_at', 'updated_at',
];

const WRITABLE = [
    'title', 'subject', 'sub_category', 'description', 'file_type', 'file_name', 'file_path',
    'file_size', 'downloads', 'favorites', 'status', 'images', 'owner_name', 'updated_at',
];

/** jsonb 列可能回传数组、JSON 字符串或空值，统一成字符串数组 */
function imageList(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value.filter(Boolean);
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
        } catch (error) {
            return [];
        }
    }
    return [];
}

function sizeText(value) {
    const n = Number(value || 0);
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
}

function timeText(value) {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    const pad = (v) => v < 10 ? '0' + v : String(v);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
        + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function fromRow(row) {
    if (!row) return row;
    const images = imageList(row.images);
    return Object.assign({}, row, {
        images: images,
        imageCount: images.length,
        sizeText: sizeText(row.file_size),
        timeText: timeText(row.created_at),
        statusText: row.status === 'APPROVED' ? '发布中' : '已下架',
    });
}

function toRow(payload) {
    const row = {};
    if (!payload) return row;
    WRITABLE.forEach((key) => {
        if (payload[key] !== undefined) row[key] = payload[key];
    });
    return row;
}

const store = createTableAccess(cloud, {
    table: 'share_materials',
    columns: COLUMNS,
    fromRow: fromRow,
    toRow: toRow,
    orderBy: { column: 'created_at', ascending: false },
});

async function get(id) {
    try {
        const result = await cloud.database.from('share_materials').select('*').eq('id', id).maybeSingle();
        return { data: fromRow(result.data), error: result.error };
    } catch (error) {
        return { data: null, error: { message: error && error.message ? error.message : '读取失败' } };
    }
}

async function bumpDownload(row) {
    try {
        const result = await cloud.database.from('share_materials')
            .update({ downloads: Number(row.downloads || 0) + 1 })
            .eq('id', row.id)
            .select('id');
        return { data: result.data, error: result.error };
    } catch (error) {
        return { data: null, error: { message: error && error.message ? error.message : '更新失败' } };
    }
}

/** 改昵称后同步更新这个人已上传资料的上传者显示名，网页端也能看到 */
async function renameOwner(ownerName, ownerId) {
    if (!ownerName || !ownerId) return { data: null, error: null };
    try {
        const result = await cloud.database.from('share_materials')
            .update({ owner_name: ownerName })
            .eq('owner_id', ownerId)
            .select('id');
        return { data: result.data, error: result.error };
    } catch (error) {
        return { data: null, error: { message: error && error.message ? error.message : '同步失败' } };
    }
}

function readCache() {
    try {
        const box = wx.getStorageSync(CACHE_KEY);
        if (!box || !box.t || !Array.isArray(box.rows) || !box.rows.length) return null;
        if (Date.now() - box.t > CACHE_TTL) return null;
        return box.rows;
    } catch (error) {
        return null;
    }
}

function writeCache(rows) {
    try {
        wx.setStorageSync(CACHE_KEY, { t: Date.now(), rows: rows });
    } catch (error) {}
}

/**
 * 首页专用：云端优先、缓存兜底、内容有变化就回调用新数据实时替换。
 * - onShow / 下拉刷新每次都真去拉云端，不再因有缓存就 4 秒放弃
 * - 缓存只负责让首屏立刻有内容；云端回来后通过 onFresh 无感刷新
 * - 云端失败/超时才停留在缓存或内置快照，并标记 offline
 */
function homeFingerprint(rows) {
    return (rows || []).map((r) => [r.id, r.title, r.downloads, r.favorites, r.sub_category, r.updated_at || r.created_at].join('|')).join(';');
}
let lastHomeFingerprint = '';

async function listForHome(options) {
    const opts = typeof options === 'number' ? { timeoutMs: options } : (options || {});
    const cached = readCache();
    const fallback = cached || seedRows.map(fromRow);

    // 后台真去拉云端：拿到就写缓存，内容有变化就回调让页面无感替换
    if (typeof opts.onFresh === 'function') {
        const ms = opts.timeoutMs || 10000;
        let timer;
        Promise.race([
            store.list(),
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('云端请求超时')), ms);
            }),
        ]).then((result) => {
            if (timer) clearTimeout(timer);
            if (result.error || !Array.isArray(result.data) || !result.data.length) return;
            writeCache(result.data);
            const fp = homeFingerprint(result.data);
            if (fp === lastHomeFingerprint) return;
            lastHomeFingerprint = fp;
            opts.onFresh(result.data);
        }).catch(() => { if (timer) clearTimeout(timer); });
    }

    // 立即返回缓存/快照，首页秒开不等网络；云端结果走上面的回调
    return { data: fallback, error: null, offline: true, changed: false };
}

/** 让下次 listForHome 强制视为变化（上传/审核成功后调用，确保立刻重绘） */
function invalidateHome() {
    lastHomeFingerprint = '';
    try { wx.removeStorageSync(CACHE_KEY); } catch (error) {}
}

module.exports = Object.assign({}, store, {
    get, bumpDownload, renameOwner, sizeText, timeText, listForHome, invalidateHome,
});
