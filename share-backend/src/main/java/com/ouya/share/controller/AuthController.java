package com.ouya.share.controller;

import com.ouya.share.common.ApiResult;
import com.ouya.share.common.BizException;
import com.ouya.share.domain.User;
import com.ouya.share.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/register")
    public ApiResult<Map<String, Object>> register(@RequestBody Map<String, String> body) {
        // 自助注册只开放学生与教师，管理员账号由初始化脚本或数据库直接建立
        String role = body.get("role");
        if (!"TEACHER".equals(role)) {
            role = "STUDENT";
        }
        User u = authService.register(body.get("username"), body.get("password"),
                body.get("realName"), role);
        Map<String, Object> data = new HashMap<>();
        data.put("id", u.getId());
        data.put("username", u.getUsername());
        return ApiResult.ok(data);
    }

    @PostMapping("/login")
    public ApiResult<Map<String, Object>> login(@RequestBody Map<String, String> body) {
        return ApiResult.ok(authService.login(body.get("username"), body.get("password")));
    }

    @PostMapping("/logout")
    public ApiResult<Void> logout(HttpServletRequest request) {
        authService.logout((String) request.getAttribute("token"));
        return ApiResult.ok(null);
    }

    @GetMapping("/me")
    public ApiResult<Map<String, Object>> me(HttpServletRequest request) {
        User user = (User) request.getAttribute("user");
        if (user == null) {
            throw BizException.unauthorized("未登录或登录已过期");
        }
        Map<String, Object> data = new HashMap<>();
        data.put("id", user.getId());
        data.put("username", user.getUsername());
        data.put("realName", user.getRealName());
        data.put("role", user.getRole());
        data.put("roleName", user.getRoleName());
        return ApiResult.ok(data);
    }
}
