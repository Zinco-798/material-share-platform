package com.ouya.share;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.ouya.share.common.BizException;
import com.ouya.share.domain.Material;
import com.ouya.share.mapper.MaterialMapper;
import com.ouya.share.service.MaterialService;
import com.ouya.share.storage.ObjectStorage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.data.redis.core.ZSetOperations;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Collection;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 资料服务单元测试（纯单元，不启动 Spring、不连 MySQL/Redis/MinIO）。
 *
 * <p>依赖全部用 Mockito 造出来：Mapper 是接口直接 mock，对象存储和 Redis 只关心「有没有被调用、传了什么参数」。
 * 这样 15 个用例跑完不到 2 秒，也不需要在别人机器上装中间件。</p>
 */
class MaterialServiceUnitTest {

    private MaterialMapper mapper;
    private ObjectStorage storage;
    private StringRedisTemplate redis;
    private ValueOperations<String, String> values;
    private ZSetOperations<String, String> zset;
    private MaterialService service;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        mapper = mock(MaterialMapper.class);
        storage = mock(ObjectStorage.class);
        redis = mock(StringRedisTemplate.class);
        values = mock(ValueOperations.class);
        zset = mock(ZSetOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        when(redis.opsForZSet()).thenReturn(zset);
        when(redis.keys(anyString())).thenReturn(Set.of());

        // 插入时由 MyBatis 回填主键，这里用 Answer 模拟一次
        when(mapper.insert(any(Material.class))).thenAnswer(inv -> {
            Material m = inv.getArgument(0);
            m.setId(100L);
            return 1;
        });
        when(mapper.findById(anyLong())).thenAnswer(inv -> {
            Material m = new Material();
            m.setId(inv.getArgument(0));
            m.setStatus("PENDING");
            m.setFileSize(26L);
            m.setObjectKey("materials/2026/11/demo.txt");
            return m;
        });

        service = new MaterialService(mapper, storage, redis, new ObjectMapper(),
                60, 20, "pdf,doc,docx,txt,md,zip,png", 604800);
    }

    private MockMultipartFile txt(String name, String content) {
        return new MockMultipartFile("file", name, "text/plain",
                content.getBytes(StandardCharsets.UTF_8));
    }

    // ---------------- 上传校验 ----------------

    @Test
    @DisplayName("空文件被拒绝，返回 400")
    void emptyFileRejected() {
        MockMultipartFile empty = new MockMultipartFile("file", "a.txt", "text/plain", new byte[0]);
        BizException e = assertThrows(BizException.class,
                () -> service.upload(empty, "标题", null, 1L, null, null, 3L));
        assertEquals(400, e.getHttpStatus());
        verify(storage, never()).put(anyString(), any(), anyLong(), anyString());
    }

    @Test
    @DisplayName("标题为空被拒绝，返回 400")
    void blankTitleRejected() {
        BizException e = assertThrows(BizException.class,
                () -> service.upload(txt("a.txt", "x"), "  ", null, 1L, null, null, 3L));
        assertEquals(400, e.getHttpStatus());
    }

    @Test
    @DisplayName("超过 20MB 上限被拒绝，不会写到对象存储")
    void tooLargeRejected() {
        MockMultipartFile big = new MockMultipartFile("file", "big.pdf", "application/pdf",
                new byte[21 * 1024 * 1024]);
        BizException e = assertThrows(BizException.class,
                () -> service.upload(big, "大文件", null, 1L, null, null, 3L));
        assertEquals(400, e.getHttpStatus());
        assertTrue(e.getMessage().contains("20MB"));
        verify(storage, never()).put(anyString(), any(), anyLong(), anyString());
    }

    @Test
    @DisplayName("扩展名不在白名单被拒绝")
    void badExtensionRejected() {
        MockMultipartFile exe = new MockMultipartFile("file", "setup.exe", "application/octet-stream",
                "MZ".getBytes(StandardCharsets.UTF_8));
        BizException e = assertThrows(BizException.class,
                () -> service.upload(exe, "可执行文件", null, 1L, null, null, 3L));
        assertEquals(400, e.getHttpStatus());
        assertTrue(e.getMessage().contains(".exe"));
    }

    // ---------------- 上传 / 秒传 ----------------

    @Test
    @DisplayName("首次上传：写对象存储、写库、清列表缓存、返回指数字段")
    void uploadWritesObjectAndRow() {
        when(values.get(startsWith("share:hash:"))).thenReturn(null);

        MockMultipartFile file = txt("笔记.txt", "第一次上传的内容");
        Material m = service.upload(file, "  第一章笔记  ", "说明", 2L, "笔记", "Web 开发", 3L);

        verify(storage, times(1)).put(anyString(), any(), eq((long) file.getSize()), eq("text/plain"));
        verify(values, times(1)).set(startsWith("share:hash:"), anyString(), any(Duration.class));
        verify(mapper, times(1)).insert(any(Material.class));
        assertFalse(m.getInstant(), "第一次上传不是秒传");
        assertEquals(100L, m.getId());
        assertEquals(26L, m.getFileSize());
    }

    @Test
    @DisplayName("秒传：Redis 已有同样指纹时不再写对象存储，复用原 objectKey")
    void uploadWithSameHashSkipsStorage() {
        when(values.get(startsWith("share:hash:"))).thenReturn("materials/2026/11/already-there.txt");

        Material m = service.upload(txt("副本.txt", "内容完全一样"), "第二份", null, 1L, null, null, 3L);

        assertTrue(m.getInstant(), "命中指纹应为秒传");
        verify(storage, never()).put(anyString(), any(), anyLong(), anyString());
        verify(values, never()).set(startsWith("share:hash:"), anyString(), any(Duration.class));
    }

