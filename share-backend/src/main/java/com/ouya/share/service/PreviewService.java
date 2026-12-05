package com.ouya.share.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ouya.share.domain.Material;
import com.ouya.share.storage.ObjectStorage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * 在线预览：把对象存储里的文件就地转成能直接放进页面的形式。
 *
 * <p>docx 本质是个 zip 包，正文在 word/document.xml，用 JDK 自带的 zip + DOM 解析就够了，
 * 既不用引 POI，也不用装 LibreOffice。转换结果按 objectKey 缓存进 Redis，
 * 同一份文件反复预览只解析一次。</p>
 *
 * <p>识别的版式信号有四个：段落样式（Title / Heading N）、加粗、字号（w:sz，单位半磅）、
 * 等宽字体（Consolas 等）。很多文档的标题其实是“加粗的黑体段落”而不是真正的 Heading 样式，
 * 所以字号和加粗这两条不能省。</p>
 */
@Service
public class PreviewService {

    private static final Logger log = LoggerFactory.getLogger(PreviewService.class);

    /** WordprocessingML 命名空间 */
    private static final String W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    /**
     * 预览缓存前缀，key 里带 objectKey，换文件自然失效。
     * 末尾的 v2 是解析器版本：改了转换规则就改这个后缀，旧缓存自然读不到，
     * 不用手工去 Redis 里删 key。
     */
    private static final String CACHE_KEY = "share:preview:v2:";
    private static final Duration CACHE_TTL = Duration.ofMinutes(30);
    /** 超过这个大小的文件不解析，直接提示下载 */
    private static final long MAX_PARSE_BYTES = 15L * 1024 * 1024;
    /** 等宽字体名单，命中就当作代码块 */
    private static final Set<String> MONO_FONTS = Set.of(
            "consolas", "courier new", "courier", "monaco", "menlo",
            "sf mono", "source code pro", "fira code", "monospace");

    private final ObjectStorage storage;
    private final StringRedisTemplate redis;
    private final ObjectMapper json;

    public PreviewService(ObjectStorage storage, StringRedisTemplate redis, ObjectMapper json) {
        this.storage = storage;
        this.redis = redis;
        this.json = json;
    }

