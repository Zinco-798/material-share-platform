package link;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.OutputType;
import org.openqa.selenium.TakesScreenshot;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

import java.io.File;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 星链 Link · Web 自动化测试（Selenium 4 + JUnit 5）
 *
 * 按软件测试大赛 Web 自动化赛项的口径写：
 *   1. 一个需求一个测试函数，不拆不并；
 *   2. 定位、输入、点击、等待、断言、截图全部写在函数体内，不抽 Page Object；
 *   3. 关键状态一律显式等待（WebDriverWait + ExpectedConditions），不用强制等待；
 *   4. 截图由 takeScreenshot 统一产出，文件名带序号，可核对。
 *
 * 覆盖增删改查：
 *   查 —— 首页统计、关键字检索、文件夹过滤、知识图谱
 *   增 —— 留言板发布
 *   改 —— 留言点赞（点两次复原）
 *   删 —— 管理端下架（软删除），随后上架复原
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
public class StarLinkWebTest {

    private static final String SITE = "https://material-share-mini.app.workbuddy.host";
    private static final String SC = "sharecode=CLPGWIEOQR";
    private static final String DRIVER = "C:/dev/tools/chromedriver-158/chromedriver-win64/chromedriver.exe";
    private static final String CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
    private static final Path SHOTS = Path.of("shots");

    private static final String API = "https://mp-api.app.workbuddy.host/.cloud/database/rest";
    private static final String KEY = "wbpk_DO4euFLjpguX0gcm7e7sku_WsON6cIPzM503q4W0q3JoL05SUuD15l8";

    static {
        System.setProperty("webdriver.chrome.driver", DRIVER);
        try {
            Files.createDirectories(SHOTS);
        } catch (Exception ignored) {
        }
    }

    private WebDriver newDriver() {
        ChromeOptions o = new ChromeOptions();
        o.setBinary(CHROME);
        o.addArguments("--headless=new", "--window-size=1440,940", "--disable-gpu",
                "--no-sandbox", "--lang=zh-CN");
        WebDriver d = new ChromeDriver(o);
        d.manage().timeouts().pageLoadTimeout(Duration.ofSeconds(60));
        return d;
    }

    private WebDriverWait waitOf(WebDriver d) {
        return new WebDriverWait(d, Duration.ofSeconds(30));
    }

