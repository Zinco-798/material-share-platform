# 星链 · 小程序 UI 设计系统 v2

日期：2026-11-27　｜　范围：小程序端 7 个页面（网页端未改动）

## 一、这次解决了什么

之前反复觉得"发暗、粗糙、看不清"，根因有四个，这次逐个修掉：

| 问题 | 根因 | 修复 |
|---|---|---|
| 导航栏暗 | app.json 导航栏 / tabBar 都是深蓝 `#1e5aa8` | 导航栏改明亮天蓝 `#3B82F6`，tabBar 改白底 + 主蓝选中 |
| 白底文字看不清 | 亮青 `#67e8f9` 直接当正文/按钮色，白底对比度不足 2:1 | 白底一律换深青 `#0E7490`（对比度 4.5:1+，达 WCAG AA） |
| 图标廉价、机型不一致 | 放大镜/上传箭头/列表/微信图标全是 CSS 三角形+伪元素+渐变块硬画 | 全部换成统一线性 PNG 图标资产（14 个，4x 超采样抗锯齿） |
| 页面发黄发旧 | 底色米黄 `#FCFCF8`、边框黄灰 `#ecece3` | 统一冷白蓝 `#F4F8FD` / 边框 `#E2EAF5` |

## 二、设计 Token（设计变量）

```
主蓝 Primary    #2563EB   深天蓝 #1D4ED8   亮蓝 #60A5FA
青 Accent       #06B6D4   亮青 #22D3EE     淡青 #A5F3FC / #ECFEFF
背景 Background #F4F8FD   卡片 #FFFFFF
文字 Ink        #0F1E38   次 #475569       弱 #94A3B8
边框 Line       #E2EAF5
语义色         成功 #059669  警示 #D97706  危险 #DC2626
圆角            sm 14rpx  md 20rpx  lg 28rpx  xl 36rpx
阴影            卡片 0 6rpx 22rpx rgba(37,99,235,.06)
                头部 0 18rpx 44rpx rgba(37,99,235,.22)
```

Token 定义在 `app.wxss` 的 `page{}` 上（CSS 变量），各页面统一引用。

## 三、图标资产（`images/icons/`）

search / search-white / upload / upload-white / list / list-white / sync /
camera / image / plus / plus-white / check / wechat / doc-white

全部为透明底 PNG，4x 超采样后缩小，线条圆润统一。**深色 hero 上用 white 版，白底上用主色版。**

tabBar 图标（`images/tabbar/`）重新生成：未选中灰蓝 `#94A3B8`，选中主蓝 `#2563EB`，白底清晰。

## 四、可访问性（WCAG AA）

- 正文对比度 ≥ 4.5:1（深青/深蓝文字配白底）
- 大标题 ≥ 3:1（白字配天蓝渐变）
- 触摸目标：主按钮 88–96rpx，tabBar 图标 24px + 文字
- 所有动效为淡入上移，不闪烁、不遮挡内容、最终一定可见

## 五、品牌头像（logo）

`images/logo.png` 沿用**原来的深蓝+蓝紫轨道图标**（用户决定不换新 logo），512×512。
- 曾经试做过天蓝青色新版，用户改回旧版，新版的生成脚本保留在 `_tools/gen_logo.py`
- 微信「关于」页显示的头像/名字是**账号信息**，不由代码里的 logo 决定：
  - 试用小程序昵称强制带「的试用小程序」后缀，试用阶段改名需转正
  - 微信头像需在微信服务号「创建试用小程序」流程或微信公众平台账号设置里上传
  - 已导出 `小程序头像-上传用.png/.jpg`（512×512 不透明，旧版 logo），供上传用

## 六、改动文件清单

```
app.wxss                       设计 token + 共享组件
app.json                       导航栏 / tabBar 明亮配色
pages/*/*.wxss  (7 个)         颜色迁移到 token、图标样式
pages/index/index.wxml         搜索 + 快捷入口图标
pages/login/login.wxml         微信登录图标
pages/mine/mine.wxml           权益列表图标
pages/upload/upload.wxml       未登录上传箭头
pages/settings/settings.json   去掉深蓝导航栏覆盖
images/icons/*.png (14 个)     新增图标资产
images/tabbar/*.png (6 个)     重做 tabBar 图标
images/logo.png                品牌头像（沿用旧版轨道图标）
images/logo-v1-dark-backup.png 旧版头像备份
```

原始版本已备份在 `_preview/uidesign-backup-1127/`。

## 七、如何看到新版

小程序代码改完后，需要在微信开发者工具里"编译/上传"或在 WorkBuddy 应用卡点"更新"，
再重新扫码打开体验版才能看到。仅修改磁盘文件不会自动刷新已发布的体验版。
网页端（home/admin/auth）本次完全未改动。