    /**
     * 返回结构：
     * <pre>
     * kind = html / pdf / image / none
     * html = 已渲染的正文（kind=html 时）
     * url  = 预签名地址（kind=pdf / image 时）
     * note = 给用户看的补充说明
     * </pre>
     */
    public Map<String, Object> preview(Material m) {
        String ext = ext(m.getFileName());
        boolean parseable = "docx".equals(ext) || "txt".equals(ext) || "csv".equals(ext)
                || "md".equals(ext) || "zip".equals(ext);
        String cacheKey = CACHE_KEY + m.getObjectKey();
        if (parseable) {
            Map<String, Object> cached = readCache(cacheKey);
            if (cached != null) {
                cached.put("cacheHit", true);
                return cached;
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("fileName", m.getFileName());
        out.put("ext", ext);
        out.put("cacheHit", false);

        if (m.getFileSize() != null && m.getFileSize() > MAX_PARSE_BYTES) {
            return unsupported(out, "文件较大（" + m.getSizeText() + "），在线预览只支持 15 MB 以内的文件，请下载后查看。");
        }

        try {
            switch (ext) {
                case "docx" -> {
                    String body = docxToHtml(readAll(m.getObjectKey()));
                    if (body.isBlank()) {
                        return unsupported(out, "文档里没有可显示的正文。");
                    }
                    out.put("kind", "html");
                    out.put("html", body);
                    out.put("note", "内容由服务端从 docx 解析，版式做了统一处理；细节以原文件为准。");
                    writeCache(cacheKey, out);
                }
                case "txt", "csv" -> {
                    String text = new String(readAll(m.getObjectKey()), StandardCharsets.UTF_8);
                    out.put("kind", "html");
                    out.put("html", "<pre class=\"pv-text\">" + esc(text) + "</pre>");
                    out.put("note", "纯文本，按 UTF-8 解码。");
                    writeCache(cacheKey, out);
                }
                case "md" -> {
                    String text = new String(readAll(m.getObjectKey()), StandardCharsets.UTF_8);
                    out.put("kind", "html");
                    out.put("html", mdToHtml(text));
                    out.put("note", "Markdown 按标题、列表、代码块做了轻量渲染。");
                    writeCache(cacheKey, out);
                }
                case "zip" -> {
                    List<Map<String, Object>> entries = zipEntries(readAll(m.getObjectKey()));
                    out.put("kind", "html");
                    out.put("html", zipHtml(entries));
                    out.put("note", "压缩包不能直接展开正文，这里列出包内文件清单，下载后解压查看。");
                    writeCache(cacheKey, out);
                }
                case "pdf" -> {
                    out.put("kind", "pdf");
                    out.put("url", storage.presignedGetUrl(m.getObjectKey(), 30));
                    out.put("note", "PDF 交给浏览器内置阅读器，地址 30 分钟内有效。");
                }
                case "png", "jpg", "jpeg", "gif", "webp", "bmp" -> {
                    out.put("kind", "image");
                    out.put("url", storage.presignedGetUrl(m.getObjectKey(), 30));
                    out.put("note", "原图预览。");
                }
                default -> {
                    return unsupported(out, "该类型暂不支持在线预览，请下载后查看。");
                }
            }
        } catch (Exception e) {
            log.warn("预览解析失败 id={} file={}：{}", m.getId(), m.getFileName(), e.getMessage());
            return unsupported(out, "这份文件解析失败，可能已损坏或格式不受支持，请下载后查看。");
        }
        return out;
    }

    private Map<String, Object> unsupported(Map<String, Object> out, String note) {
        out.put("kind", "none");
        out.put("note", note);
        return out;
    }

    private byte[] readAll(String objectKey) throws Exception {
        try (InputStream in = storage.get(objectKey); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            in.transferTo(out);
            return out.toByteArray();
        }
    }

    // ------------------------- docx -------------------------

    private String docxToHtml(byte[] bytes) throws Exception {
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry e;
            while ((e = zis.getNextEntry()) != null) {
                if ("word/document.xml".equals(e.getName())) {
                    DocumentBuilderFactory f = DocumentBuilderFactory.newInstance();
                    f.setNamespaceAware(true);
                    f.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
                    f.setFeature("http://xml.org/sax/features/external-general-entities", false);
                    Document doc = f.newDocumentBuilder().parse(zis);
                    NodeList bodies = doc.getElementsByTagNameNS(W, "body");
                    if (bodies.getLength() == 0) {
                        return "";
                    }
                    return renderBody((Element) bodies.item(0));
                }
            }
        }
        return "";
    }

    private String renderBody(Element body) {
        StringBuilder sb = new StringBuilder();
        boolean inList = false;
        boolean inCode = false;

        for (Node n = body.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n.getNodeType() != Node.ELEMENT_NODE) {
                continue;
            }
            Element e = (Element) n;
            String name = e.getLocalName();

            if ("p".equals(name)) {
                Para p = parseParagraph(e);
                String text = p.plain.toString();
                if (text.isBlank()) {
                    continue;   // 空段落只是占位，丢掉
                }
                if (p.mono) {
                    if (inList) {
                        sb.append("</ul>");
                        inList = false;
                    }
                    if (!inCode) {
                        sb.append("<pre class=\"pv-code\">");
                        inCode = true;
                    }
                    sb.append(esc(text.stripTrailing())).append('\n');
                    continue;
                }
                if (inCode) {
                    sb.append("</pre>");
                    inCode = false;
                }
                // 手写的项目符号（· / • / -）也算列表
                String marked = null;
                for (String sym : new String[]{"· ", "• ", "- "}) {
                    if (text.startsWith(sym)) {
                        marked = text.substring(sym.length());
                        break;
                    }
                }
                if (p.list || marked != null) {
                    if (!inList) {
                        sb.append("<ul>");
                        inList = true;
                    }
                    sb.append("<li>").append(marked != null ? esc(marked) : p.html).append("</li>");
                    continue;
                }
                if (inList) {
                    sb.append("</ul>");
                    inList = false;
                }
                sb.append(wrapParagraph(p));
            } else if ("tbl".equals(name)) {
                if (inList) {
                    sb.append("</ul>");
                    inList = false;
                }
                if (inCode) {
                    sb.append("</pre>");
                    inCode = false;
                }
                sb.append(renderTable(e));
            }
        }
        if (inList) {
            sb.append("</ul>");
        }
        if (inCode) {
            sb.append("</pre>");
        }
        return sb.toString();
    }