    /** 赛项模板里的截图函数：整页截图，按传入名字落盘 */
    private void takeScreenshot(WebDriver driver, String name) {
        try {
            File src = ((TakesScreenshot) driver).getScreenshotAs(OutputType.FILE);
            Files.copy(src.toPath(), SHOTS.resolve(name + ".png"),
                    java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            System.out.println("[截图] " + name + ".png");
        } catch (Exception e) {
            System.out.println("[截图失败] " + name + " : " + e.getMessage());
        }
    }

    /** 先滚到视口中间再点，headless 窗口只有 940 高，列表项常在折叠线以下 */
    private void click(WebDriver d, WebElement el) {
        ((JavascriptExecutor) d).executeScript(
                "arguments[0].scrollIntoView({block:'center', inline:'center'})", el);
        waitOf(d).until(ExpectedConditions.elementToBeClickable(el));
        try {
            el.click();
        } catch (org.openqa.selenium.WebDriverException e) {
            // 页面用的是内层滚动容器，headless 下点不到时退回脚本点击
            ((JavascriptExecutor) d).executeScript("arguments[0].click()", el);
        }
    }

    private void open(WebDriver d, String page) {
        d.get(SITE + "/" + page + "?" + SC);
    }

    /* ======================= 查 ======================= */

    @Test
    @Order(1)
    void homeStatisticsRendered() {
        WebDriver d = newDriver();
        try {
            open(d, "home.html");
            // 统计数字由脚本异步写入，等到不再是占位符 “-”
            WebElement s1 = waitOf(d).until(ExpectedConditions.visibilityOfElementLocated(By.id("s1")));
            waitOf(d).until(dr -> !s1.getText().trim().equals("-") && !s1.getText().trim().isEmpty());
            int total = Integer.parseInt(s1.getText().trim());
            System.out.println("[查] 资料数 = " + total);

            assertTrue(total > 0, "首页资料数应大于 0");
            List<WebElement> cards = d.findElements(By.cssSelector(".doc"));
            assertTrue(cards.size() >= 4, "资料精选至少 4 张，实际 " + cards.size());
            takeScreenshot(d, "01-home");
        } finally {
            d.quit();
        }
    }

    @Test
    @Order(2)
    void searchByKeyword() {
        WebDriver d = newDriver();
        try {
            d.get(SITE + "/filehub.html?" + SC + "&q=" + java.net.URLEncoder.encode("进程",
                    java.nio.charset.StandardCharsets.UTF_8));
            // 列表异步渲染：先等容器里出现结果行
            waitOf(d).until(ExpectedConditions.numberOfElementsToBeMoreThan(By.cssSelector("#list .item"), 0));
            int hits = d.findElements(By.cssSelector("#list .item")).size();
            System.out.println("[查] 搜索「进程」命中 " + hits + " 份");

            assertTrue(hits > 0, "关键词应至少命中 1 份");
            String count = d.findElement(By.cssSelector("#count, .bar")).getText();
            assertTrue(count.length() > 0, "结果条数文案应渲染");
            takeScreenshot(d, "02-search");
        } finally {
            d.quit();
        }
    }

    @Test
    @Order(3)
    void filterByFolder() {
        WebDriver d = newDriver();
        try {
            open(d, "filehub.html");
            waitOf(d).until(ExpectedConditions.numberOfElementsToBeMoreThan(
                    By.cssSelector("#fhTree .frow"), 7));
            int rows = d.findElements(By.cssSelector("#fhTree .frow")).size();
            System.out.println("[查] 文件夹树 " + rows + " 行");
            assertTrue(rows >= 8, "左侧应至少有 8 门课程");

            WebElement os = d.findElement(By.cssSelector("#fhTree .frow[data-c='os']"));
            os.click();
            // 面包屑出现课程名，说明状态已切换
            waitOf(d).until(ExpectedConditions.textToBePresentInElementLocated(
                    By.id("crumb"), "操作系统"));
            waitOf(d).until(ExpectedConditions.numberOfElementsToBeMoreThan(By.cssSelector("#list .item"), 0));

            int filtered = d.findElements(By.cssSelector("#list .item")).size();
            System.out.println("[查] 选中操作系统后 " + filtered + " 份");
            assertTrue(filtered > 0 && filtered < 94, "过滤后条数应少于全部资料");
            takeScreenshot(d, "03-folder");
        } finally {
            d.quit();
        }
    }

    @Test
    @Order(4)
    void openKnowledgeGraph() {
        WebDriver d = newDriver();
        try {
            open(d, "filehub.html");
            WebElement btn = waitOf(d).until(ExpectedConditions.elementToBeClickable(
                    By.cssSelector(".kgbtn")));
            btn.click();
            waitOf(d).until(ExpectedConditions.attributeContains(
                    By.id("kgModal"), "class", "on"));
            // SVG 由脚本现画，等它真的出现
            waitOf(d).until(ExpectedConditions.presenceOfElementLocated(
                    By.cssSelector("#kgCanvas svg")));

            waitOf(d).until(ExpectedConditions.textToBePresentInElementLocated(
                    By.id("kgSub"), "个知识点"));
            String sub = d.findElement(By.id("kgSub")).getText();
            System.out.println("[查] 图谱标题栏 = " + sub);
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("(\\d+)\\s*个知识点").matcher(sub);
            assertTrue(m.find(), "标题栏应写明知识点数量");
            assertTrue(Integer.parseInt(m.group(1)) > 2, "知识点应大于 2 个");
            takeScreenshot(d, "04-graph");
        } finally {
            d.quit();
        }
    }

    /* ======================= 增 ======================= */

    @Test
    @Order(5)
    void publishGuestbookMessage() throws InterruptedException {
        WebDriver d = newDriver();
        try {
            open(d, "guestbook.html");
            waitOf(d).until(ExpectedConditions.presenceOfElementLocated(By.id("gbSend")));
            // 列表是异步拉的，先等历史留言出现再计数，否则 before 会算成 0
            waitOf(d).until(ExpectedConditions.numberOfElementsToBeMoreThan(
                    By.cssSelector(".gb-item"), 0));
            int before = d.findElements(By.cssSelector(".gb-item")).size();
            String stamp = "Selenium留言-" + System.currentTimeMillis();
            System.out.println("[增] 发布前 " + before + " 条，标记 " + stamp);

            WebElement name = d.findElement(By.id("gbName"));
            name.clear();
            name.sendKeys("Selenium");
            d.findElement(By.id("gbText")).sendKeys(stamp);
            click(d, d.findElement(By.id("gbSend")));

            // 列表重排后才算完成
            waitOf(d).until(ExpectedConditions.numberOfElementsToBe(
                    By.cssSelector(".gb-item"), before + 1));
            int after = d.findElements(By.cssSelector(".gb-item")).size();
            System.out.println("[增] 发布后 " + after + " 条");
            assertEquals(before + 1, after, "发布后列表应 +1");

            String top = d.findElements(By.cssSelector(".gb-item")).get(0).getText();
            assertTrue(top.contains(stamp), "新留言应出现在顶部");
            ((JavascriptExecutor) d).executeScript(
                    "var e=document.getElementById('gbList');"
                    + "window.scrollTo({top: e.getBoundingClientRect().top + window.pageYOffset - 112,"
                    + " behavior: 'instant'});");
            Thread.sleep(900); // 页面是平滑滚动，等停稳再截
            takeScreenshot(d, "05-board-add");
        } finally {
            d.quit();
        }
    }

    /* ======================= 改 ======================= */

    @Test
    @Order(6)
    void likeGuestbookMessage() throws InterruptedException {
        WebDriver d = newDriver();
        try {
            open(d, "guestbook.html");
            waitOf(d).until(ExpectedConditions.numberOfElementsToBeMoreThan(
                    By.cssSelector(".gb-item"), 0));
            WebElement first = d.findElements(By.cssSelector(".gb-item")).get(0);
            WebElement like = first.findElement(By.cssSelector(".gb-like"));
            int n0 = Integer.parseInt(like.findElement(By.tagName("span")).getText().trim());
            System.out.println("[改] 点赞前 " + n0);

            click(d, like);
            waitOf(d).until(dr -> Integer.parseInt(
                    dr.findElements(By.cssSelector(".gb-item")).get(0)
                            .findElement(By.cssSelector(".gb-like span")).getText().trim()) == n0 + 1);
            int n1 = Integer.parseInt(d.findElements(By.cssSelector(".gb-item")).get(0)
                    .findElement(By.cssSelector(".gb-like span")).getText().trim());
            System.out.println("[改] 点赞后 " + n1);
            assertEquals(n0 + 1, n1, "点赞数应 +1");
            ((JavascriptExecutor) d).executeScript(
                    "var e=document.getElementById('gbList');"
                    + "window.scrollTo({top: e.getBoundingClientRect().top + window.pageYOffset - 112,"
                    + " behavior: 'instant'});");
            Thread.sleep(900);
            takeScreenshot(d, "06-board-like");

            // 复原，避免污染线上数据
            click(d, d.findElements(By.cssSelector(".gb-item")).get(0)
                    .findElement(By.cssSelector(".gb-like")));
            waitOf(d).until(dr -> Integer.parseInt(
                    dr.findElements(By.cssSelector(".gb-item")).get(0)
                            .findElement(By.cssSelector(".gb-like span")).getText().trim()) == n0);
        } finally {
            d.quit();
        }
    }

    /* ======================= 删（软删除，可复原） ======================= */

    @Test
    @Order(7)
    void adminLoginAndOffline() {
        WebDriver d = newDriver();
        String materialId = null;
        try {
            open(d, "admin.html");
            waitOf(d).until(ExpectedConditions.visibilityOfElementLocated(By.id("u"))).sendKeys("admin");
            d.findElement(By.id("p")).sendKeys("123456");
            d.findElement(By.id("go")).click();

            // 管理端的下架/上架会弹 confirm，自动化里统一视为“确定”
            ((JavascriptExecutor) d).executeScript("window.confirm = function(){ return true; };");

            WebElement nav = waitOf(d).until(ExpectedConditions.elementToBeClickable(
                    By.cssSelector("button[data-v='library']")));
            System.out.println("[删] 管理端登录成功");
            nav.click();
            waitOf(d).until(ExpectedConditions.numberOfElementsToBeMoreThan(
                    By.cssSelector("#libList .row"), 0));

            WebElement row = d.findElements(By.cssSelector("#libList .row")).get(0);
            materialId = row.getAttribute("data-id");
            String title = row.findElement(By.tagName("b")).getText();
            System.out.println("[删] 下架目标 " + materialId + " / " + title);

            click(d, row.findElement(By.cssSelector("[data-off]")));

            // 状态徽标变成“已下架”，同时出现上架按钮
            waitOf(d).until(ExpectedConditions.presenceOfElementLocated(
                    By.cssSelector("#libList .row[data-id='" + materialId + "'] [data-on]")));
            System.out.println("[删] 已下架，数据仍在（软删除）");
            takeScreenshot(d, "07-admin-offline");

            // 复原
            click(d, d.findElement(By.cssSelector(
                    "#libList .row[data-id='" + materialId + "'] [data-on]")));
            waitOf(d).until(ExpectedConditions.presenceOfElementLocated(
                    By.cssSelector("#libList .row[data-id='" + materialId + "'] [data-off]")));
            System.out.println("[删] 已重新上架 " + materialId);
            takeScreenshot(d, "08-admin-restore");
            materialId = null;
        } finally {
            // 万一中途失败，兜底把资料恢复上架
            if (materialId != null) {
                try {
                    setStatus(materialId, "APPROVED");
                    System.out.println("[删] 兜底恢复 " + materialId);
                } catch (Exception e) {
                    System.out.println("[删] 兜底恢复失败：" + e.getMessage());
                }
            }
            d.quit();
        }
    }

    /* ======================= 收尾：把自动化留言归档 ======================= */

    @AfterAll
    static void archiveTestMessages() {
        try {
            HttpClient c = HttpClient.newHttpClient();
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(API + "/share_guestbook?author=eq.Selenium"))
                    .header("x-wb-webapp-access-key", KEY)
                    .header("Content-Type", "application/json")
                    .method("PATCH", HttpRequest.BodyPublishers.ofString(
                            "{\"status\":\"REJECTED\",\"author\":\"Selenium（已归档）\"}"))
                    .build();
            int code = c.send(req, HttpResponse.BodyHandlers.ofString()).statusCode();
            System.out.println("[收尾] 归档自动化留言，HTTP " + code);
        } catch (Exception e) {
            System.out.println("[收尾] 归档失败：" + e.getMessage());
        }
    }

    private static void setStatus(String id, String status) throws Exception {
        HttpClient c = HttpClient.newHttpClient();
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(API + "/share_materials?id=eq." + id))
                .header("x-wb-webapp-access-key", KEY)
                .header("Content-Type", "application/json")
                .method("PATCH", HttpRequest.BodyPublishers.ofString("{\"status\":\"" + status + "\"}"))
                .build();
        c.send(req, HttpResponse.BodyHandlers.ofString());
    }
}
