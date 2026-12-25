# 贡献指南

感谢你愿意改进 Modeldial。下面是最少要知道的几条。

## 环境

- Node **18+**（服务用到 `fetch`、`AbortSignal.timeout`、顶层 await）。
- 无需安装任何依赖：插件只用 Node 内置模块。
- 本地调试：`magpie plugin add <仓库的绝对路径>`；改了 `server.js` 后停用再启用插件，改了 `ui.html` / `ui.js` 只需刷新页面。
- 自测：`npm test`（语法检查 + 启动本地服务验证 `/`、`/api/all`、Host/Origin 校验，不需要 magpie 或网关在场）。

## 改动约定

- 保持「只用内置模块、无依赖」这一条，别引入运行时依赖。
- 涉及服务安全边界（token、Host/Origin 校验、`/api/pick` 校验、CSP）的改动请在 PR 里说明它为什么仍然安全。
- 用户可见的文案有中英两套，改动时两边一起改（见 `ui.js` 顶部的 `L`）。
- 提交前跑一遍 `npm test`，并 `npm pack --dry-run` 确认包内容没多没少（发布文件由 `package.json` 的 `files` 白名单决定）。

## 提交 PR

- 一个 PR 聚焦一件事，附上动机（为什么改）而不只是改了什么。
- 行为变化请同步更新 `CHANGELOG.md` 与相关 `README.md` 说明。
- 发现安全问题时**不要**开公开 issue，见 [SECURITY.md](SECURITY.md)。