    /** 真 Heading 样式优先；没有样式时用「整段加粗 + 字号」推断标题层级 */
    private String wrapParagraph(Para p) {
        String text = p.plain.toString();
        String s = p.style == null ? "" : p.style.toLowerCase(Locale.ROOT).replace(" ", "");
        if (s.startsWith("title")) {
            return "<h2>" + esc(text) + "</h2>";
        }
        if (s.startsWith("heading")) {
            int level = 2;
            for (int i = s.length() - 1; i >= 0; i--) {
                if (Character.isDigit(s.charAt(i))) {
                    level = Math.min(6, s.charAt(i) - '0' + 1);
                    break;
                }
            }
            return "<h" + level + ">" + esc(text) + "</h" + level + ">";
        }
        boolean shortLine = text.length() <= 40 && text.indexOf('。') < 0;
        if (p.allBold() && shortLine) {
            if (p.size >= 26) {          // 13 磅以上当二级标题
                return "<h2>" + esc(text) + "</h2>";
            }
            if (p.size >= 22) {          // 11 磅加粗当三级标题
                return "<h3>" + esc(text) + "</h3>";
            }
        }
        return "<p>" + p.html + "</p>";
    }

    private String renderTable(Element tbl) {
        StringBuilder sb = new StringBuilder("<table>");
        int rowIndex = 0;
        for (Node n = tbl.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n.getNodeType() != Node.ELEMENT_NODE) {
                continue;
            }
            Element tr = (Element) n;
            if (!"tr".equals(tr.getLocalName())) {
                continue;
            }
            String cellTag = rowIndex == 0 ? "th" : "td";
            sb.append("<tr>");
            for (Node c = tr.getFirstChild(); c != null; c = c.getNextSibling()) {
                if (c.getNodeType() != Node.ELEMENT_NODE) {
                    continue;
                }
                Element tc = (Element) c;
                if (!"tc".equals(tc.getLocalName())) {
                    continue;
                }
                StringBuilder cell = new StringBuilder();
                for (Node p = tc.getFirstChild(); p != null; p = p.getNextSibling()) {
                    if (p.getNodeType() != Node.ELEMENT_NODE) {
                        continue;
                    }
                    Element pe = (Element) p;
                    if (!"p".equals(pe.getLocalName())) {
                        continue;
                    }
                    String t = parseParagraph(pe).plain.toString();
                    if (t.isBlank()) {
                        continue;
                    }
                    if (cell.length() > 0) {
                        cell.append("<br/>");
                    }
                    cell.append(esc(t));
                }
                sb.append('<').append(cellTag).append('>').append(cell)
                        .append("</").append(cellTag).append('>');
            }
            sb.append("</tr>");
            rowIndex++;
        }
        sb.append("</table>");
        return sb.toString();
    }

    /** 一个段落的版式信息与已转义的富文本 */
    private static final class Para {
        final StringBuilder html = new StringBuilder();
        final StringBuilder plain = new StringBuilder();
        final Set<String> fonts = new LinkedHashSet<>();
        String style = "";
        int runs;
        int boldRuns;
        int size;
        boolean list;
        boolean mono;

        boolean allBold() {
            return runs > 0 && boldRuns == runs;
        }
    }

    private Para parseParagraph(Element p) {
        Para info = new Para();
        Element pPr = firstChild(p, "pPr");
        if (pPr != null) {
            Element st = firstChild(pPr, "pStyle");
            if (st != null) {
                info.style = attr(st, "val");
            }
            info.list = firstChild(pPr, "numPr") != null;
        }
        scanRuns(p, info);
        info.mono = !info.fonts.isEmpty() && MONO_FONTS.containsAll(info.fonts);
        return info;
    }

    private void scanRuns(Element parent, Para info) {
        for (Node n = parent.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n.getNodeType() != Node.ELEMENT_NODE) {
                continue;
            }
            Element e = (Element) n;
            String name = e.getLocalName();
            if ("r".equals(name)) {
                handleRun(e, info);
            } else if ("hyperlink".equals(name) || "ins".equals(name) || "smartTag".equals(name)) {
                scanRuns(e, info);
            }
        }
    }

    private void handleRun(Element r, Para info) {
        boolean bold = false;
        int sz = 0;
        String font = null;
        Element rPr = firstChild(r, "rPr");
        if (rPr != null) {
            bold = firstChild(rPr, "b") != null && !"0".equals(attr(firstChild(rPr, "b"), "val"));
            Element szEl = firstChild(rPr, "sz");
            if (szEl != null) {
                sz = parseInt(attr(szEl, "val"));
            }
            Element rf = firstChild(rPr, "rFonts");
            if (rf != null) {
                font = attr(rf, "ascii");
            }
        }
        StringBuilder t = new StringBuilder();
        for (Node n = r.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n.getNodeType() != Node.ELEMENT_NODE) {
                continue;
            }
            Element e = (Element) n;
            switch (e.getLocalName()) {
                case "t" -> t.append(e.getTextContent());
                case "tab" -> t.append("    ");
                case "br" -> t.append('\n');
                default -> {
                }
            }
        }
        String text = t.toString();
        if (text.isEmpty()) {
            return;
        }
        info.plain.append(text);
        String safe = esc(text).replace("\n", "<br/>");
        info.html.append(bold ? "<strong>" + safe + "</strong>" : safe);
        info.runs++;
        if (bold) {
            info.boldRuns++;
        }
        if (sz > info.size) {
            info.size = sz;
        }
        if (font != null && !font.isBlank()) {
            info.fonts.add(font.toLowerCase(Locale.ROOT));
        }
    }

    // ------------------------- 其它类型 -------------------------

    private String mdToHtml(String src) {
        StringBuilder sb = new StringBuilder();
        boolean inList = false;
        boolean inCode = false;
        for (String line : src.split("\n", -1)) {
            String t = line.stripTrailing();
            if (t.startsWith("```")) {
                if (inList) {
                    sb.append("</ul>");
                    inList = false;
                }
                sb.append(inCode ? "</pre>" : "<pre class=\"pv-code\">");
                inCode = !inCode;
                continue;
            }
            if (inCode) {
                sb.append(esc(t)).append('\n');
                continue;
            }
            if (t.isBlank()) {
                if (inList) {
                    sb.append("</ul>");
                    inList = false;
                }
                continue;
            }
            if (t.startsWith("#")) {
                if (inList) {
                    sb.append("</ul>");
                    inList = false;
                }
                int lv = 0;
                while (lv < t.length() && t.charAt(lv) == '#') {
                    lv++;
                }
                int tag = Math.min(6, lv + 1);
                sb.append("<h").append(tag).append('>')
                        .append(inline(t.substring(lv).trim()))
                        .append("</h").append(tag).append('>');
            } else if (t.startsWith("- ") || t.startsWith("* ")) {
                if (!inList) {
                    sb.append("<ul>");
                    inList = true;
                }
                sb.append("<li>").append(inline(t.substring(2))).append("</li>");
            } else {
                if (inList) {
                    sb.append("</ul>");
                    inList = false;
                }
                sb.append("<p>").append(inline(t)).append("</p>");
            }
        }
        if (inList) {
            sb.append("</ul>");
        }
        if (inCode) {
            sb.append("</pre>");
        }
        return sb.toString();
    }

    /** 只处理行内 `code` 和 **粗体**，够用就行 */
    private String inline(String s) {
        String out = esc(s);
        out = out.replaceAll("`([^`]+)`", "<code>$1</code>");
        out = out.replaceAll("\\*\\*([^*]+)\\*\\*", "<strong>$1</strong>");
        return out;
    }

    private List<Map<String, Object>> zipEntries(byte[] bytes) throws Exception {
        List<Map<String, Object>> list = new ArrayList<>();
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry e;
            while ((e = zis.getNextEntry()) != null) {
                if (e.isDirectory()) {
                    continue;
                }
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("name", e.getName());
                item.put("size", e.getSize());
                item.put("sizeText", humanSize(e.getSize()));
                list.add(item);
            }
        }
        list.sort((a, b) -> String.valueOf(a.get("name")).compareTo(String.valueOf(b.get("name"))));
        return list;
    }

    private String zipHtml(List<Map<String, Object>> entries) {
        if (entries.isEmpty()) {
            return "<p>压缩包是空的。</p>";
        }
        StringBuilder sb = new StringBuilder("<p class=\"pv-lead\">包内共 <strong>")
                .append(entries.size())
                .append("</strong> 个文件：</p><ul class=\"pv-files\">");
        for (Map<String, Object> e : entries) {
            sb.append("<li><span class=\"n\">").append(esc(String.valueOf(e.get("name"))))
                    .append("</span><span class=\"s\">").append(esc(String.valueOf(e.get("sizeText"))))
                    .append("</span></li>");
        }
        return sb.append("</ul>").toString();
    }

    private String humanSize(long bytes) {
        if (bytes < 1024) {
            return bytes + " B";
        }
        if (bytes < 1024 * 1024) {
            return String.format(Locale.ROOT, "%.1f KB", bytes / 1024.0);
        }
        return String.format(Locale.ROOT, "%.1f MB", bytes / 1024.0 / 1024.0);
    }

    // ------------------------- 工具 -------------------------

    private static Element firstChild(Element parent, String local) {
        for (Node n = parent.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n.getNodeType() == Node.ELEMENT_NODE && local.equals(((Element) n).getLocalName())) {
                return (Element) n;
            }
        }
        return null;
    }

    private static String attr(Element e, String local) {
        if (e == null) {
            return "";
        }
        if (e.hasAttributeNS(W, local)) {
            return e.getAttributeNS(W, local);
        }
        String prefixed = e.getAttribute("w:" + local);
        return prefixed == null ? "" : prefixed;
    }

    private static int parseInt(String s) {
        try {
            return Integer.parseInt(s.trim());
        } catch (Exception e) {
            return 0;
        }
    }

    private static String ext(String fileName) {
        if (fileName == null) {
            return "";
        }
        int i = fileName.lastIndexOf('.');
        return i < 0 ? "" : fileName.substring(i + 1).toLowerCase(Locale.ROOT);
    }

    private static String esc(String s) {
        if (s == null) {
            return "";
        }
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }

    private Map<String, Object> readCache(String key) {
        try {
            String cached = redis.opsForValue().get(key);
            if (cached == null) {
                return null;
            }
            return json.readValue(cached, new TypeReference<LinkedHashMap<String, Object>>() {
            });
        } catch (Exception e) {
            return null;
        }
    }

    private void writeCache(String key, Map<String, Object> value) {
        try {
            Map<String, Object> copy = new LinkedHashMap<>(value);
            copy.remove("cacheHit");
            redis.opsForValue().set(key, json.writeValueAsString(copy), CACHE_TTL);
        } catch (Exception e) {
            log.debug("写预览缓存失败：{}", e.getMessage());
        }
    }
}
