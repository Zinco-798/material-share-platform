package com.ouya.share.config;

import com.ouya.share.domain.User;
import com.ouya.share.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * 解析请求头里的 X-Token，把当前用户放进 request attribute。
 * 不做拦截（返回 false），是否必须登录由 Controller 决定，这样公开接口和登录接口共用一套解析。
 */
@Component
public class AuthInterceptor implements HandlerInterceptor {

    private final AuthService authService;

    public AuthInterceptor(AuthService authService) {
        this.authService = authService;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String token = request.getHeader("X-Token");
        if (token == null) {
            token = request.getParameter("token");
        }
        User user = authService.resolve(token);
        if (user != null) {
            request.setAttribute("user", user);
        }
        request.setAttribute("token", token);
        return true;
    }
}
