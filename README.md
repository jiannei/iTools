# iTools

iTools 是基于 Tauri 2、React 和 TypeScript 的桌面工具箱。按 ⌥ Space 唤醒或隐藏窗口。拖动 Spotlight 搜索栏左侧的放大镜可移动浮窗。

## 插件市场

第一次打开会进入「插件市场」。选择「JSON 插件」并点击「安装插件」，即可在 Spotlight 搜索栏输入 `json` 打开工具。安装前不会加载 JSON 命令、编辑器和快捷操作，拖入文件也不会读取内容。

![浏览器预览中的插件市场](docs/market.png)

点击「查看详情」或任意功能预览打开分栏视图。左侧切换功能，右侧对比原始文本和处理结果。示例使用固定数据，不读取用户文件、草稿或剪贴板。按 ⌘ F 聚焦搜索，输入插件名或功能名直接预览，按 Esc 返回市场首页。

![浏览器预览中的分栏视图](docs/preview.png)

目前市场只提供随应用分发的 JSON 插件，可离线安装。安装状态保存在本机，重新启动后自动恢复。要移除工具，请在「插件市场」点击「卸载」并确认。卸载会清除当前草稿和撤销记录，请先另存需要的内容。

## 我的工具

点击市场侧栏的「我的工具」管理已安装插件。顶部始终显示搜索框和「已安装」「可更新」筛选。尚未安装插件时，两项计数均为 0，下方提供「去插件市场」入口。桌面窗口采用双列布局，只有一个插件时卡片占左侧一列。点击卡片上的「详情」查看版本说明。按 Esc 返回市场，按 ⌘ K 直接进入 Spotlight 搜索。

| 尚未安装插件                                | 已安装一个插件                                            |
| ------------------------------------------- | --------------------------------------------------------- |
| ![我的工具空状态](docs/installed-empty.png) | ![我的工具中的已安装插件卡片](docs/installed-plugins.png) |

在管理页确认卸载后，插件立即从搜索中移除。留在本页时，可在 7 秒内点击「撤销卸载」恢复刚卸载的插件和编辑草稿。超时、离开管理页或继续卸载其他插件后无法再恢复，请先另存重要内容。插件市场原有的卸载入口仍会直接清除草稿。

更新仅使用随应用分发的版本。当前 JSON 插件只有一个版本。如果新版应用同时提供已安装的旧版和新版，可在卡片上更新或批量更新，失败后可重试。更新 JSON 插件前请先保存并清空草稿。

## Spotlight 搜索

默认只显示搜索栏和插件市场入口。输入插件名后，浮窗向下展开，列出匹配的已安装插件。按 ↑ ↓ 选择，按回车或点击插件打开。清空搜索或按 Esc 即可收起列表。

| 默认收起                     | 输入 `json` 后                                  |
| ---------------------------- | ----------------------------------------------- |
| ![搜索栏](docs/launcher.png) | ![已安装插件搜索结果](docs/launcher-search.png) |

搜索时，如果还没有安装插件，点击「去插件市场」浏览插件。如果已安装插件但没有匹配结果，可以修改关键词或点击「清空搜索」。

| 尚未安装插件                           | 搜索无匹配                              |
| -------------------------------------- | --------------------------------------- |
| ![去插件市场](docs/launcher-empty.png) | ![清空搜索](docs/launcher-no-match.png) |

在搜索栏选中「JSON 插件」时，⌘ 1 至 ⌘ 5 可直接处理当前草稿。草稿为空时，按下快捷键才会读取剪贴板。结果在编辑器内打开，支持撤销。

搜索栏和插件列表共用同一块原生玻璃背景。macOS 26 及以上系统的市场窗口和浮窗使用 AppKit 的 `NSGlassEffectView`，较早的系统使用 `NSVisualEffectView`。编辑器使用独立的模糊背景，代码区保持纯色。外观跟随系统。浏览器预览使用示意壁纸和 CSS 模糊，桌面应用直接透出窗口后方的内容。

## JSON 工具

JSON 在本地处理，应用不写入编辑历史，不自动保存草稿。返回搜索栏或隐藏窗口时草稿留在内存中，退出应用前请另存文件。

打开文件或从启动器粘贴 JSON 会替换当前草稿并重置撤销历史，请先保存需要保留的内容。连续打开多个文件时，以最后一次选择为准。编辑器内的“清空”保留文件名，可撤销或重做。

