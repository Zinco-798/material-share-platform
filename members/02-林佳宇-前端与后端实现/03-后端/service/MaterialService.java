package com.ouya.share.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.ouya.share.common.BizException;
import com.ouya.share.domain.Material;
import com.ouya.share.domain.User;
import com.ouya.share.mapper.MaterialMapper;
import com.ouya.share.storage.ObjectStorage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.InputStream;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 资料上传、检索、详情、下载、审核。
 *
 * <p>这里用到两个关键技术：</p>
 * <ul>
 *   <li><b>MinIO</b>：文件本身不进数据库，只把 objectKey 记进 material 表，文件放对象存储，下载走预签名 URL。</li>
 *   <li><b>Redis</b>：① 列表查询结果缓存 60 秒，改数据时清掉；② 浏览量先进 Redis 计数，定时任务批量落库，
 *       避免每次浏览都打一次 UPDATE；③ 热门排行用 ZSet 维护；④ 上传指纹表实现秒传，
 *       同一份文件第二次上传不再走对象存储。</li>
 * </ul>
 */
@Service
public class MaterialService {

    private static final Logger log = LoggerFactory.getLogger(MaterialService.class);
    private static final String LIST_KEY = "share:list:";
    private static final String VIEW_KEY = "share:view:";
    private static final String HOT_KEY = "share:hot";
    private static final String HASH_KEY = "share:hash:";

    private final MaterialMapper materialMapper;
    private final ObjectStorage storage;
    private final StringRedisTemplate redis;
    private final ObjectMapper json;
    private final long cacheSeconds;
    private final long maxSizeMb;
    private final Set<String> allowedExt;
    private final long dedupeTtlSeconds;

    public MaterialService(MaterialMapper materialMapper,
                           ObjectStorage storage,
                           StringRedisTemplate redis,
                           ObjectMapper json,
                           @Value("${app.list-cache-seconds}") long cacheSeconds,
                           @Value("${app.upload.max-size-mb:20}") long maxSizeMb,
                           @Value("${app.upload.allowed-ext:pdf,doc,docx,ppt,pptx,xls,xlsx,txt,md,zip,jpg,jpeg,png}") String allowedExt,
                           @Value("${app.upload.dedupe-ttl-seconds:604800}") long dedupeTtlSeconds) {
        this.materialMapper = materialMapper;
        this.storage = storage;
        this.redis = redis;
        this.json = json;
        this.cacheSeconds = cacheSeconds;
        this.maxSizeMb = maxSizeMb;
        this.allowedExt = Set.copyOf(List.of(allowedExt.toLowerCase(Locale.ROOT).split(",")));
        this.dedupeTtlSeconds = dedupeTtlSeconds;
    }

    // ------------------------- 上传 -------------------------

    @Transactional
    public Material upload(MultipartFile file, String title, String description, Long categoryId,
                           String tags, String course, Long uploaderId) {
        if (file == null || file.isEmpty()) {
            throw BizException.badRequest("请选择要上传的文件");
        }
        if (title == null || title.isBlank()) {
            throw BizException.badRequest("资料标题不能为空");
        }
        if (file.getSize() > maxSizeMb * 1024 * 1024) {
            throw BizException.badRequest("文件超过 " + maxSizeMb + "MB 上限，请压缩后再上传");
        }
        String original = file.getOriginalFilename() == null ? "file" : file.getOriginalFilename();
        String ext = original.contains(".") ? original.substring(original.lastIndexOf('.') + 1) : "bin";
        if (!allowedExt.contains(ext.toLowerCase(Locale.ROOT))) {
            throw BizException.badRequest("不支持的文件类型：." + ext);
        }

        String hash = sha256(file);                                  // 内容指纹，和文件名无关
        String known = redis.opsForValue().get(HASH_KEY + hash);      // 同一个指纹之前传过吗
        String objectKey;
        boolean instant = false;
        if (known != null) {
            objectKey = known;                                        // 秒传：对象已在 MinIO，直接引用，不再上传
            instant = true;
            log.info("秒传命中 hash={} key={}", hash.substring(0, 12), objectKey);
        } else {
            objectKey = "materials/" + LocalDate.now().format(DateTimeFormatter.ofPattern("yyyy/MM"))
                    + "/" + UUID.randomUUID().toString().replace("-", "") + "." + ext;
            try (InputStream in = file.getInputStream()) {
                storage.put(objectKey, in, file.getSize(), file.getContentType());
            } catch (Exception e) {
                throw new IllegalStateException("文件上传失败：" + e.getMessage(), e);
            }
            redis.opsForValue().set(HASH_KEY + hash, objectKey, Duration.ofSeconds(dedupeTtlSeconds));
        }

        Material m = new Material();
        m.setTitle(title.trim());
        m.setDescription(description);
        m.setCategoryId(categoryId);
        m.setTags(tags);
        m.setCourse(course);
        m.setFileName(original);
        m.setObjectKey(objectKey);
        m.setFileSize(file.getSize());
        m.setContentType(file.getContentType());
        m.setUploaderId(uploaderId);
        m.setFileHash(hash);
        materialMapper.insert(m);
        evictListCache();
        log.info("上传资料 id={} key={} size={} instant={}", m.getId(), objectKey, file.getSize(), instant);

        Material saved = materialMapper.findById(m.getId());
        if (saved == null) {
            saved = m;
        }
        saved.setInstant(instant); // 页面据此提示「秒传」
        fillSizeText(saved);
        return saved;
    }

