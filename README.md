<div align="center">

<h1>PicBed Switcher Desktop</h1>

<p><b>图床转站助手 桌面版</b> — GitHub · Gitee · 腾讯云 COS · 阿里云 OSS · 七牛云 · 百度云 BOS · 华为云 OBS · 又拍云 · MinIO · EasyImage</p>

<p><b>简体中文</b> · <a href="README.en.md">English</a></p>

Markdown 文档里的图床地址，换图床、换仓库、换域名时要逐篇逐链接手改。  
PicBed Switcher Desktop 把这套批量转换能力装进桌面应用：Rust + Tauri 2 内核 + Vue 3 工作区 + SQLite。  
下载一个安装包就能用，不登录、不部署、不占端口，离线可用。  
文档、转换历史与图床密钥都落在你自己的磁盘上；密钥以 AES-256-GCM 加密存储。

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?labelColor=1f2937" alt="MIT License"></a>
  <a href="https://tauri.app/"><img src="https://img.shields.io/badge/Tauri-2-24C8D8?logo=tauri&logoColor=white&labelColor=1f2937" alt="Tauri 2"></a>
  <a href="https://www.rust-lang.org/"><img src="https://img.shields.io/badge/Rust-1.80%2B-DEA584?logo=rust&logoColor=white&labelColor=1f2937" alt="Rust 1.80+"></a>
  <a href="https://vuejs.org/"><img src="https://img.shields.io/badge/Vue-3-4FC08D?logo=vuedotjs&logoColor=white&labelColor=1f2937" alt="Vue 3"></a>
  <a href="https://www.sqlite.org/"><img src="https://img.shields.io/badge/SQLite-3-003B57?logo=sqlite&logoColor=white&labelColor=1f2937" alt="SQLite"></a>
</p>

<p>
  <b><a href="#项目预览">项目预览</a></b> ·
  <a href="#它做什么">它做什么</a> ·
  <a href="#怎么工作">怎么工作</a> ·
  <a href="#技术栈">技术栈</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#构建与安装">构建与安装</a> ·
  <a href="#支持的图床">图床</a> ·
  <a href="#数据与安全">安全</a> ·
  <a href="#常见问题">常见问题</a> ·
  <a href="#项目结构">项目结构</a> ·
  <a href="#文档">文档</a>
</p>

</div>

---

## 项目预览

### 工作区

| 桌面版工作区（转换 / 本地上传 / 图床配置 / 历史记录） |
| :---: |
| ![home](.github/images/picsw.png) |

## 它做什么

- **多图床适配** — 支持 GitHub、Gitee、腾讯云 COS、阿里云 OSS、七牛云、百度云 BOS、华为云 OBS、又拍云、MinIO 与 EasyImage 十类图床，以及兼容通用上传接口的自建服务。
- **文档转换**
  - 上传 Markdown 文档后自动识别其中的图床地址与类型，从已配置的图床中选择目标，一键批量转换并生成新文档下载。
  - 新增「选择文件夹」入口，选中目录后可选择「仅当前文件夹」或「包含子文件夹」递归导入 `.md`，导入数量不设上限。
  - 同一路径重复导入会跳过，不同子目录的同名文档会保留并显示相对路径；队列支持逐条移除或一键删除（图标按钮带居中悬浮提示），任务执行期间不可增删。
  - 队列工具栏提供状态筛选下拉框与固定宽度文件名搜索框，支持按待处理 / 成功 / 部分完成 / 失败筛选；搜索支持实时匹配、高亮与定位当前项，可用上下按钮或方向键切换，清除搜索后队列回到顶部。
  - 未选择状态时清空按钮清空整个队列；选择状态后仅删除该状态下的文档，按钮悬浮提示与确认弹窗文案会同步显示当前筛选范围。
  - 转换完成后可逐个预览/下载，点击「下载全部结果」按导入时的相对路径批量导出。
  - 文件夹导入的文档卡片提供「打开文件位置」按钮，可直接在系统文件管理器中定位原文件。
  - 「下载全部结果」下方的「全部替换」可把转换结果写回通过选择文件夹导入的原文档；文件选择、拖拽、粘贴加入的文档没有原路径，会跳过并提示。
  - 替换前可勾选备份 `.bak`，默认不备份。
  - 单张图片失败不会中断整篇文档，失败图片保留原地址并记入文档卡片的问题图片列表，文档标记为「部分完成」，只有全部图片失败才记为失败。
  - 文档内没有图片时标记为「跳过」，不计入失败，并在任务进度统计中单独显示。
  - 已在目标图床账号中的图片（同一仓库+分支、同一存储桶+地域、同一 MinIO Endpoint+存储桶或同一 EasyImage 域名）会先校验地址可访问再自动跳过、不重复上传，并在文档卡片中以独立的信息色分类提示。
  - 地址不可访问的图片归入问题图片；自定义域名与又拍云不参与跳过。