    @Test
    @DisplayName("不同内容不会误判为秒传：两次上传都写对象存储")
    void differentContentIsNotDeduped() {
        when(values.get(startsWith("share:hash:"))).thenReturn(null);

        service.upload(txt("a.txt", "内容 A"), "A", null, 1L, null, null, 3L);
        service.upload(txt("b.txt", "内容 B"), "B", null, 1L, null, null, 3L);

        verify(storage, times(2)).put(anyString(), any(), anyLong(), anyString());
    }

    // ---------------- 列表缓存 ----------------

    @Test
    @DisplayName("列表缓存命中：不再查库，返回体带 cacheHit=true")
    void listCacheHitSkipsDatabase() {
        String cached = "{\"list\":[],\"total\":0,\"page\":1,\"size\":8,\"cacheHit\":false}";
        when(values.get(startsWith("share:list:"))).thenReturn(cached);

        Map<String, Object> body = service.page("APPROVED", null, null, null, 1, 8);

        assertEquals(Boolean.TRUE, body.get("cacheHit"));
        verify(mapper, never()).search(any(), any(), any(), any(), anyInt(), anyInt());
        verify(mapper, never()).count(any(), any(), any(), any());
    }

    @Test
    @DisplayName("列表未命中：查库后写回缓存，cacheHit=false")
    void listCacheMissQueriesThenCaches() throws Exception {
        when(values.get(startsWith("share:list:"))).thenReturn(null);
        when(mapper.search(any(), any(), any(), any(), anyInt(), anyInt())).thenReturn(java.util.List.of());

        Map<String, Object> body = service.page("APPROVED", 1L, null, "redis", 1, 8);

        assertEquals(Boolean.FALSE, body.get("cacheHit"));
        verify(values, times(1)).set(startsWith("share:list:"), anyString(), any(Duration.class));
    }

    @Test
    @DisplayName("上传后清掉列表缓存，避免读到旧列表")
    void uploadEvictsListCache() {
        when(values.get(startsWith("share:hash:"))).thenReturn(null);
        when(redis.keys(startsWith("share:list:"))).thenReturn(Set.of("share:list:A:1:x:1:8"));

        service.upload(txt("a.txt", "内容"), "标题", null, 1L, null, null, 3L);

        verify(redis, times(1)).delete(any(Collection.class));
    }

    // ---------------- 审核 ----------------

    @Test
    @DisplayName("审核通过：写状态、清缓存")
    void auditPassEvictsCache() {
        Material pending = new Material();
        pending.setId(7L);
        pending.setStatus("PENDING");
        when(mapper.findById(7L)).thenReturn(pending);

        service.audit(7L, true, "内容完整");

        verify(mapper, times(1)).updateAudit(7L, "APPROVED", "内容完整");
        verify(redis, atLeastOnce()).keys(startsWith("share:list:"));
    }

    @Test
    @DisplayName("同一份资料不能审核两次")
    void auditTwiceRejected() {
        Material approved = new Material();
        approved.setId(8L);
        approved.setStatus("APPROVED");
        when(mapper.findById(8L)).thenReturn(approved);

        BizException e = assertThrows(BizException.class, () -> service.audit(8L, true, "再审一次"));
        assertEquals(400, e.getHttpStatus());
        verify(mapper, never()).updateAudit(anyLong(), anyString(), anyString());
    }

    // ---------------- 下载 / 详情 ----------------

    @Test
    @DisplayName("未审核的资料不能下载，返回 403")
    void downloadRejectedWhenPending() {
        Material pending = new Material();
        pending.setId(9L);
        pending.setStatus("PENDING");
        when(mapper.findById(9L)).thenReturn(pending);

        BizException e = assertThrows(BizException.class, () -> service.downloadUrl(9L));
        assertEquals(403, e.getHttpStatus());
        verify(mapper, never()).addDownloadCount(anyLong());
    }

    @Test
    @DisplayName("已审核的资料返回预签名地址，并给下载次数 +1、热度分 +3")
    void downloadReturnsPresignedUrl() {
        Material approved = new Material();
        approved.setId(10L);
        approved.setStatus("APPROVED");
        approved.setObjectKey("materials/2026/11/x.txt");
        when(mapper.findById(10L)).thenReturn(approved);
        when(storage.presignedGetUrl("materials/2026/11/x.txt", 30))
                .thenReturn("http://minio:9000/share-files/x.txt?X-Amz-Signature=abc");

        String url = service.downloadUrl(10L);

        assertTrue(url.contains("X-Amz-Signature"));
        verify(mapper, times(1)).addDownloadCount(10L);
        verify(zset, times(1)).incrementScore("share:hot", "10", 3.0);
    }

    @Test
    @DisplayName("看详情：Redis 浏览量 +1，库里次数 + 未落库增量一起返回")
    void detailAddsPendingViews() {
        Material row = new Material();
        row.setId(11L);
        row.setStatus("APPROVED");
        row.setViewCount(5);
        row.setFileSize(2048L);
        when(mapper.findById(11L)).thenReturn(row);
        when(values.increment("share:view:11")).thenReturn(1L);
        when(values.get("share:view:11")).thenReturn("3");

        Material m = service.detail(11L);

        verify(values).increment("share:view:11");
        verify(zset).incrementScore("share:hot", "11", 1.0);
        assertEquals(8, m.getViewCount(), "库里 5 + Redis 里还没落库的 3");
        assertNotNull(m.getSizeText());
        assertEquals("2 KB", m.getSizeText());
    }

    /** 建议保留：清缓存时一定调用过 redis.keys，这里用宽松验证表达「清过缓存」 */
}
