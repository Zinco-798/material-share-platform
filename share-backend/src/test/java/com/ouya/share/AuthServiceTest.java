package com.ouya.share;

import com.ouya.share.common.BizException;
import com.ouya.share.domain.User;
import com.ouya.share.service.AuthService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** 登录注册与 Redis 登录态 */
@SpringBootTest
class AuthServiceTest {

    @Autowired
    private AuthService authService;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private StringRedisTemplate redis;

    private String username;

    @AfterEach
    void clean() {
        if (username != null) {
            jdbc.update("DELETE FROM sys_user WHERE username = ?", username);
        }
    }

    @Test
    @DisplayName("注册成功后能用同一密码登录，token 写入 Redis 并能解析回当前用户")
    void registerThenLogin() {
        username = "t_" + System.nanoTime();
        authService.register(username, "123456", "测试用户", "STUDENT");

        Map<String, Object> login = authService.login(username, "123456");
        String token = (String) login.get("token");
        assertNotNull(token);
        assertEquals("测试用户", login.get("realName"));

        String cachedUserId = redis.opsForValue().get("share:token:" + token);
        assertNotNull(cachedUserId, "登录态应写入 Redis");

        User user = authService.resolve(token);
        assertNotNull(user);
        assertEquals(username, user.getUsername());
    }

    @Test
    @DisplayName("用户名重复注册被拒绝")
    void duplicateUsernameRejected() {
        username = "t_" + System.nanoTime();
        authService.register(username, "123456", "甲", "STUDENT");
        BizException e = assertThrows(BizException.class,
                () -> authService.register(username, "123456", "乙", "STUDENT"));
        assertEquals(400, e.getHttpStatus());
        assertTrue(e.getMessage().contains("已存在"));
    }

    @Test
    @DisplayName("密码错误抛 401，退出登录后 token 从 Redis 删除")
    void wrongPasswordAndLogout() {
        username = "t_" + System.nanoTime();
        authService.register(username, "123456", "测试用户", "STUDENT");

        BizException e = assertThrows(BizException.class, () -> authService.login(username, "654321"));
        assertEquals(401, e.getHttpStatus());

        String token = (String) authService.login(username, "123456").get("token");
        authService.logout(token);
        assertNull(redis.opsForValue().get("share:token:" + token));
        assertNull(authService.resolve(token), "退出后 token 应失效");
    }
}
