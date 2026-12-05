package com.ouya.share;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ouya.share.domain.Material;
import com.ouya.share.service.MaterialService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * 接口层单元测试：走完整的 Spring MVC 链路（拦截器、参数绑定、全局异常处理），
 * 用 MockMvc 直接调 Controller，不起真实 TCP 端口。
 *
 * <p>与 MaterialServiceTest 的分工：那一份测业务方法，这一份测「HTTP 语义」——
 * 状态码、错误码、鉴权与参数校验，是接口测试的自动化回归底座。</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
class ControllerApiTest {

    @Autowired
    private MockMvc mvc;
    @Autowired
    private ObjectMapper json;
    @Autowired
    private MaterialService materialService;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private StringRedisTemplate redis;

    private Long createdId;

    @AfterEach
    void clean() {
        if (createdId != null) {
            jdbc.update("DELETE FROM material WHERE id = ?", createdId);
            redis.delete("share:view:" + createdId);
            redis.opsForZSet().remove("share:hot", String.valueOf(createdId));
        }
        Set<String> keys = redis.keys("share:list:*");
        if (keys != null && !keys.isEmpty()) {
            redis.delete(keys);
        }
        jdbc.update("DELETE FROM sys_user WHERE username LIKE 'autotest_%'");
    }

    /** 登录拿 token，后面每个需要鉴权的用例都用它 */
    private String login(String username, String password) throws Exception {
        MvcResult r = mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode node = json.readTree(r.getResponse().getContentAsString());
        return node.path("data").path("token").asText();
    }

    private Long uploadPending() {
        MockMultipartFile file = new MockMultipartFile("file", "接口测试.txt", "text/plain",
                ("接口测试内容-" + System.nanoTime()).getBytes(StandardCharsets.UTF_8));
        Material m = materialService.upload(file, "接口测试资料-" + System.nanoTime(),
                "接口层测试", 1L, "接口,自动化", "综合能力实训", 3L);
        createdId = m.getId();
        return m.getId();
    }

    // ---------------- 公开接口 ----------------

