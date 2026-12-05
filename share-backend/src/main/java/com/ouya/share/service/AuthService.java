package com.ouya.share.service;

import com.ouya.share.common.BizException;
import com.ouya.share.domain.User;
import com.ouya.share.mapper.UserMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * 登录注册与登录态。
 *
 * <p>登录态放在 Redis 而不是 JWT 里的原因：服务端可以随时让某个 token 失效（退出登录、封禁账号），
 * 也天然带过期时间，不需要自己写过期清理。每次访问续期，等于「活跃就不过期」。</p>
 */
@Service
public class AuthService {

    private static final String TOKEN_KEY = "share:token:";

    private final UserMapper userMapper;
    private final StringRedisTemplate redis;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    private final long ttlSeconds;

    public AuthService(UserMapper userMapper,
                       StringRedisTemplate redis,
                       @Value("${app.token-ttl-seconds}") long ttlSeconds) {
        this.userMapper = userMapper;
        this.redis = redis;
        this.ttlSeconds = ttlSeconds;
    }

    public User register(String username, String password, String realName, String role) {
        if (username == null || username.trim().length() < 3) {
            throw BizException.badRequest("用户名至少 3 个字符");
        }
        if (password == null || password.length() < 6) {
            throw BizException.badRequest("密码至少 6 位");
        }
        if (userMapper.findByUsername(username) != null) {
            throw BizException.badRequest("用户名已存在");
        }
        User u = new User();
        u.setUsername(username.trim());
        u.setPasswordHash(encoder.encode(password));
        u.setRealName(realName == null || realName.isBlank() ? username : realName);
        u.setRole(switch (role == null ? "" : role.trim()) {
            case "ADMIN" -> "ADMIN";
            case "TEACHER" -> "TEACHER";
            default -> "STUDENT";
        });
        userMapper.insert(u);
        return u;
    }

    /** 登录成功返回 token，token -> userId 写进 Redis */
    public Map<String, Object> login(String username, String password) {
        User user = userMapper.findByUsername(username);
        if (user == null || !encoder.matches(password, user.getPasswordHash())) {
            throw BizException.unauthorized("用户名或密码错误");
        }
        if (user.getStatus() != null && user.getStatus() == 0) {
            throw BizException.forbidden("账号已被停用");
        }
        String token = UUID.randomUUID().toString().replace("-", "");
        redis.opsForValue().set(TOKEN_KEY + token, String.valueOf(user.getId()), Duration.ofSeconds(ttlSeconds));

        Map<String, Object> body = new HashMap<>();
        body.put("token", token);
        body.put("userId", user.getId());
        body.put("username", user.getUsername());
        body.put("realName", user.getRealName());
        body.put("role", user.getRole());
        body.put("roleName", user.getRoleName());
        return body;
    }

    /** 每次请求校验并续期；返回 null 表示未登录 */
    public User resolve(String token) {
        if (token == null || token.isBlank()) {
            return null;
        }
        String key = TOKEN_KEY + token;
        String userId = redis.opsForValue().get(key);
        if (userId == null) {
            return null;
        }
        redis.expire(key, Duration.ofSeconds(ttlSeconds));
        return userMapper.findById(Long.valueOf(userId));
    }

    public void logout(String token) {
        if (token != null) {
            redis.delete(TOKEN_KEY + token);
        }
    }
}