可以把 JSON 直接粘贴到 Spotlight 搜索栏，也可以拖入 UTF-8 编码的 `.json` 文件。格式化和压缩保留大整数、重复键与原始数字表达，重复键显示警告。修复会推断缺失内容，建议核对结果，必要时撤销。

| macOS 快捷键        | 功能                                       |
| ------------------- | ------------------------------------------ |
| ⌥ Space             | 显示或隐藏窗口，若被占用可从程序坞打开     |
| ⌘ K                 | 聚焦搜索栏并选中搜索词                     |
| ⌘ 1 / ⌘ 2 / ⌘ 3     | 搜索栏格式化 / 压缩 / 修复                 |
| ⌘ 4 / ⌘ 5           | 搜索栏转义 / 去转义                        |
| ⌘ Enter / ⇧ ⌘ Enter | 格式化 / 压缩                              |
| ⌘ F / ⌥ ⌘ F         | 查找 / 替换                                |
| ⌘ O / ⌘ S           | 打开 / 另存为                              |
| ⇧ ⌘ C               | 复制全部                                   |
| ⌘ Z / ⇧ ⌘ Z         | 撤销 / 重做                                |
| Esc                 | 关闭搜索框、返回启动器、清空查询或隐藏窗口 |
| ⌘ Q                 | 退出                                       |

## 开发

本机使用 Node 22、pnpm 12、Rust stable 和 macOS Command Line Tools。

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
```

可选配置：在项目根目录的 `.env.local` 写入 `VITE_START_COMMAND=json.open` 并重新启动开发服务或打包，已安装 JSON 插件时可直接进入编辑器。此配置不会自动安装插件。删除该行恢复启动器。

```sh
pnpm check                  # 依次检查格式、Lint 和 TypeScript 类型
pnpm fmt                    # 用 Oxfmt 格式化文件
pnpm lint:fix               # 用 Oxlint 修复可自动处理的问题
pnpm test                   # 转换与 Cordis 注册生命周期
pnpm test:e2e               # Playwright，使用本机 Google Chrome
pnpm build                  # 类型检查和前端构建
pnpm tauri build --bundles app
```

单独检查可运行 `pnpm fmt:check`、`pnpm lint` 或 `pnpm typecheck`。Oxfmt 和 Oxlint 跳过 `src-tauri/`，Rust 代码使用 `cargo fmt` 和 `cargo clippy`。

构建产物位于 `src-tauri/target/release/bundle/macos/iTools.app`。macOS 透明 WebView 已启用 Tauri 的 `macOSPrivateApi`，如需通过 Mac App Store 分发，需另行评估此选项。仅调试界面可运行 `pnpm dev`，浏览器模式使用标准下载接口，没有系统级快捷键。

## UI 组件

界面使用 shadcn/ui 和 Tailwind CSS 4。`components.json` 定义组件路径，`src/components/ui/` 存放组件源码，`src/style.css` 定义浅色、深色主题及全局样式。市场、启动器和编辑器分别使用 `src/components/market.css`、`src/components/launcher.css` 和 `src/plugins/json/editor.css`。

## 插件结构

- `src/plugins/catalog.ts` 声明插件信息与按需加载入口，`src/core/plugins.ts` 负责安装、恢复与卸载。
- `src/core/host.ts` 通过 DeepSeek Cordis 提供 commands 和 views 服务。
- `src/plugins/json/index.ts` 声明依赖，通过 ctx.effect 注册命令和按需加载的页面，插件卸载时撤销注册。
- `src/plugins/json/Editor.tsx` 使用 CodeMirror 6。转换逻辑独立在 transform.ts。
- `src-tauri/src/main.rs` 处理全局快捷键和系统另存对话框。`src-tauri/src/macos.rs` 管理 macOS 窗口大小和原生玻璃视图。

新增内置插件时在 src/plugins 下实现入口，在 src/plugins/catalog.ts 注册元数据和动态导入函数并重新构建。当前仅运行受信任的内置插件。

文档达到 20,000 个 UTF-16 码元时，编辑器通过 Web Worker 执行校验、UTF-8 字节统计和转换。状态栏和编辑器标记共用校验结果。超大且行很长的文档仅对可见片段做语法高亮，格式化为普通多行后恢复完整语法分析和折叠。加载和渲染大量文本仍可能短暂影响交互。
