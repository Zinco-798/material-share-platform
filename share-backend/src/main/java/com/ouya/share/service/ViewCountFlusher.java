package com.ouya.share.service;

import com.ouya.share.mapper.MaterialMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.Set;

/**
 * 浏览量落库任务。
 *
 * <p>详情页每被打开一次，只在 Redis 里给 share:view:{id} 加 1，不碰数据库；
 * 每 30 秒把这批增量一次性写回 material.view_count，再删掉计数器。
 * 好处是高频浏览不会变成高频 UPDATE，数据库压力被削平。</p>
 */
@Service
public class ViewCountFlusher {

    private static final Logger log = LoggerFactory.getLogger(ViewCountFlusher.class);
    private static final String VIEW_KEY = "share:view:";

    private final StringRedisTemplate redis;
    private final MaterialMapper materialMapper;

    public ViewCountFlusher(StringRedisTemplate redis, MaterialMapper materialMapper) {
        this.redis = redis;
        this.materialMapper = materialMapper;
    }

    @Scheduled(fixedDelay = 30000, initialDelay = 30000)
    public void flush() {
        Set<String> keys = redis.keys(VIEW_KEY + "*");
        if (keys == null || keys.isEmpty()) {
            return;
        }
        int flushed = 0;
        for (String key : keys) {
            String v = redis.opsForValue().get(key);
            if (v == null) {
                continue;
            }
            int delta = Integer.parseInt(v);
            Long id = Long.valueOf(key.substring(VIEW_KEY.length()));
            materialMapper.addViewCount(id, delta);
            redis.delete(key);
            flushed += delta;
        }
        log.info("浏览量落库：{} 个计数器，共 {} 次浏览", keys.size(), flushed);
    }
}
