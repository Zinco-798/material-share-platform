-- 学习资料共享平台 建表脚本（MySQL 8.0 / InnoDB / utf8mb4）
-- 只建不删：重复执行不会把已有数据清掉（演示前想清空，先手工 DROP DATABASE share）
SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS share DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE share;

-- 用户（表名带 sys_ 前缀，避开 user 关键字）
CREATE TABLE sys_user (
    id            BIGINT       NOT NULL AUTO_INCREMENT,
    username      VARCHAR(32)  NOT NULL COMMENT '登录名',
    password_hash VARCHAR(100) NOT NULL COMMENT 'BCrypt 摘要，不存明文',
    real_name     VARCHAR(32)  NOT NULL,
    role          VARCHAR(16)  NOT NULL DEFAULT 'STUDENT' COMMENT 'STUDENT/TEACHER/ADMIN',
    status        TINYINT      NOT NULL DEFAULT 1 COMMENT '1 正常 0 停用',
    created_at    DATETIME     NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_username (username)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT '用户';

-- 分类
CREATE TABLE category (
    id   BIGINT      NOT NULL AUTO_INCREMENT,
    name VARCHAR(32) NOT NULL,
    sort INT         NOT NULL DEFAULT 0,
    PRIMARY KEY (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT '资料分类';

-- 资料：文件本体在 MinIO，这里只存 object_key
CREATE TABLE material (
    id             BIGINT       NOT NULL AUTO_INCREMENT,
    title          VARCHAR(120) NOT NULL,
    description    VARCHAR(500) NULL,
    category_id    BIGINT       NULL,
    tags           VARCHAR(120) NULL COMMENT '逗号分隔',
    course         VARCHAR(64)  NULL,
    file_name      VARCHAR(200) NOT NULL COMMENT '原始文件名',
    object_key     VARCHAR(200) NOT NULL COMMENT 'MinIO 对象键',
    file_size      BIGINT       NOT NULL DEFAULT 0,
    content_type   VARCHAR(100) NULL,
    uploader_id    BIGINT       NOT NULL,
    status         VARCHAR(16)  NOT NULL DEFAULT 'PENDING' COMMENT 'PENDING/APPROVED/REJECTED',
    audit_remark   VARCHAR(200) NULL,
    view_count     INT          NOT NULL DEFAULT 0,
    download_count INT          NOT NULL DEFAULT 0,
    created_at     DATETIME     NOT NULL,
    audited_at     DATETIME     NULL,
    file_hash      CHAR(64)     NULL COMMENT '内容 SHA-256，秒传用',
    PRIMARY KEY (id),
    KEY idx_status (status),
    KEY idx_category (category_id),
    KEY idx_uploader (uploader_id),
    KEY idx_file_hash (file_hash)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT '学习资料';

-- 收藏
CREATE TABLE favorite (
    id          BIGINT   NOT NULL AUTO_INCREMENT,
    user_id     BIGINT   NOT NULL,
    material_id BIGINT   NOT NULL,
    created_at  DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_user_material (user_id, material_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COMMENT '收藏';
