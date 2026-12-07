# 星链 Link（综合能力实训 · 多端资料共享平台）

面向高校课程资料的共享与治理：学生上传、教师审核、按课程/专题/知识点组合检索、热度排行、留言板、知识图谱；除网页端与管理端外，另有原生微信小程序。
线上版本是「静态前端 + 云端 BaaS」，没有自建后端；文件以 Base64 存入文件表，不依赖对象存储。

- 学号 / 姓名：**24130427100454 / 曹秉卓**
- 仓库（作业提交）：https://gitee.com/jiu-miovo/material-share-platform
- 仓库（GitHub 展示同步）：https://github.com/Zinco-798/material-share-platform
- 本人负责模块：**资料上传与下载**（作业二阶段：对象存储 + 内容指纹秒传 + 列表缓存 + 浏览/下载计数）

## 系统说明文档

- [星链 Link 系统分析与设计说明（PDF，42 页）](docs/星链Link-系统分析与设计说明.pdf)
  —— 需求分析、总体架构、数据库与接口设计、关键实现、测试与部署全流程；
  按《西安欧亚学院本科毕业论文（设计）撰写规范》排版（页边距 2.5cm+装订线 0.5cm、页眉 1.5cm、封面不编码、摘要罗马数字、正文阿拉伯数字、图题表题 5 号、三线表、参考文献 15 条含正文上标）。


## 一、技术栈（线上版本 · 当前部署形态）

| 层次 | 选型 |
|---|---|
| 网页端 | 原生 HTML + CSS + JavaScript，无构建步骤；11 套主题靠 CSS 变量切换 |
| 管理端 | 独立页面 `admin.html`，与普通用户端分入口，单独会话 |
| 小程序 | 原生微信小程序，8 个页面：资料广场、资料详情、上传、申请分类、我的、留言板、设置、登录 |
| 接口层 | 云端 BaaS 提供的 REST 接口，按资源组织路径，支持字段选择、过滤、排序与分页 |
| 数据层 | 云端 PostgreSQL，5 张表：资料、分类、文件、用户档案、留言 |
| 文件通道 | Base64 写入文件表（单文件 ≤10MB，写入前算指纹去重）；PDF 与图片浏览器直开，Office 提示下载 |
| 认证 | 邮箱验证码 + 微信授权；管理端独立会话，读接口对访客开放且只返回 APPROVED |
| 部署 | 静态托管 + 小程序体验版，三端共用同一个 sharecode，直链不带该参数返回 403 |
| 建模 | PlantUML（用例图、流程图、框架图、E-R 图） |
| 测试 | Selenium 4.27 + JUnit 5、Jest、JMeter 5.6.3、接口脚本 + Postman |

> 线上地址：网页端 `material-share-mini.app.workbuddy.host/home.html`，管理端 `/admin.html`，小程序为体验版二维码。本机无服务器需要维护。

## 二、本地实现（作业二 · Spring Boot 版）

仓库同时保留作业二阶段的本地单体实现，用于课程交付与对照；线上版本不使用它：

| 层次 | 选型 |
|---|---|
| 后端 | Spring Boot 3.3.5 / Java 21 / Spring MVC / MyBatis |
| 数据库 | MySQL 8.0（InnoDB / utf8mb4） |
| 缓存与计数 | Redis 7（本地 5.0.14，Lettuce 客户端） |
| 对象存储 | MinIO（Java SDK 8.5，S3 协议） |
| 测试 | JUnit 5 + Mockito + MockMvc |

## 三、目录结构（本地作业二版）

```
material-share-platform/
├── share-backend/
│   ├── db/schema.sql                       建库建表脚本（只建不删）
│   ├── pom.xml
│   └── src/
│       ├── main/java/com/ouya/share/
│       │   ├── controller/                 认证、资料、审核三组接口
│       │   ├── service/                    AuthService、MaterialService、ViewCountFlusher
│       │   ├── mapper/                     MyBatis 注解式 SQL
│       │   ├── storage/                    ObjectStorage 接口 + MinioObjectStorage 实现
│       │   ├── config/                     X-Token 拦截器、Web 配置
│       │   └── bootstrap/                  首次启动灌演示数据
│       ├── main/resources/application.yaml  端口、数据源、Redis、MinIO、上传限制
│       └── test/java/com/ouya/share/
│           ├── MaterialServiceUnitTest.java 15 个纯单元测试（Mockito，不连中间件）
│           ├── MaterialServiceTest.java     4 个集成测试（连真实 MySQL/Redis/MinIO）
│           └── AuthServiceTest.java         3 个集成测试
└── share-frontend/index.html                单页前端（资料库/上传/我的上传/审核）
```

## 四、启动步骤（本地作业二版）

### 1. 准备三个服务

```bash
# MySQL：建库建表（只建不删，重复执行安全）
mysql -h127.0.0.1 -P3306 -uroot -p < share-backend/db/schema.sql

# Redis（默认 6379）
redis-server

# MinIO（对象存储 9000，控制台 9001；数据目录自定）
minio server C:/dev/minio-data --address ":9000" --console-address ":9001"
```

### 2. 改配置（如有不同）

`share-backend/src/main/resources/application.yaml` 全部支持环境变量覆盖：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `SHARE_DB_URL` | `jdbc:mysql://127.0.0.1:3307/share?...` | 数据库地址，端口按本机实际改 |
| `SHARE_DB_USER` / `SHARE_DB_PASSWORD` | `root` / 空 | 数据库账号 |
| `SHARE_REDIS_HOST` / `SHARE_REDIS_PORT` | `127.0.0.1` / `6379` | Redis |
| `MINIO_ENDPOINT` | `http://127.0.0.1:9000` | MinIO 地址 |
| `MINIO_AK` / `MINIO_SK` | `minioadmin` / `minioadmin` | MinIO 账号（桶 `share-files` 首次启动自动创建） |

