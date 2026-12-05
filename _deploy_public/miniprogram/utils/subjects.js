/** 资料分类：与网页端 COURSES 的课程顺序保持一致。 */

const ALL = '全部分类'

const ORDER = [
    '操作系统', '软件测试', '软件工程与建模', '离散数学',
    '数据分析与机器学习', '大学英语', '论文与竞赛', '其他资料',
]

const FALLBACK = '其他资料'

/** 按固定课程序重排；不在清单里的分类按原顺序接在末尾。 */
function sort(list) {
    return list.slice().sort((a, b) => {
        const ia = ORDER.indexOf(a)
        const ib = ORDER.indexOf(b)
        if (ia >= 0 && ib >= 0) return ia - ib
        if (ia >= 0) return -1
        if (ib >= 0) return 1
        return 0
    })
}

/** 从一批资料里抽出出现过的分类。 */
function pick(rows) {
    const seen = []
    ;(rows || []).forEach((row) => {
        const s = String((row && row.subject) || '').trim()
        if (s && seen.indexOf(s) < 0) seen.push(s)
    })
    return sort(seen)
}

module.exports = { ALL, ORDER, FALLBACK, sort, pick }
