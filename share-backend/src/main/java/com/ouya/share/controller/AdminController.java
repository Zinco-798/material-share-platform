package com.ouya.share.controller;

import com.ouya.share.common.ApiResult;
import com.ouya.share.common.BizException;
import com.ouya.share.domain.Material;
import com.ouya.share.domain.User;
import com.ouya.share.service.MaterialService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** 审核相关：只有教师和管理员能看 */
@RestController
@RequestMapping("/api/admin")
public class AdminController {

    private final MaterialService materialService;

    public AdminController(MaterialService materialService) {
        this.materialService = materialService;
    }

    private void requireTeacher(HttpServletRequest request) {
        User user = (User) request.getAttribute("user");
        if (user == null) {
            throw BizException.unauthorized("请先登录");
        }
        if (!"TEACHER".equals(user.getRole()) && !"ADMIN".equals(user.getRole())) {
            throw BizException.forbidden("只有教师可以审核资料");
        }
    }

    @GetMapping("/pending")
    public ApiResult<List<Material>> pending(HttpServletRequest request) {
        requireTeacher(request);
        return ApiResult.ok(materialService.pending());
    }

    @PostMapping("/materials/{id}/audit")
    public ApiResult<Material> audit(@PathVariable Long id,
                                     @RequestBody Map<String, Object> body,
                                     HttpServletRequest request) {
        requireTeacher(request);
        boolean pass = Boolean.TRUE.equals(body.get("pass"))
                || "true".equals(String.valueOf(body.get("pass")));
        String remark = body.get("remark") == null ? null : String.valueOf(body.get("remark"));
        return ApiResult.ok(materialService.audit(id, pass, remark));
    }
}