- **本地上传**
  - 识别 Markdown 中的本地图片引用（相对路径、绝对路径、`<img>` 标签），把图片上传到目标图床后自动替换为远程地址。
  - 文档与本地图片来源均支持一键清空（图标按钮带居中悬浮提示）；图片、匹配、缺失统计可点击筛选，缺失项会单独列出。
  - 文档列表支持按文件名实时搜索与状态筛选（待处理 / 成功 / 部分完成 / 失败），匹配内容高亮并自动定位当前项，可用上下按钮或方向键切换，清除后队列回到顶部；清空按钮仅显示图标并带居中悬浮提示，选择状态后仅删除当前筛选状态下的文档。
  - 同名文档与重复图片自动跳过，同一任务内内容相同的图片只上传一次；文档卡片在去重后的引用数后标注重复数量，列表头汇总文档数、本地引用总数与重复数。
  - 「选择文件夹」可选择是否递归查找 Markdown 文档，并为通过文件夹导入的文档记录原文件路径与相对路径；文件选择与拖拽加入的文档不记录路径。
  - 文件夹导入的文档卡片显示相对路径，并提供「打开文件位置」按钮定位原文件；上传或拖拽的文档卡片不显示该按钮。
  - 右侧「下载全部结果」与「全部替换」并排显示；「全部替换」把上传替换结果写回通过文件夹导入的原文档，弹窗结构与批量转换一致，可选替换前备份 `.bak`。
  - 图片「选择目录」使用系统目录选择器，扫描完成后在应用内确认窗口中确认加入，不再触发浏览器原生文件夹上传提示。
  - 单张图片上传失败不会中断文档，问题图片与错误信息在文档卡片中展示。
  - 已完成上传的文档在重启后保留上传状态、匹配统计与结果下载，本地图片文件本身不会持久化。
- **转换任务队列**
  - 批量转换、本地上传与图片下载都会创建持久化任务，由后台 worker 消费；任务内多文档并发转换（并发度 3），GitHub/Gitee 因同一仓库分支写入串行，上传按顺序执行。
  - 应用重启后排队中的任务自动恢复执行；被退出中断的任务可在进度弹窗点「继续转换 / 继续上传 / 继续下载」只重试未完成内容，或点对应的「取消转换 / 取消上传 / 取消下载」结束任务，运行中的任务也可随时取消；中断窗口不提供关闭按钮，需继续或取消处理。
  - 进度随时可查，三类任务弹窗都会按文档展示已处理图片数进度条；切换页签时各工作区已添加的文档、图片与结果保持不变。
  - 任务进度窗口右上角图片统计展示「已处理数 / 去重数 / 总数」三段数字，分别提供居中悬浮提示；批量转换、本地上传与下载图片统一使用该格式。
  - 任务进度弹窗与右下角任务列表的标题、详情随中英文切换实时更新；弹窗宽度 680px，四个统计卡片单行显示，任务列表标题字号为 14px。
  - 任务窗口支持左下角「最小化」为常驻右下角的圆气泡；气泡徽标显示进行中的任务数量，无任务时点击显示「暂无任务」，点击后可选择任一任务窗口恢复；已完成任务保留在列表中可查看，也可一键清空已完成并同步清理数据库中的已结束任务记录。
  - 任务窗口列表与点击任务列表恢复的任务窗口状态保存在 SQLite 的 `workspace_states` / `workspace_state_chunks` 表中，重启应用后保留已完成任务记录；进行中与已中断任务按原任务恢复流程处理。
  - 批量转换、本地上传与下载图片的队列状态及任务窗口列表同样保存在 SQLite `workspace_states` / `workspace_state_chunks` 表中，按 4MB 分块存储，不受 WebView 本地存储或 SQLite 单值长度限制，无业务队列大小上限；旧版 localStorage 数据会在首次启动时自动迁移并清理。
  - 已结束任务在收尾时清空输入载荷，应用启动、清空已完成任务与删除历史记录时会自动清理并回收数据库空闲页；WAL 日志上限 16MB 并在退出应用时截断。
