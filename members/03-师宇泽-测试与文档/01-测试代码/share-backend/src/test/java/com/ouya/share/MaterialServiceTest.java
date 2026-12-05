package com.ouya.share;

import com.ouya.share.common.BizException;
import com.ouya.share.domain.Material;
import com.ouya.share.service.MaterialService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** 资料上传（MinIO）、列表缓存（Redis）、审核与下载 */
@SpringBootTest
class MaterialServiceTest {

    @Autowired
    private MaterialService materialService;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private StringRedisTemplate redis;

    private Long createdId;

    @AfterEach
    void clean() {
        if (createdId != null) {
            jdbc.update("DELETE FROM material WHERE id = ?", createdId);
            redis.delete("share:view:" + createdId);
            redis.opsForZSet().remove("share:hot", String.valueOf(createdId));
            var keys = redis.keys("share:list:*");
            if (keys != null && !keys.isEmpty()) {
                redis.delete(keys);
            }
        }
    }

    private Material upload(String title) {
        MockMultipartFile file = new MockMultipartFile("file", "测试资料.txt", "text/plain",
                ("单元测试内容：" + title).getBytes(StandardCharsets.UTF_8));
        Material m = materialService.upload(file, title, "单元测试用资料", 1L, "测试,单元测试", "综合能力实训", 3L);
        createdId = m.getId();
        return m;
    }

    @Test
    @DisplayName("上传后文件进对象存储、数据库状态为待审核、详情能读到 objectKey")
    void uploadWritesObjectAndRow() {
        Material m = upload("上传测试-" + System.nanoTime());
        assertEquals("PENDING", m.getStatus());
        assertNotNull(m.getObjectKey());
        assertTrue(m.getObjectKey().startsWith("materials/"));
        assertEquals("测试资料.txt", m.getFileName());
        assertTrue(m.getFileSize() > 0);
    }

    @Test
    @DisplayName("列表第一次查库、第二次命中 Redis 缓存")
    void listHitsCache() {
        upload("缓存测试-" + System.nanoTime());
        Map<String, Object> first = materialService.page("APPROVED", null, null, null, 1, 5);
        assertNotNull(first.get("list"));
        Map<String, Object> second = materialService.page("APPROVED", null, null, null, 1, 5);
        assertEquals(Boolean.TRUE, second.get("cacheHit"), "第二次查询应命中缓存");
    }

    @Test
    @DisplayName("审核通过后才能下载；重复审核被拒绝")
    void auditFlow() {
        Material m = upload("审核测试-" + System.nanoTime());

        BizException e = assertThrows(BizException.class, () -> materialService.downloadUrl(m.getId()));
        assertEquals(403, e.getHttpStatus(), "未审核资料不能下载");

        Material approved = materialService.audit(m.getId(), true, "内容完整");
        assertEquals("APPROVED", approved.getStatus());

        String url = materialService.downloadUrl(m.getId());
        assertTrue(url.contains("X-Amz-Signature"), "下载地址应是对象存储的预签名 URL：" + url);

        BizException again = assertThrows(BizException.class,
                () -> materialService.audit(m.getId(), true, "再审核一次"));
        assertEquals(400, again.getHttpStatus());
    }

    @Test
    @DisplayName("浏览详情后在 Redis 里累计浏览量与热度分")
    void viewCountedInRedis() {
        Material m = upload("浏览量测试-" + System.nanoTime());
        materialService.audit(m.getId(), true, "浏览用例先发布");
        materialService.detail(m.getId());
        materialService.detail(m.getId());

        String views = redis.opsForValue().get("share:view:" + m.getId());
        assertEquals("2", views);
        Double score = redis.opsForZSet().score("share:hot", String.valueOf(m.getId()));
        assertNotNull(score);
        assertEquals(2.0, score, 0.001);

        List<Material> hot = materialService.hot(10);
        assertTrue(hot.stream().anyMatch(x -> x.getId().equals(m.getId())));
    }
}
