# VOID Nav 管理扩展

把当前网页一键收进 [VOID 导航页](https://github.com/AwKings/halo-theme-void/tree/void_nav) 的浏览器扩展，移植自 [Mereithhh/van-nav-extension](https://github.com/Mereithhh/van-nav-extension)，数据层从 van-nav 的后端接口改为 **Halo 主题设置（ConfigMap）**。

支持 **Chrome** 与 **Edge**（均为 Chromium 内核，Manifest V3）。

## 功能

- **添加到导航**：读取当前标签页的标题、网址、favicon，填好名称/描述后写入导航页的某个分组
- **内网 / 外网双地址**：可以只填外网地址，也可以额外填一个内网地址；导航页设置面板里切换「内网 / 外网」后按模式跳转
- **新建分组**：添加时直接填一个新分组名，自动创建
- **重复检测**：同一分组里已存在相同网址时不会重复写入
- **打开导航页 / 打开后台**：已有该站点标签页时直接切换过去，不重复开
- **右键菜单**：在任意页面右键 → 「添加到 VOID 导航」，自动带入当前页信息
- **设置**：站点地址、个人令牌（PAT）、ConfigMap 名、主题名，可一键「测试连接」

## 安装

### Chrome

1. 下载本仓库，或用 `python3 build.py` 打包出 `void-nav-extension.zip` 并解压
2. 打开 `chrome://extensions/`
3. 右上角打开「开发者模式」
4. 点「加载已解压的扩展程序」，选择解压出来的目录（含 `manifest.json` 的那一层）

### Edge

1. 打开 `edge://extensions/`
2. 左下角打开「开发人员模式」
3. 点「加载解压缩的扩展」，选择同一目录

> Edge 与 Chrome 用的是同一套 `chrome.*` 扩展 API，本扩展未使用任何浏览器私有接口，两边行为一致。`action.openPopup()`（右键菜单后自动弹窗）需要 Chrome 127+ / Edge 127+，低版本会自动退化为打开一个小窗口，功能不受影响。

## 配置

首次使用点「设置」，填三项：

| 项 | 说明 | 示例 |
| --- | --- | --- |
| 站点地址 | Halo 站点根地址，不要带 `/` 结尾 | `https://nav.example.com` |
| 个人令牌 | Halo 后台「个人中心 → 个人令牌」创建，角色选超级管理员 | `pat_eyJraWQ...` |
| ConfigMap | 主题设置所在的 ConfigMap 名 | `theme-void-nav-configmap` |
| 主题名 | 导航页主题名 | `theme-void-nav` |

填完点「测试连接」，能读出分组数量就说明通了。

### 令牌怎么来

Halo 后台 → 右上角头像 → 个人中心 → 左侧「个人令牌」→ 新建：

- 名称随意，例如 `browser-extension`
- 过期时间按需（不填为永久）
- 角色/权限选 **超级管理员**（要写主题设置，必须有管理权限）

创建后令牌只显示一次，复制保存。扩展只需要它的读+写主题设置权限。

## 数据写到哪里

导航页的站点数据存在 Halo 的 ConfigMap `theme-void-nav-configmap` 的 `nav` 字段里（JSON）：

```json
{
  "groups": [
    {
      "name": "我的站点",
      "desc": "",
      "sites": [
        { "name": "三水小站", "url": "https://blog.sanmizu.com", "url_lan": "http://192.168.1.10:8080", "desc": "记录技术与生活", "logo": "", "badge": "" }
      ]
    }
  ]
}
```

扩展的流程是：`GET ConfigMap` → 在目标分组追加站点 → `PUT ConfigMap`（带 `metadata.version` 做乐观锁，冲突时自动重读重试一次）。写入后导航页立刻生效，不需要重载主题。

## 与原版 van-nav-extension 的差异

| 项 | 原版 | 本扩展 |
| --- | --- | --- |
| 数据后端 | van-nav `/api/admin/tool` + token | Halo ConfigMap（主题设置） |
| 样式 | 远程引入 `unpkg` 的 pico.css | 全部本地，VOID 直角/2px 黑边风格 |
| 浏览器 | Chrome | Chrome + Edge |
| 入口 | 仅弹窗 | 弹窗 + 右键菜单 |
| 字段 | 含 `hide` | 去掉 `hide`（导航页数据模型无此字段），保留 `badge` |
| 分组 | 从后端拉分类 | 从 ConfigMap 读 `groups[].name`，支持新建 |

## 权限说明

| 权限 | 用途 |
| --- | --- |
| `storage` | 保存站点地址与令牌（`chrome.storage.sync`） |
| `tabs` / `activeTab` | 读取当前标签页标题、网址、图标 |
| `contextMenus` | 右键菜单入口 |
| `host_permissions: http/https` | 访问你填写的 Halo 站点 API |

扩展不收集任何数据，不向第三方发请求，令牌只存在浏览器本地。

## 目录结构

```
manifest.json      MV3 清单
popup.html/css/js  弹窗界面与逻辑
background.js      service worker（右键菜单）
icons/             16/32/48/128 图标
build.py           打包脚本
```

## 署名

- 原始扩展：[Mereithhh/van-nav-extension](https://github.com/Mereithhh/van-nav-extension)（作者 Mereith）
- Halo 移植：[AwKings](https://github.com/AwKings)

MIT License
