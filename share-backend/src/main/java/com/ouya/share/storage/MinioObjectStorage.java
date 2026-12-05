package com.ouya.share.storage;

import io.minio.BucketExistsArgs;
import io.minio.GetObjectArgs;
import io.minio.GetPresignedObjectUrlArgs;
import io.minio.MakeBucketArgs;
import io.minio.MinioClient;
import io.minio.PutObjectArgs;
import io.minio.http.Method;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.InputStream;
import java.util.concurrent.TimeUnit;

/**
 * MinIO 对象存储实现（MinIO Java SDK 8.5）。
 *
 * <p>endpoint / accessKey / secretKey / bucket 全部来自配置，换服务器只改 application.yaml。
 * 支持任何 S3 兼容服务（本机演示用 S3 兼容服务顶替 MinIO 二进制，SDK 调用方式完全一致）。</p>
 */
@Component
public class MinioObjectStorage implements ObjectStorage {

    private static final Logger log = LoggerFactory.getLogger(MinioObjectStorage.class);

    private final MinioClient client;
    private final String bucket;

    public MinioObjectStorage(@Value("${app.storage.endpoint}") String endpoint,
                              @Value("${app.storage.access-key}") String accessKey,
                              @Value("${app.storage.secret-key}") String secretKey,
                              @Value("${app.storage.bucket}") String bucket) {
        this.bucket = bucket;
        this.client = MinioClient.builder()
                .endpoint(endpoint)
                .credentials(accessKey, secretKey)
                .build();
        try {
            boolean exists = client.bucketExists(BucketExistsArgs.builder().bucket(bucket).build());
            if (!exists) {
                client.makeBucket(MakeBucketArgs.builder().bucket(bucket).build());
                log.info("创建 bucket {}", bucket);
            }
            log.info("对象存储就绪：{} bucket={}", endpoint, bucket);
        } catch (Exception e) {
            log.warn("对象存储连接失败（endpoint={}）：{}", endpoint, e.getMessage());
        }
    }

    @Override
    public void put(String key, InputStream in, long size, String contentType) {
        try {
            client.putObject(PutObjectArgs.builder()
                    .bucket(bucket)
                    .object(key)
                    .stream(in, size, -1)
                    .contentType(contentType == null ? "application/octet-stream" : contentType)
                    .build());
        } catch (Exception e) {
            throw new IllegalStateException("上传到对象存储失败：" + e.getMessage(), e);
        }
    }

    @Override
    public String presignedGetUrl(String key, int minutes) {
        try {
            return client.getPresignedObjectUrl(GetPresignedObjectUrlArgs.builder()
                    .method(Method.GET)
                    .bucket(bucket)
                    .object(key)
                    .expiry(minutes, TimeUnit.MINUTES)
                    .build());
        } catch (Exception e) {
            throw new IllegalStateException("生成下载地址失败：" + e.getMessage(), e);
        }
    }

    @Override
    public InputStream get(String key) {
        try {
            return client.getObject(GetObjectArgs.builder().bucket(bucket).object(key).build());
        } catch (Exception e) {
            throw new IllegalStateException("读取对象失败：" + e.getMessage(), e);
        }
    }

    @Override
    public String type() {
        return "minio";
    }
}
