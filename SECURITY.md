# 安全说明

Modeldial 是 magpie 的页面插件，会在本机跑一个只服务自身页面的小服务（默认 `127.0.0.1:3477`）。它读本机 magpie 的配置文件、调用 magpie 自己的 CLI 改模型选集。它的安全边界如下。

## 边界

- **只监听回环。** 服务只绑 `127.0.0.1`，不对外网开放；只接受 Host 为 `127.0.0.1` / `localhost` 的请求（DNS rebinding 校验）。
- **每次运行一把一次性 token。** 页面文档里内嵌一把本次运行的随机 token（`x-modeldial-token`），每个 `/api/*` 请求都要带上它。文档本身只回应导航请求——其他网页（含沙箱 iframe）用 fetch 读不到这份 token。
- **写操作要 POST。** `/api/pick` 只收 `POST`，且 provider / model 经过校验后以固定参数交给 magpie CLI，从不经过 shell。
- **不接触 API key。** 插件不读取、不存储任何 API key；写操作走 magpie 自己的 CLI（`magpie provider models`），不直接改配置文件。
- **不直连外网。** 页面只加载服务自身来源的文件（CSP `script-src 'self'`）；厂商图标由服务代取并缓存，页面不直连 modeldial.com。
- **命令输出脱敏。** CLI 回显的内容会滤掉疑似 `authorization` / `api key` / `bearer` / `token` / `secret` 的片段并限长。

模型清单读自你本机的 magpie 网关与配置文件（只读）；评分来自 modeldial.com 的公开数据。

## 报告漏洞

发现安全问题请**不要**开公开 issue。请通过下面任一渠道私下报告：

- GitHub Security Advisory：<https://github.com/mokeyjay/magpie-plugin-modeldial/security/advisories/new>
- 或发邮件给仓库维护者（见 `package.json` 的 `author`）。

请附上复现步骤、影响范围与你的判断。收到后会尽快确认并修复，修复发布后再公开细节。