- **文件命名格式** — 上传对象路径支持 `{y}`、`{m}`、`{d}`、`{doc}`、`{hash}`、`{random}`、`{rand:N}`、`{timestamp}` 等变量组合，按日期目录、文档目录、内容哈希或自定义模板命名。
- **图床配置管理** — 添加、编辑、复制、删除、测试多种图床配置，支持设置默认图床；复制会把配置内容填充到左侧表单并自动命名为「原名-副本」，保存后创建新配置；敏感信息加密存储，界面展示脱敏。
- **转换历史** — 记录每次转换的源/目标图床、状态与图片数量，支持成功、部分完成、失败、已跳过状态筛选、批量删除、搜索与时间范围筛选，筛选可一键清除，详情中可查看每张图片的替换明细并下载转换结果。
  - 表格列宽按当前语言与内容自适应，表头与状态徽章保持单行；文件名超长省略并悬浮显示完整名称，时间统一为 `YYYY/MM/DD HH:mm:ss`。
  - 点击「刷新」重新读取记录并提示当前总数。
- **图片下载**
  - 上传含网络图片的 Markdown，自动识别全部远程图片地址并标注图床类型，一键批量下载到自定义目录。
  - 支持「选择文件夹」导入 Markdown 文档，可选择仅当前文件夹或包含子文件夹；文件夹导入的文档保留相对路径显示。
  - 文档列表提供状态筛选下拉框与固定宽度文件名搜索框，支持按待处理 / 成功 / 部分完成 / 失败筛选、实时匹配高亮与方向键 / 按钮定位；选择状态后清空按钮仅删除该状态下的文档，未选择时清空全部。
  - 文档支持一键清空；图片、成功、失败、跳过统计可点击筛选，下载过程按文档展示图片进度。
  - 文档卡片显示网络图片总数并标注重复地址数量，列表头汇总文档数、网络图片总数与重复数。
  - 目标目录已存在同名文件时直接跳过，不覆盖也不追加序号，并统计跳过数量。
  - 下载文档与图片列表在重启后保留；下载中断后重启会恢复队列、目录与已完成结果，可继续下载或取消；继续/取消时已实际处理完全部图片的文档保持原状态、不重复执行。
  - 无进行中的下载任务时下载目录在重启后恢复为空。
  - 点击「分析文档」会重新识别全部文档并提示文档数与网络图片数（含重复数）。
- **云同步**
  - 连接 GitHub 私有 Gist，把全部图床配置以同步密码加密备份上云；变更 3 秒后自动上传，支持随时手动同步。
  - 修订历史可浏览预览并一键恢复。
  - 同一设备重启后用记住的密码自动解锁并对齐一次云端；换设备连接后输入同一密码解锁即可对齐。
  - 云端只存密文（零知识）；状态行显示本机已同步版本与云端最新版本的差异，自动同步失败会标记出来并可悬停查看原因。
  - 令牌过期或被撤销时明确提示授权失效，可在面板先「重新验证」再决定是否重新连接（其他页签也有提醒入口），数据与同步密码不受影响。
