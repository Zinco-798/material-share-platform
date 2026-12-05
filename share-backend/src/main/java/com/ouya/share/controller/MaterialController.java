package com.ouya.share.controller;

import com.ouya.share.common.ApiResult;
import com.ouya.share.common.BizException;
import com.ouya.share.domain.Category;
import com.ouya.share.domain.Material;
import com.ouya.share.domain.User;
import com.ouya.share.mapper.CategoryMapper;
import com.ouya.share.service.MaterialService;
import com.ouya.share.service.PreviewService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class MaterialController {

    private final MaterialService materialService;
    private final PreviewService previewService;
    private final CategoryMapper categoryMapper;

    public MaterialController(MaterialService materialService,
                              PreviewService previewService,
                              CategoryMapper categoryMapper) {
        this.materialService = materialService;
        this.previewService = previewService;
        this.categoryMapper = categoryMapper;
    }

    private User requireLogin(HttpServletRequest request) {
        User user = (User) request.getAttribute("user");
        if (user == null) {
            throw BizException.unauthorized("请先登录");
        }
        return user;
    }

    @GetMapping("/categories")
    public ApiResult<List<Category>> categories() {
        return ApiResult.ok(categoryMapper.findAll());
    }

    /** 资料列表：访客与学生只能看到已审核通过的，教师/管理员可按状态查 */
    @GetMapping("/materials")
    public ApiResult<Map<String, Object>> list(@RequestParam(defaultValue = "APPROVED") String status,
                                               @RequestParam(required = false) Long categoryId,
                                               @RequestParam(required = false) String keyword,
                                               @RequestParam(defaultValue = "1") int page,
                                               @RequestParam(defaultValue = "8") int size,
                                               HttpServletRequest request) {
        User user = (User) request.getAttribute("user");
        boolean staff = user != null
                && ("TEACHER".equals(user.getRole()) || "ADMIN".equals(user.getRole()));
        if (!staff) {
            status = "APPROVED";   // 防止通过 status 参数绕过审核看到未发布资料
        }
        return ApiResult.ok(materialService.page(status, categoryId, null, keyword, page, size));
    }

    @GetMapping("/materials/hot")
    public ApiResult<List<Material>> hot(@RequestParam(defaultValue = "5") int n) {
        return ApiResult.ok(materialService.hot(n));
    }

    @GetMapping("/materials/{id}")
    public ApiResult<Material> detail(@PathVariable Long id, HttpServletRequest request) {
        return ApiResult.ok(materialService.detail(id, (User) request.getAttribute("user")));
    }

    @GetMapping("/materials/{id}/download")
    public ApiResult<Map<String, Object>> download(@PathVariable Long id, HttpServletRequest request) {
        requireLogin(request);
        return ApiResult.ok(Map.of("url", materialService.downloadUrl(id)));
    }

    /**
     * 在线预览：服务端把 docx 解析成 HTML 返回，PDF/图片给预签名地址。
     * 不要求登录（跟着详情走可见性规则），也不增加浏览量。
     */
    @GetMapping("/materials/{id}/preview")
    public ApiResult<Map<String, Object>> preview(@PathVariable Long id, HttpServletRequest request) {
        Material m = materialService.requireVisible(id, (User) request.getAttribute("user"));
        return ApiResult.ok(previewService.preview(m));
    }

    /** 我的上传 */
    @GetMapping("/materials/mine")
    public ApiResult<Map<String, Object>> mine(@RequestParam(defaultValue = "1") int page,
                                               @RequestParam(defaultValue = "8") int size,
                                               HttpServletRequest request) {
        User user = requireLogin(request);
        return ApiResult.ok(materialService.page(null, null, user.getId(), null, page, size));
    }

    /** 上传资料（multipart/form-data） */
    @PostMapping("/materials")
    public ApiResult<Material> upload(@RequestParam("file") MultipartFile file,
                                      @RequestParam String title,
                                      @RequestParam(required = false) String description,
                                      @RequestParam(required = false) Long categoryId,
                                      @RequestParam(required = false) String tags,
                                      @RequestParam(required = false) String course,
                                      HttpServletRequest request) {
        User user = requireLogin(request);
        return ApiResult.ok(materialService.upload(file, title, description, categoryId, tags, course, user.getId()));
    }
}