### 3. 启动

```bash
cd share-backend
mvn -DskipTests package
java -jar target/share-backend-1.0.0.jar
```

浏览器打开 **http://localhost:8080** —— 前后端同源，后端直接把 `share-frontend` 作为静态目录托管。

首次启动会自动建桶 `share-files`、灌 3 个账号、4 个分类、7 条资料（其中 2 条待审核）。

### 4. 演示账号

| 账号 | 密码 | 角色 |
|---|---|---|
| `caobingzhuo` | `123456` | 学生（上传、下载、我的上传） |
| `teacher` | `123456` | 教师（审核） |
| `admin` | `123456` | 管理员 |

## 五、本人负责模块的设计（作业二 · MinIO + Redis）

### 4.1 文件进对象存储，数据库只存 key

上传时按 `materials/年/月/uuid.ext` 生成对象键，文件写进 MinIO 桶 `share-files`，`material` 表只记 `object_key`。
下载时后端用 SDK 生成 **预签名 URL（30 分钟有效）**，浏览器直接从 MinIO 取文件，流量不经过应用服务器，也不暴露 MinIO 账号。

### 4.2 内容指纹秒传（Redis + MinIO 配合）

1. 上传前算文件内容的 **SHA-256**（与文件名无关）；
2. 用 `share:hash:<sha256>` 去 Redis 查，命中说明同一份内容已经传过；
3. 命中则**不再写对象存储**，直接复用已有的 `object_key`，只新增一条资料记录，接口返回 `instant: true`，页面提示「秒传成功」；
4. 未命中则正常上传，并把 `hash → objectKey` 写进 Redis（TTL 7 天）。

同一份 5 MB 课件传第二次，MinIO 里不会多出一个对象，网络与存储都省一次。

### 4.3 列表缓存（Cache-Aside）

- 键：`share:list:<状态>:<分类>:<上传人>:<关键词>:<页码>:<每页数>`，TTL 60 秒；
- 命中直接返回，响应体带 `cacheHit: true`（页面右上角可见），不查库；
- 上传、审核等写操作后按前缀清掉列表缓存，避免读到旧数据。

### 4.4 浏览量与下载量计数

- 打开详情：`INCR share:view:<id>`、`ZINCRBY share:hot 1 <id>`，定时任务（`ViewCountFlusher`）批量落库，避免每次浏览都写一次数据库；
- 下载：数据库 `download_count + 1`，同时给热度分 `+3`；
- 热门排行直接读 ZSet 前 N 名，不靠 `ORDER BY` 扫表。

## 六、接口清单（本地作业二版）

| 方法 | 路径 | 说明 | 需要登录 |
|---|---|---|---|
| POST | `/api/auth/login` | 登录，返回 token | 否 |
| POST | `/api/auth/logout` | 退出 | 是 |
| GET | `/api/categories` | 分类列表 | 否 |
| GET | `/api/materials` | 资料分页（状态/分类/关键词） | 否 |
| GET | `/api/materials/hot` | 热门排行（Redis ZSet） | 否 |
| GET | `/api/materials/{id}` | 详情（浏览计数） | 否 |
| GET | `/api/materials/{id}/download` | 取预签名下载地址 | 是 |
| GET | `/api/materials/mine` | 我的上传 | 是 |
| POST | `/api/materials` | 上传资料（multipart，10 个字段） | 是 |
| GET | `/api/admin/pending` | 待审核列表 | 教师 |
| POST | `/api/admin/materials/{id}/audit` | 审核通过/驳回 | 教师 |

## 七、单元测试（本地作业二版）

```bash
cd share-backend
mvn test
```

| 测试类 | 用例数 | 类型 | 依赖 |
|---|---|---|---|
| `MaterialServiceUnitTest` | 15 | 纯单元（Mockito） | 无，2 秒内跑完 |
| `MaterialServiceTest` | 4 | 集成 | MySQL + Redis + MinIO |
| `AuthServiceTest` | 3 | 集成 | MySQL + Redis |

纯单元测试覆盖：空文件、空标题、超过 20MB、扩展名不在白名单、首次上传、秒传命中、不同内容不误判、
列表缓存命中/未命中、上传清缓存、审核通过/重复审核、未审核不能下载、下载计数与热度分、详情浏览量叠加。

## 八、验收步骤（老师用）

1. 打开 http://localhost:8080 ，用 `caobingzhuo / 123456` 登录；
2. 「资料库」看到 5 条已审核资料，点任一资料进入详情，浏览量 +1（Redis 计数）；
3. 「上传资料」选一个 `.txt`/`.pdf`，填标题提交 → 提示「上传成功」；
4. **再上传同一个文件**（内容相同、文件名可不同）→ 提示「秒传成功」，且 MinIO 控制台（http://localhost:9001）里对象数量不变；
5. 用 `teacher / 123456` 登录 → 「待审核」→ 通过刚才的资料 → 回到资料库可见、可下载；
6. 下载按钮返回预签名地址，能直接打开文件；
7. `redis-cli keys 'share:*'` 能看到列表缓存、浏览计数、热度榜、秒传指纹四类键；
8. `mvn test` 22 个用例全部通过。

## 九、已知取舍

- 列表缓存的清除用 `KEYS share:list:*` 扫描，数据量上来后会阻塞 Redis，生产应改成维护版本号或用 `SCAN`；
- 秒传指纹只保留 7 天，过期后再传同一文件会重新上传一次（换来的是键空间不会无限增长）；
- 秒传只校验内容、不校验权限：不同用户上传同样内容会共用同一个对象（课程资料场景可接受，删除资料时需注意引用计数）。