- **关于页**
  - 以卡片展示应用版本、项目地址、问题反馈与发布说明入口，一键直达仓库主页。
  - 内置检查更新，每次启动自动静默检查（可在页内关闭）；检测到新版本时右下角弹出提示，点击直达关于页更新。
  - 更新时一键下载（实时显示下载进度与完整性校验）并按平台自动安装：Windows 安装版静默安装、便携版自动替换，Linux deb/rpm 提权安装、便携包自动替换，macOS dmg 挂载替换 `.app`、便携包自动替换。
  - 任一步失败可重试或打开更新包手动安装。
  - 「关闭窗口时」可设置关闭行为（每次询问 / 最小化到托盘 / 退出应用），关闭弹窗中勾选「记住我的选择」会同步写入该设置。
  - 最小化到托盘后任务继续在后台执行；若任务窗口处于打开状态，会先收进右下角气泡，恢复窗口时不直接弹出。退出应用会中断正在执行的任务，重启后显示为「中断」状态。
- **深浅色主题** — 顶栏右上角一键切换深色 / 浅色主题，图标随主题变化，偏好自动记忆、下次启动保持上次选择；浅色主题与历史版本观感一致，深色主题覆盖全部页签、对话框、表格与悬浮提示。
- **中英文界面** — 顶栏右上角一键切换中文 / English 界面，偏好自动记忆；界面文案、图床类型与配置字段名称、操作提示、任务状态、任务进度窗口与任务列表标题、窗口标题与确认弹窗全部随语言实时切换；后端返回的用户可见错误会按固定句式映射为英文，外部服务原文保持原样。
- **单实例运行** — 应用已打开时重复启动自动静默跳过，不弹窗、不聚焦。
- **GitHub 加速** — 检测到 GitHub 图片时，可选用 gh-proxy 类代理下载，提升批量转换成功率。

**它不是**图床本身，也不是图片压缩或 CDN 管理工具：PicBed Switcher Desktop 管的是「文档里图片地址的批量迁移与替换」，不代理图片流量，不缓存图片，不修改原图。

同一个换图床场景，放在两种做法里大致是这样：

| 现场 | 手工替换 | 用 PicBed Switcher Desktop |
| --- | --- | --- |
| 换图床 | 逐篇文档逐个链接手改 | 选好目标图床，批量转换一次完成 |
| 换仓库/换域名 | 查找替换容易漏、易错 | 自动识别图床类型与地址，精准替换 |
| 本地图片 | 先手动上传再逐个改链接 | 本地上传后自动替换为远程地址 |
| 转换进度 | 改到一半不知道到哪了 | 任务队列持久化，重启后继续跑 |
| 转换记录 | 无据可查 | 历史记录保留每次替换明细 |
| 图床密钥 | 散落在各处脚本里 | AES-256-GCM 加密存储在本地数据库 |

## 怎么工作

```text
  ┌────────────────────────────────────────┐
│  Tauri 窗口（系统 WebView）                │
│  Vue 3 工作区：转换 · 本地上传 · 配置 · 历史 │
└────────────────┬───────────────────────┘
                 │  Tauri IPC（invoke，不占网络端口）
                 ▼
┌────────────────────────────────────────┐
│  Rust 核心                              │
│  转换引擎 · 图床上传适配器 · AES-GCM 加密 │
│  任务队列（tokio mpsc + SQLite 持久化）   │
└────────────────┬───────────────────────┘
                 ▼
        SQLite（程序目录 data/picbed.db）
```

