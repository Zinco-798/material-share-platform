package com.ouya.share.storage;

import java.io.InputStream;

/**
 * 对象存储抽象。生产用 MinIO，本地没有 MinIO 服务时由配置决定是否降级到本地磁盘。
 * 抽取接口的目的是让 Service 不依赖具体实现，也方便单元测试替换成内存实现。
 */
public interface ObjectStorage {

    /** 上传文件，key 形如 materials/2026/11/uuid.pdf */
    void put(String key, InputStream in, long size, String contentType);

    /** 生成带过期时间的下载地址（MinIO 的预签名 URL） */
    String presignedGetUrl(String key, int minutes);

    /** 读取文件内容（后端代理下载时用） */
    InputStream get(String key);

    /** 存储类型，页面上显示用：minio / local */
    String type();
}