    /** 算内容的 SHA-256。文件不大（≤20MB）直接读进内存，够课程作业用 */
    static String sha256(MultipartFile file) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(file.getBytes()));
        } catch (Exception e) {
            throw new IllegalStateException("计算文件指纹失败：" + e.getMessage(), e);
        }
    }

    // ------------------------- 检索（带缓存） -------------------------

    public Map<String, Object> page(String status, Long categoryId, Long uploaderId, String keyword,
                                    int page, int size) {
        page = Math.max(1, page);
        size = Math.max(1, Math.min(50, size));
        String key = LIST_KEY + status + ":" + categoryId + ":" + uploaderId + ":"
                + (keyword == null ? "" : keyword) + ":" + page + ":" + size;

        String cached = redis.opsForValue().get(key);
        if (cached != null) {
            try {
                @SuppressWarnings("unchecked")
                Map<String, Object> body = json.readValue(cached, Map.class);
                body.put("cacheHit", true);
                return body;
            } catch (Exception e) {
                log.warn("列表缓存反序列化失败，回源查库：{}", e.getMessage());
            }
        }

        int offset = (page - 1) * size;
        List<Material> rows = materialMapper.search(status, categoryId, uploaderId, keyword, offset, size);
        rows.forEach(this::fillSizeText);
        int total = materialMapper.count(status, categoryId, uploaderId, keyword);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("list", rows);
        body.put("total", total);
        body.put("page", page);
        body.put("size", size);
        body.put("cacheHit", false);
        try {
            redis.opsForValue().set(key, json.writeValueAsString(body), Duration.ofSeconds(cacheSeconds));
        } catch (Exception e) {
            log.warn("写列表缓存失败：{}", e.getMessage());
        }
        return body;
    }

    // ------------------------- 详情 / 下载 -------------------------

    /** 详情：浏览量先在 Redis 里加，定时任务再批量落库 */
    public Material detail(Long id) {
        return detail(id, null);
    }

    /**
     * 详情（带访问者）：未通过审核的资料只有上传者本人和教师能看，
     * 其他人一律当作不存在，避免用 id 猜出待审核内容。
     */
    public Material detail(Long id, User viewer) {
        Material m = requireVisible(id, viewer);
        redis.opsForValue().increment(VIEW_KEY + id);
        redis.opsForZSet().incrementScore(HOT_KEY, String.valueOf(id), 1);
        m.setViewCount(m.getViewCount() + (int) currentPendingViews(id));
        return m;
    }

    /**
     * 可见性校验：未通过审核的资料只有上传者本人和教师/管理员能看，
     * 其他人一律当作不存在，避免用 id 猜出待审核内容。
     * 与 detail 的区别是不计浏览量，预览接口复用它。
     */
    public Material requireVisible(Long id, User viewer) {
        Material m = materialMapper.findById(id);
        if (m == null) {
            throw BizException.notFound("资料不存在");
        }
        if (!"APPROVED".equals(m.getStatus())) {
            boolean owner = viewer != null && m.getUploaderId() != null
                    && m.getUploaderId().equals(viewer.getId());
            boolean staff = viewer != null
                    && ("TEACHER".equals(viewer.getRole()) || "ADMIN".equals(viewer.getRole()));
            if (!owner && !staff) {
                throw BizException.notFound("资料不存在");
            }
        }
        fillSizeText(m);
        return m;
    }

    public String downloadUrl(Long id) {
        Material m = materialMapper.findById(id);
        if (m == null) {
            throw BizException.notFound("资料不存在");
        }
        if (!"APPROVED".equals(m.getStatus())) {
            throw BizException.forbidden("资料尚未通过审核，不能下载");
        }
        materialMapper.addDownloadCount(id);
        redis.opsForZSet().incrementScore(HOT_KEY, String.valueOf(id), 3);
        return storage.presignedGetUrl(m.getObjectKey(), 30);
    }

    // ------------------------- 审核 -------------------------

    @Transactional
    public Material audit(Long id, boolean pass, String remark) {
        Material m = materialMapper.findById(id);
        if (m == null) {
            throw BizException.notFound("资料不存在");
        }
        if (!"PENDING".equals(m.getStatus())) {
            throw BizException.badRequest("该资料已审核过，当前状态：" + m.getStatusName());
        }
        materialMapper.updateAudit(id, pass ? "APPROVED" : "REJECTED", remark);
        evictListCache();
        return materialMapper.findById(id);
    }

    public List<Material> pending() {
        List<Material> rows = materialMapper.search("PENDING", null, null, null, 0, 100);
        rows.forEach(this::fillSizeText);
        return rows;
    }

    /** 热门排行：直接从 Redis ZSet 取前 N 名，不查库排序 */
    public List<Material> hot(int n) {
        Set<String> ids = redis.opsForZSet().reverseRange(HOT_KEY, 0, n - 1);
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        List<Material> rows = materialMapper.findByIds(String.join(",", ids));
        rows.forEach(this::fillSizeText);
        return rows;
    }

    // ------------------------- 内部工具 -------------------------

    private long currentPendingViews(Long id) {
        String v = redis.opsForValue().get(VIEW_KEY + id);
        return v == null ? 0 : Long.parseLong(v);
    }

    private void evictListCache() {
        Set<String> keys = redis.keys(LIST_KEY + "*");
        if (keys != null && !keys.isEmpty()) {
            redis.delete(keys);
        }
    }

    private void fillSizeText(Material m) {
        if (m.getFileSize() == null) {
            return;
        }
        long size = m.getFileSize();
        if (size < 1024) {
            m.setSizeText(size + " B"); // 小文件按字节显示，不然会变成 0 KB
            return;
        }
        long kb = size / 1024;
        m.setSizeText(kb < 1024 ? kb + " KB" : String.format("%.1f MB", kb / 1024.0));
    }

    public long pendingViewCount() {
        Set<String> keys = redis.keys(VIEW_KEY + "*");
        return keys == null ? 0 : keys.size();
    }
}
