package com.ouya.share.domain;

import lombok.Data;

import java.time.LocalDateTime;

/** 学习资料 */
@Data
public class Material {
    private Long id;
    private String title;
    private String description;
    private Long categoryId;
    private String categoryName;
    private String tags;
    private String course;
    private String fileName;
    private String objectKey;
    private Long fileSize;
    private String contentType;
    private Long uploaderId;
    private String uploaderName;
    /** PENDING 待审核 / APPROVED 已通过 / REJECTED 已驳回 */
    private String status;
    private String auditRemark;
    private Integer viewCount;
    private Integer downloadCount;
    private LocalDateTime createdAt;
    private LocalDateTime auditedAt;
    /** 文件内容的 SHA-256，秒传按它比对；同一份文件重复上传只存一份对象 */
    private String fileHash;
    /** 只用于页面展示：这次上传是不是秒传（Redis 里已有同样的指纹） */
    private Boolean instant;
    /** 只用于页面展示，不是表字段 */
    private String sizeText;

    public String getStatusName() {
        return switch (status == null ? "" : status) {
            case "APPROVED" -> "已通过";
            case "REJECTED" -> "已驳回";
            default -> "待审核";
        };
    }
}
