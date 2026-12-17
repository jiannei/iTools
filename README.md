# iTools

Tauri 2 + React + TypeScript 桌面工具。当前仅包含 JSON 插件。JSON 在本地处理，应用不写入编辑历史，不自动保存草稿。返回启动器或隐藏窗口时草稿留在内存中，退出应用前请另存文件。

## 使用

启动后按回车，或把 JSON 直接粘贴到搜索栏。也可以拖入 UTF-8 编码的 `.json` 文件。格式化和压缩保留大整数、重复键与原始数字表达，重复键显示警告。修复会推断缺失内容，建议核对结果，必要时撤销。

| macOS 快捷键        | 功能                                       |
| ------------------- | ------------------------------------------ |
| ⌥ Space             | 显示或隐藏窗口，若被占用可从程序坞打开     |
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

可选配置：在项目根目录的 `.env.local` 写入 `VITE_START_COMMAND=json.open` 并重新启动开发服务或打包，即可启动时直接进入编辑器。删除该行恢复启动器。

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

构建产物位于 `src-tauri/target/release/bundle/macos/iTools.app`。仅调试界面可运行 `pnpm dev`，浏览器模式使用标准下载接口，没有系统级快捷键。

## 插件结构

- `src/core/host.ts` 通过 DeepSeek Cordis 提供 commands 和 views 服务。
- `src/plugins/json/index.ts` 声明依赖，通过 ctx.effect 注册命令和按需加载的页面，插件卸载时撤销注册。
- `src/plugins/json/Editor.tsx` 使用 CodeMirror 6。转换逻辑独立在 transform.ts。
- `src-tauri/src/main.rs` 处理全局快捷键、窗口大小和系统另存对话框。

新增内置插件时在 src/plugins 下实现入口，在 src/main.tsx 挂载并重新构建。当前仅运行受信任的内置插件。大型文件在界面线程解析，可能短暂影响交互。
