# Changelog

## 0.4.4 — 2026-12-22

发布前的安全收紧。

- 页面的脚本从内联拆成 `theme.js`、`ui.js` 两个自身来源的文件，CSP 的 `script-src` 由 `'unsafe-inline'` 改为 `'self'` 加本机地址；服务只按确切文件名提供这两个脚本。
- 包名与插件名统一为 `magpie-plugin-modeldial`（原 `magpie-gateway-models`）。
- 其余不变。

## 0.4.3 — 2026-12-22

写入中的开关有了进行中的样子。

- 开关的旋钮变成缺口圆环并旋转（`.switch.busy`），轨道保留目标状态的颜色（开为强调色、关为底色），不再只是整体变淡。
- 开关带 `aria-busy="true"`，提示文字为「正在应用中… / Applying…」；`prefers-reduced-motion` 下不转，只显示圆环。
- 写入结束、该行重绘后自动恢复为普通开关。

## 0.4.2 — 2026-12-22

连续开关多个模型时，进行中的开关不再被别的模型的刷新冲掉。

- 每个模型待写入的状态单独保留（`pending`），全局读取只覆盖**没有**正在写入的行：另一个模型写入触发的刷新，不会把这一行正在禁用的开关画回去。
- 读取完成时对仍待写入的模型保留目标状态，并把该行开关保持为禁用，直到它自己的请求返回。
- 只有所有待写入都结束后才整体重读一次；读取进行中再来的读取合并成一次，排在当前读取之后。
- 开关结束仍只重绘它自己那一行，滚动位置与其他行不动。

## 0.4.1 — 2026-12-22

修开关"报错但其实生效"。

- `pick` 不再以 magpie 命令的退出码论成败：Windows 上桌面 app 会把命令转交给运行中的实例，自己的进程随即以自身的退出码结束（-4058 是其中之一），写入却已落地。现在写后读回 `providers.json` 的选集（显式列表才算数，`noModels` 为 none，预设/全部/pattern 不可判时读网关的模型列表），目标状态达成即成功。
- 写后等待并重读最多 1.5 秒，跨过 app 稍后才写文件、或文件正被临时改名替换的瞬间。
- `last-pick`（禁用的是该供应商唯一模型）仍按提示返回，不被读回覆盖。
- 修 spawn 的 error/close 竞态：一个候选没启动时，它的 close 不再抢先结算整个查找。

## 0.4.0 — 2026-12-22

按 magpie 的页面插件规范重写，去掉历史包袱。

- **官方形态**：`package.json` 声明 `main`、`magpie.page.service {port, option}` 与 `magpie-page` 关键词；服务从 `hooks` 文件的顶层迁到宿主入口（`index.js`），由 magpie 在页面 HTML 被服务时拉起（等 7 秒），宿主回收/重启后随之恢复。
- **`magpie web` 可用**：页面走 `magpie.service`（同源反代），桌面仍直连 `127.0.0.1`；不再把「只支持桌面」当作限制。
- **目录与选项来自 magpie**：入口用宿主 `init` 的 `directory` 与插件 options（含 magpie 为不起页面的命令挑的空闲端口），删掉 `process.cwd()` 与 `plugins.json` 猜测。
- **跨平台**：magpie 命令按 `MAGPIE_EXECUTABLE` → 宿主旁 → `PATH` → `MAGPIE_BIN_DIR` → 平台安装路径查找，补上 macOS 的 `magpie.app/Contents/MacOS/magpie`；缓存目录按 `appdir.Cache()` 的规则（`XDG_CACHE_HOME` 绝对路径 → `<config>/cache`（portable）→ `~/.cache/magpie`）。
- **复用窗口能力**：复制与打开详情页改走 magpie 的 `text.copy` / `url.open`（与 `bridge` 同一条 `postMessage` 通道），删除服务端的 `rundll32` / `open` / `xdg-open` 分支与 `/api/open`；剪贴板 API 仍作首选，失败再交给窗口。
- **图标经服务代取**：新增 `/icon/<name>`，页面只加载自身来源的文件（`img-src 'self' data:`），不再直连 modeldial.com。
- **页面策略**：`frame-ancestors * wails:`，修好 macOS / Linux 桌面窗口（`wails://localhost`）下的空白帧；`no-referrer`、一次性 token、Host 与 Origin 校验保留。
- 图标文件名服务端校验后缓存一小时；SVG 单独打开时禁脚本。

## 0.3.0 — 2026-11-20

发布前评审的修复。

- 安全本机服务只服务自己的页面：每个 `/api/*` 请求须带页面内嵌的一次性 token；`/` 只回应导航（fetch 拿不到页面，读不出 token）；`/api/pick` 与 `/api/open` 只收 `POST`；补齐 CORS 预检；CLI 错误输出脱敏并限长。
- 正确性 pick 串行执行；写后向网关核实（`served`），写入成功但网关状态未变时给出提示；页面按写入版本合并数据，旧刷新不再把刚确认的开关画回去；写后自动重读。
- 数据多账号缓存合并（此前只读第一个 `@hash` 文件）；网关独有模型（手填且已暴露）并入列表；网关与榜单响应做结构校验，坏数据不再当空数据缓存；榜单抓取并发去重；供应商名随读随取。
- 跨平台 Windows 改用 `url.dll` 打开详情页（`&` 不再被命令行重切），打开失败会回报；端口被占用时有界重试；`MAGPIE_BIN` 可指定 magpie 可执行文件；GitHub 安装 spec 的端口匹配；端口选项做类型校验。
- 体验切主题即时生效；表头与详情名键盘可达；开关操作后焦点恢复；通知带 `aria-live`；`59.9s` 不再显示成 `0m 60s`；横向滚动位置保留；免费标不再受供应商名中的 “Free” 影响。
- 发布 npm 包补充侧栏图标与 `LICENSE`；新增 `.gitignore` 与本源文件；README 重写安装 / 升级 / 卸载 / 限制 / 安全说明。

## 0.2.0 — 2026-11-19

首个可用版本：magpie 窗口里的 Modeldial 页面、modeldial.com 榜单评分、开关直接启用 / 停用网关模型、免费标、厂商图标、详情页跳转、复制模型 ID。