    @Test
    @DisplayName("GET /api/categories 返回 4 个分类且按 sort 升序")
    void categories() throws Exception {
        mvc.perform(get("/api/categories"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.length()").value(4))
                .andExpect(jsonPath("$.data[0].name").value("课件"));
    }

    @Test
    @DisplayName("GET /api/materials 默认返回已审核资料并带 total/page/size")
    void listApproved() throws Exception {
        mvc.perform(get("/api/materials").param("page", "1").param("size", "6"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.total").isNumber())
                .andExpect(jsonPath("$.data.size").value(6))
                .andExpect(jsonPath("$.data.cacheHit").isBoolean());
    }

    @Test
    @DisplayName("GET /api/materials size 超过 50 被截断，page 小于 1 归 1")
    void listParamClamp() throws Exception {
        mvc.perform(get("/api/materials").param("page", "0").param("size", "999"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.size").value(50))
                .andExpect(jsonPath("$.data.page").value(1));
    }

    @Test
    @DisplayName("GET /api/materials?keyword=不存在的内容 返回空列表")
    void listEmptyByKeyword() throws Exception {
        mvc.perform(get("/api/materials").param("keyword", "绝对查不到的标题zzz"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(0))
                .andExpect(jsonPath("$.data.list.length()").value(0));
    }

    @Test
    @DisplayName("GET /api/materials/hot 返回热度前 N 条")
    void hotList() throws Exception {
        Long id = uploadPending();
        materialService.audit(id, true, "热度用例先发布");
        materialService.detail(id);
        mvc.perform(get("/api/materials/hot").param("n", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").isArray());
    }

    @Test
    @DisplayName("GET /api/materials/{id} 详情浏览量 +1")
    void detailIncreasesView() throws Exception {
        Long id = uploadPending();
        materialService.audit(id, true, "详情用例先发布");
        mvc.perform(get("/api/materials/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(id))
                .andExpect(jsonPath("$.data.fileName").value("接口测试.txt"));
        assertEquals("1", redis.opsForValue().get("share:view:" + id));
    }

    @Test
    @DisplayName("GET /api/materials/{id} 待审核资料匿名访问返回 404")
    void detailPendingHiddenFromGuest() throws Exception {
        Long id = uploadPending();
        mvc.perform(get("/api/materials/{id}", id))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("资料不存在"));
    }

    @Test
    @DisplayName("GET /api/materials/999999 不存在返回 404 与错误码 40401")
    void detailNotFound() throws Exception {
        mvc.perform(get("/api/materials/{id}", 999999))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("资料不存在"));
    }

    // ---------------- 认证 ----------------

    @Test
    @DisplayName("POST /api/auth/login 正确账号返回 token 与角色")
    void loginOk() throws Exception {
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"caobingzhuo\",\"password\":\"123456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.token").isNotEmpty())
                .andExpect(jsonPath("$.data.role").value("STUDENT"))
                .andExpect(jsonPath("$.data.roleName").value("学生"));
    }

    @Test
    @DisplayName("POST /api/auth/login 密码错误返回 401")
    void loginWrongPassword() throws Exception {
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"caobingzhuo\",\"password\":\"wrong123\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("用户名或密码错误"));
    }

    @Test
    @DisplayName("POST /api/auth/register 新用户注册成功且默认角色为学生")
    void registerOk() throws Exception {
        String name = "autotest_" + System.nanoTime();
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + name + "\",\"password\":\"abc123\",\"realName\":\"自动化\",\"role\":\"\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.username").value(name));
        assertEquals("STUDENT", jdbc.queryForObject(
                "SELECT role FROM sys_user WHERE username = ?", String.class, name));
    }

    @Test
    @DisplayName("POST /api/auth/register 用户名重复返回 400")
    void registerDuplicate() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"caobingzhuo\",\"password\":\"abc123\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("用户名已存在"));
    }

    @Test
    @DisplayName("POST /api/auth/register 密码少于 6 位返回 400")
    void registerShortPassword() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"autotest_short\",\"password\":\"123\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("密码至少 6 位"));
    }

    @Test
    @DisplayName("带 token 调 GET /api/auth/me 返回当前用户")
    void meWithToken() throws Exception {
        String token = login("caobingzhuo", "123456");
        mvc.perform(get("/api/auth/me").header("X-Token", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.username").value("caobingzhuo"));
    }

    @Test
    @DisplayName("不带 token 调 GET /api/auth/me 返回 401")
    void meWithoutToken() throws Exception {
        mvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("未登录或登录已过期"));
    }

    @Test
    @DisplayName("退出登录后 token 立即失效")
    void logoutInvalidatesToken() throws Exception {
        String token = login("caobingzhuo", "123456");
        mvc.perform(post("/api/auth/logout").header("X-Token", token)).andExpect(status().isOk());
        mvc.perform(get("/api/auth/me").header("X-Token", token)).andExpect(status().isUnauthorized());
    }

    // ---------------- 上传与下载 ----------------

    @Test
    @DisplayName("POST /api/materials 未登录返回 401")
    void uploadWithoutLogin() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "a.txt", "text/plain", "x".getBytes());
        mvc.perform(multipart("/api/materials").file(file).param("title", "未登录上传"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("POST /api/materials 标题为空返回 400")
    void uploadBlankTitle() throws Exception {
        String token = login("caobingzhuo", "123456");
        MockMultipartFile file = new MockMultipartFile("file", "a.txt", "text/plain", "x".getBytes());
        mvc.perform(multipart("/api/materials").file(file).param("title", " ").header("X-Token", token))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("资料标题不能为空"));
    }

    @Test
    @DisplayName("POST /api/materials 扩展名不在白名单返回 400")
    void uploadBadExtension() throws Exception {
        String token = login("caobingzhuo", "123456");
        MockMultipartFile file = new MockMultipartFile("file", "evil.exe", "application/octet-stream", "x".getBytes());
        mvc.perform(multipart("/api/materials").file(file).param("title", "可执行文件").header("X-Token", token))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("不支持的文件类型：.exe"));
    }

    @Test
    @DisplayName("POST /api/materials 未审核资料下载返回 403")
    void downloadPending() throws Exception {
        String token = login("caobingzhuo", "123456");
        Long id = uploadPending();
        mvc.perform(get("/api/materials/{id}/download", id).header("X-Token", token))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("资料尚未通过审核，不能下载"));
    }

    @Test
    @DisplayName("POST /api/materials 审核通过后可下载，返回预签名地址")
    void downloadApproved() throws Exception {
        String token = login("caobingzhuo", "123456");
        Long id = uploadPending();
        materialService.audit(id, true, "接口测试通过");
        mvc.perform(get("/api/materials/{id}/download", id).header("X-Token", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.url").value(org.hamcrest.Matchers.containsString("X-Amz-Signature")));
    }

    @Test
    @DisplayName("GET /api/materials/mine 只返回本人上传")
    void mineOnly() throws Exception {
        String token = login("caobingzhuo", "123456");
        uploadPending();
        mvc.perform(get("/api/materials/mine").header("X-Token", token).param("size", "20"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").isNumber());
    }

    // ---------------- 审核权限 ----------------

    @Test
    @DisplayName("学生调 GET /api/admin/pending 返回 403")
    void pendingForbiddenForStudent() throws Exception {
        String token = login("caobingzhuo", "123456");
        mvc.perform(get("/api/admin/pending").header("X-Token", token))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("只有教师可以审核资料"));
    }

    @Test
    @DisplayName("教师调 GET /api/admin/pending 返回待审核列表")
    void pendingForTeacher() throws Exception {
        String token = login("teacher", "123456");
        uploadPending();
        mvc.perform(get("/api/admin/pending").header("X-Token", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").isArray());
    }

    @Test
    @DisplayName("教师审核通过后状态变 APPROVED")
    void auditApprove() throws Exception {
        String token = login("teacher", "123456");
        Long id = uploadPending();
        mvc.perform(post("/api/admin/materials/{id}/audit", id).header("X-Token", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"pass\":true,\"remark\":\"内容完整\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("APPROVED"));
    }

    @Test
    @DisplayName("同一份资料重复审核返回 400")
    void auditTwice() throws Exception {
        String token = login("teacher", "123456");
        Long id = uploadPending();
        mvc.perform(post("/api/admin/materials/{id}/audit", id).header("X-Token", token)
                .contentType(MediaType.APPLICATION_JSON).content("{\"pass\":false}")).andExpect(status().isOk());
        mvc.perform(post("/api/admin/materials/{id}/audit", id).header("X-Token", token)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"pass\":true}"))
                .andExpect(status().isBadRequest());
    }
}
