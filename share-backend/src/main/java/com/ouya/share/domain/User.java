package com.ouya.share.domain;

import lombok.Data;

import java.time.LocalDateTime;

/** 用户：STUDENT / TEACHER / ADMIN */
@Data
public class User {
    private Long id;
    private String username;
    private String passwordHash;
    private String realName;
    private String role;
    private Integer status;
    private LocalDateTime createdAt;

    public String getRoleName() {
        return switch (role == null ? "" : role) {
            case "TEACHER" -> "教师";
            case "ADMIN" -> "管理员";
            default -> "学生";
        };
    }
}
