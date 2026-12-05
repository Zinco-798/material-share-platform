package com.ouya.share.bootstrap;

import com.ouya.share.domain.Material;
import com.ouya.share.domain.User;
import com.ouya.share.mapper.CategoryMapper;
import com.ouya.share.mapper.MaterialMapper;
import com.ouya.share.mapper.UserMapper;
import com.ouya.share.service.AuthService;
import com.ouya.share.storage.ObjectStorage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;

/**
 * 首次启动灌演示数据：3 个账号 + 4 个分类 + 5 条资料（其中 2 条待审核）。
 * 演示文件是真实写进对象存储的小文本文件，下载链接能点开。
 */
@Component
public class DemoDataInitializer implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoDataInitializer.class);

    private final UserMapper userMapper;
    private final MaterialMapper materialMapper;
    private final CategoryMapper categoryMapper;
    private final AuthService authService;
    private final ObjectStorage storage;
    private final JdbcTemplate jdbc;

    public DemoDataInitializer(UserMapper userMapper, MaterialMapper materialMapper,
                               CategoryMapper categoryMapper, AuthService authService,
                               ObjectStorage storage, JdbcTemplate jdbc) {
        this.userMapper = userMapper;
        this.materialMapper = materialMapper;
        this.categoryMapper = categoryMapper;
        this.authService = authService;
        this.storage = storage;
        this.jdbc = jdbc;
    }

    @Override
    public void run(String... args) {
        if (userMapper.count() > 0) {
            return;
        }
        User teacher = authService.register("teacher", "123456", "陈晨", "TEACHER");
        User admin = authService.register("admin", "123456", "教务管理员", "ADMIN");
        User student = authService.register("caobingzhuo", "123456", "曹秉卓", "STUDENT");

        jdbc.update("INSERT INTO category (name, sort) VALUES ('课件', 1), ('笔记', 2), ('真题', 3), ('工具与代码', 4)");
        List<Long> cats = jdbc.queryForList("SELECT id FROM category ORDER BY sort", Long.class);

        seed("软件工程 第3章 需求分析 课件", "需求分析的三个层次与用例建模，含课堂练习答案。", cats.get(0),
                "需求分析,用例图,UML", "软件工程", "kejian-xuqiu.txt", student.getId(), "APPROVED",
                36, 12);
        seed("数据库 期末复习提纲（含范式例题）", "1NF/2NF/3NF 判断方法与 12 道典型例题。", cats.get(1),
                "数据库,范式,复习", "数据库原理", "fuxi-shujuku.txt", student.getId(), "APPROVED",
                58, 21);
        seed("软件测试 历年真题整理 2021-2025", "按题型分类，附参考答案要点。", cats.get(2),
                "软件测试,真题", "软件测试", "zhenti-ruanjianceshi.txt", teacher.getId(), "APPROVED",
                74, 33);
        seed("Redis 缓存穿透/击穿/雪崩 实践笔记", "三种问题的区别与代码级解决思路。", cats.get(1),
                "Redis,缓存,面试", "Web 开发", "note-redis.txt", student.getId(), "APPROVED",
                45, 18);
        seed("MinIO 对象存储接入示例代码", "Spring Boot 集成 MinIO 的最小可用示例。", cats.get(3),
                "MinIO,对象存储,代码", "Web 开发", "demo-minio.txt", student.getId(), "PENDING",
                0, 0);
        seed("期末大作业评分细则（待审核）", "团队作业的评分维度与分值分布。", cats.get(0),
                "作业,评分", "综合能力实训", "xize.txt", teacher.getId(), "PENDING", 0, 0);

        log.info("演示数据就绪：teacher/admin/caobingzhuo，密码均为 123456；资料 {} 条",
                materialMapper.count(null, null, null, null));
    }

    private void seed(String title, String desc, Long catId, String tags, String course,
                      String fileName, Long uploaderId, String status, int views, int downloads) {
        String objectKey = "materials/demo/" + fileName;
        byte[] content = ("【演示文件】" + title + "\n\n这是学习资料共享平台的演示资料，内容为占位文本。\n"
                + "上传后可下载，下载走 MinIO 预签名地址。\n").getBytes(StandardCharsets.UTF_8);
        try {
            storage.put(objectKey, new ByteArrayInputStream(content), content.length, "text/plain; charset=utf-8");
        } catch (Exception e) {
            log.warn("演示文件写入对象存储失败：{}", e.getMessage());
        }
        Material m = new Material();
        m.setTitle(title);
        m.setDescription(desc);
        m.setCategoryId(catId);
        m.setTags(tags);
        m.setCourse(course);
        m.setFileName(fileName);
        m.setObjectKey(objectKey);
        m.setFileSize((long) content.length);
        m.setContentType("text/plain");
        m.setUploaderId(uploaderId);
        materialMapper.insert(m);
        jdbc.update("UPDATE material SET status = ?, view_count = ?, download_count = ?, "
                + "audited_at = CASE WHEN ? = 'APPROVED' THEN NOW() ELSE NULL END WHERE id = ?",
                status, views, downloads, status, m.getId());
    }
}