- **谁负责什么** — Vue 工作区负责选文档、选图床、展示任务进度与转换结果；文档解析、地址识别、图片上传与替换、任务调度全部由 Rust 核心执行。
- **数据放哪** — SQLite 是业务数据的事实来源，保存图床配置、转换任务与历史记录；图床密钥以 AES-256-GCM 加密落库，加密密钥派生方式与 Web 版一致。
- **任务队列** — 转换任务先落 SQLite 再进内存队列，由后台 worker 依次消费，任务内文档按并发度 3 同时转换（GitHub/Gitee 的同一仓库分支写入串行，上传按顺序执行）；应用启动时会自动重新入队仍处于排队状态的任务。
- **对外暴露** — 前后端通过 Tauri IPC 通信，应用不监听任何 TCP 端口，只有访问图床 API 时才发起出站 HTTPS 请求。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 应用框架 | [Tauri 2](https://tauri.app/)（Rust 内核 + 系统 WebView） |
| 后端语言 | Rust 1.80+（tokio 异步运行时） |
| 数据库 | SQLite（[rusqlite](https://github.com/rusqlite/rusqlite)，WAL 模式） |
| 图床上传 | [reqwest](https://github.com/seanmonstar/reqwest) + 自实现 S3 SigV4 签名（S3 兼容） |
| 加密 | AES-256-GCM（[RustCrypto](https://github.com/RustCrypto)） |
| 前端框架 | Vue 3 + TypeScript |
| 构建工具 | [Vite](https://vite.dev/) |
| 图标 | Lucide |
| 安装包 | NSIS（Windows）、dmg（macOS）、deb 与 rpm（Linux） |

## 快速开始

本地开发需要 **Rust 1.80+** 与 **Node.js 22+**；Windows 自带 WebView2，Linux 需先安装 WebKitGTK 依赖。

```bash
git clone https://github.com/zyx3721/picsw-rust.git
cd picsw-rust
npm install
npm run tauri dev
```

首次运行会编译 Rust（数分钟），完成后自动打开应用窗口，修改前端与 Rust 代码均支持热重载。

Linux 开发环境先装系统依赖：

```bash
sudo apt-get install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

验证与测试：

```bash
npm run type-check           # 前端类型检查
cd src-tauri && cargo test   # Rust 单元测试
```

## 构建与安装

### 方式一：下载 Release 安装包（推荐）

前往 [GitHub Releases](https://github.com/zyx3721/picsw-rust/releases) 页面，按自己的操作系统与 CPU 架构下载对应安装包：

| 你的机器 | 下载文件 |
| --- | --- |
| Windows x86_64 | `PicBed Switcher_<版本>_x64-setup.exe` |
| Windows ARM64 | `PicBed Switcher_<版本>_arm64-setup.exe` |
| macOS Intel 芯片 | `PicBed Switcher_<版本>_x64.dmg` |
| macOS Apple 芯片 | `PicBed Switcher_<版本>_aarch64.dmg` |
| Ubuntu / Debian 桌面 amd64 | `PicBed Switcher_<版本>_amd64.deb` |
| Ubuntu / Debian 桌面 arm64 | `PicBed Switcher_<版本>_arm64.deb` |
| Fedora / RHEL 桌面 amd64 | `picbed-switcher_<版本>_amd64.rpm` |
| Fedora / RHEL 桌面 arm64 | `picbed-switcher_<版本>_arm64.rpm` |
| Windows 便携版 amd64（免安装） | `picbed-switcher_<版本>_windows_amd64.zip` |
| Windows 便携版 arm64（免安装） | `picbed-switcher_<版本>_windows_arm64.zip` |
| macOS 便携版 Intel（免安装） | `picbed-switcher_<版本>_macos_amd64.tar.gz` |
| macOS 便携版 Apple 芯片（免安装） | `picbed-switcher_<版本>_macos_arm64.tar.gz` |
| Linux 便携版 amd64（免安装） | `picbed-switcher_<版本>_linux_amd64.tar.gz` |
| Linux 便携版 arm64（免安装） | `picbed-switcher_<版本>_linux_arm64.tar.gz` |

Windows 安装包支持 `/S` 静默安装；全部安装包由 CI 在对应架构环境下构建，推送 `v*` 标签时自动创建 Release 并附全套产物。

### 方式二：本地源码构建

```bash
npm run tauri build
```

产物位于 `src-tauri/target/release/bundle/`，Windows 为 NSIS 安装包，macOS 为 dmg，Linux 为 deb 与 rpm（rpm 打包需本机安装 `rpmbuild`）。

## 支持的图床

| 图床 | 所需配置 |
| --- | --- |
| GitHub | Personal Access Token、仓库信息 |
| Gitee | Private Token、仓库信息 |
| 腾讯云 COS | SecretId、SecretKey、存储桶 |
| 阿里云 OSS | AccessKeyId、AccessKeySecret、存储桶 |
| 七牛云 | AccessKey、SecretKey、存储桶 |
| 百度云 BOS | AccessKeyId、SecretAccessKey、存储桶、地域 |
| 华为云 OBS | AccessKeyId、SecretAccessKey、存储桶、地域 |
| 又拍云 | 服务名、操作员、密码、加速域名 |
| MinIO | Endpoint、AccessKey、SecretKey、存储桶（可选地域、SSL、公开访问域名） |
| EasyImage | API 地址、Token |
| 其他图床 | 兼容上传接口的 API 地址、Token |

除 EasyImage 外均支持自定义「文件命名格式」：

- 可用变量：`{y}`、`{m}`、`{d}`、`{hash}`、`{origin}`、`{name}`、`{filename}`、`{doc}`、`{ext}`、`{random}`、`{rand:N}`、`{timestamp}`。
- `{doc}` 会保留文档名中的空格，连续空格原样保留；其他危险字符替换为 `-`。
- 命名方式：可按日期目录、文档目录、内容哈希或自定义模板组合。
- 完整说明与格式示例见 [《使用手册》](docs/manual.md)。

## 数据与安全

```text
打开应用即用，无需登录
        +
图床 Token / 密钥 AES-256-GCM 加密落库，界面展示脱敏
        +
前后端 Tauri IPC 通信，不监听任何 TCP 端口
        +
全部数据保存在程序同目录的 data 目录，可随取随备份
```

- **数据全在本地**
  - 配置、队列状态、任务与历史记录保存在程序同目录的 `data` 目录（Windows 为 `程序目录\data\picbed.db`，便携版与安装版一致），不上传任何业务数据。
  - 从旧版本升级时，`%APPDATA%\com.picsw.desktop` 中的既有数据会在首次启动自动迁移到 `data` 目录并清理旧目录。
- **密钥加密存储** — 图床 Token / SecretKey 加密后落库，界面回显时敏感字段脱敏。
- **云同步零知识**
  - 云同步仅覆盖图床配置，以同步密码派生密钥（AES-256-GCM）加密后存入 GitHub 私有 Gist，云端只存密文。
  - 同步密码记住到本机密钥库（钥匙串优先，无钥匙串环境回退机器绑定加密文件），可在同步面板一键锁定清除；GitHub 访问令牌同样存系统钥匙串（无钥匙串环境回退机器绑定加密文件）。
  - 连接支持设备码授权（配置见 [GitHub OAuth App 与 Device Flow 配置指南](docs/github-oauth-device-flow.md)；OAuth App 需保持 Token expiration 关闭，否则访问令牌 8 小时即过期）或个人访问令牌。
- **定期备份** — 关闭应用后备份程序同目录 `data` 文件夹中的 `picbed.db`（及其 `-wal`、`-shm` 文件）即可。

## 常见问题

**转换失败怎么办？**

按顺序检查：图床配置是否正确、Token/密钥是否有效、网络连接是否正常、图床 API 是否触发速率限制；转换历史详情中的错误摘要会给出具体原因。

**如何备份数据？**

关闭应用后，备份程序同目录 `data` 文件夹中的 `picbed.db`（及其 `-wal`、`-shm` 文件）；换机迁移时把备份文件放回新机器的同一相对位置即可。

**本地上传支持哪些图片引用？**

支持相对路径（`./images/a.png`、`images/a.png`）、Windows 绝对路径与 `<img src="...">` 标签；`http://`、`https://` 远程地址会保持不变，如需转换远程地址请使用批量转换。

**与 Web 版数据能互通吗？**

图床配置的加密方式与 Web 版一致，但存储位置不同（Web 版在 PostgreSQL，桌面版在 SQLite），暂不提供直接迁移工具；桌面版重新添加一次图床配置即可。

**macOS 上提示「已损坏，无法打开」怎么办？**

这是 macOS Gatekeeper 对未签名应用的拦截提示，并非安装包真的损坏（应用尚未进行 Apple 开发者签名与公证）。在终端执行以下命令移除隔离属性，之后即可正常打开：

```bash
sudo xattr -rd com.apple.quarantine "/Applications/PicBed Switcher.app"
```

该问题在 Apple Silicon 芯片的 Mac 上尤为常见；便携版 tar.gz 解压后一般不会出现此提示。通过应用内「检查更新」安装的新版本会自动移除隔离属性并做 ad-hoc 签名，更新后无需再次执行上述命令；首次安装仍需执行一次。

## 项目结构

```text
picsw-rust/
├── src-tauri/                Rust 后端与 Tauri 配置
│   ├── src/
│   │   ├── lib.rs            应用入口与命令注册
│   │   ├── main.rs           可执行文件入口
│   │   ├── commands/         Tauri 命令层（配置 / 转换 / 文件 / 更新）
│   │   ├── engine.rs         转换引擎（远程转换与本地上传替换）
│   │   ├── uploader/         图床上传适配器（S3 SigV4 / REST / USS）
│   │   ├── task_queue.rs     任务队列 worker 与本地任务文件
│   │   ├── markdown.rs       图片提取 / 图床识别 / 地址替换
│   │   ├── crypto.rs         AES-256-GCM 配置加解密
│   │   ├── db.rs             SQLite 连接与建表
│   │   ├── paths.rs          运行目录解析（Windows 便携 data/webview 与旧目录迁移）
│   │   ├── models.rs         数据模型
│   │   ├── types_def.rs      图床类型元数据
│   ├── icons/                应用图标与安装器图像（源图 app-icon.png）
│   ├── tauri.conf.json       Tauri 打包与窗口配置
│   └── Cargo.toml
├── src/                      Vue 3 前端
│   ├── components/           工作区面板与对话框组件
│   ├── composables/          业务状态与逻辑（含深浅色主题 useTheme）
│   │   └── workspace/        转换、本地上传、配置等业务模块（request.ts 为 IPC 分发层，queueSearch.ts 为队列搜索）
│   ├── i18n/                 中英文文案词典、错误映射与 t() 翻译函数
│   ├── App.vue               应用根组件
│   ├── main.ts               前端入口
│   └── style.css             全局样式
├── public/                   静态资源（favicon）
├── .env.example              云同步 client_id 配置示例（复制为 .env 使用）
├── .github/                  GitHub Actions 工作流与预览图
├── LICENSE
├── README.md                 中文说明（本文件）
└── README.en.md              English
```

## 文档

| 先看这个 | 再往下 |
| --- | --- |
| [快速开始](#快速开始) | 本地起开发环境，跑起来改代码 |
| [构建与安装](#构建与安装) | 下载安装包或本地源码构建 |
| [使用手册](docs/manual.md) | 详细使用说明与文件命名格式 |
| [GitHub OAuth App 与 Device Flow 配置指南](docs/github-oauth-device-flow.md) | 云同步设备码授权的注册与配置 |
| [English README](README.en.md) | 同样的内容，英文版 |

## 版本历史

| 版本 | 发布日期 | 更新日志 |
| --- | --- | --- |
| v1.0.0 | 2026-09-29 | [verchanglog/v1.0.0.md](verchanglog/v1.0.0.md) |
| v1.1.0 | 2026-09-30 | [verchanglog/v1.1.0.md](verchanglog/v1.1.0.md) |
| v1.1.1 | 2026-09-30 | [verchanglog/v1.1.1.md](verchanglog/v1.1.1.md) |
| v1.2.0 | 2026-09-30 | [verchanglog/v1.2.0.md](verchanglog/v1.2.0.md) |
| v1.2.1 | 2026-10-05 | [verchanglog/v1.2.1.md](verchanglog/v1.2.1.md) |
| v1.2.2 | 2026-10-20 | [verchanglog/v1.2.2.md](verchanglog/v1.2.2.md) |
| v1.2.3 | 2026-10-20 | [verchanglog/v1.2.3.md](verchanglog/v1.2.3.md) |
| v1.2.4 | 2026-10-25 | [verchanglog/v1.2.4.md](verchanglog/v1.2.4.md) |
| v1.2.5 | 2026-11-16 | [verchanglog/v1.2.5.md](verchanglog/v1.2.5.md) |
| v1.2.6 | 2026-11-16 | [verchanglog/v1.2.6.md](verchanglog/v1.2.6.md) |
| v1.2.7 | 2026-11-16 | [verchanglog/v1.2.7.md](verchanglog/v1.2.7.md) |
| v1.3.0 | 2026-11-16 | [verchanglog/v1.3.0.md](verchanglog/v1.3.0.md) |
| v1.4.0 | 2026-11-17 | [verchanglog/v1.4.0.md](verchanglog/v1.4.0.md) |
| v2.0.0 | 2026-11-18 | [verchanglog/v2.0.0.md](verchanglog/v2.0.0.md) |
| v2.0.1 | 2026-11-18 | [verchanglog/v2.0.1.md](verchanglog/v2.0.1.md) |
| v2.0.2 | 2026-11-19 | [verchanglog/v2.0.2.md](verchanglog/v2.0.2.md) |
| v2.0.3 | 2026-12-15 | [verchanglog/v2.0.3.md](verchanglog/v2.0.3.md) |
| v2.0.4 | 2026-12-16 | [verchanglog/v2.0.4.md](verchanglog/v2.0.4.md) |
| v2.0.5 | 2026-12-16 | [verchanglog/v2.0.5.md](verchanglog/v2.0.5.md) |
| v2.1.0 | 2026-12-17 | [verchanglog/v2.1.0.md](verchanglog/v2.1.0.md) |
| v2.1.1 | 2026-12-17 | [verchanglog/v2.1.1.md](verchanglog/v2.1.1.md) |
| v2.1.2 | 2026-12-17 | [verchanglog/v2.1.2.md](verchanglog/v2.1.2.md) |
| v2.1.3 | 2026-12-17 | [verchanglog/v2.1.3.md](verchanglog/v2.1.3.md) |
| v2.2.0 | 2026-12-18 | [verchanglog/v2.2.0.md](verchanglog/v2.2.0.md) |
| v2.3.0 | 2026-12-18 | [verchanglog/v2.3.0.md](verchanglog/v2.3.0.md) |
| v2.4.0 | 2026-12-18 | [verchanglog/v2.4.0.md](verchanglog/v2.4.0.md) |
| v2.5.0 | 2026-12-18 | [verchanglog/v2.5.0.md](verchanglog/v2.5.0.md) |

各版本的构建产物与发布说明见 [GitHub Releases](https://github.com/zyx3721/picsw-rust/releases)。

## 致谢

感谢以下开源项目和技术社区的支持：

- [Tauri](https://tauri.app/) — 跨平台桌面应用框架
- [rusqlite](https://github.com/rusqlite/rusqlite) — Rust SQLite 绑定
- [reqwest](https://github.com/seanmonstar/reqwest) — Rust HTTP 客户端
- [RustCrypto](https://github.com/RustCrypto) — AES-GCM 等密码学实现
- [Vue](https://vuejs.org/) — 渐进式 JavaScript 框架
- [Vite](https://vite.dev/) — 快速前端构建工具
- [Lucide](https://lucide.dev/) — 简洁一致的开源图标库
- [picbed-switcher](https://github.com/zyx3721/picbed-switcher) — 本项目的 Web 版前身

也感谢所有为本项目贡献代码、提出建议和报告问题的开发者。

## 许可证

本项目采用 [MIT License](LICENSE) 开源协议，可自由使用、复制、修改、合并、发布、分发、再许可与销售，只需在所有副本或重要部分中保留版权声明与许可声明。

## 联系方式

- **Email**：416685476@qq.com
- **GitHub Issues**：[zyx3721/picsw-rust/issues](https://github.com/zyx3721/picsw-rust/issues)
- **项目主页**：[github.com/zyx3721/picsw-rust](https://github.com/zyx3721/picsw-rust)

---

**⭐ 如果这个项目对您有帮助，欢迎 Star 支持！**
