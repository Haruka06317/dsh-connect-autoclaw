# dsh-connect-autoclaw

把本机 AutoClaw 已登录账号的模型接入 DeepSeek Harness。此版本在原版 0.1.0 协议实现上重做 Host 与 Client，并参考 dsh-connect-trae、dsh-connect-workbuddy、dsh-connect-qoder 的连接管理方式。

## 0.2.0 的能力

- 在「设置 → 模型」提供 AutoClaw 连接卡；插件详情页也可配置。
- 发现本机账号，显示脱敏账号、登录到期、失败与冷却状态；支持优先账号和自动选择。
- 区分业务令牌与推理令牌。全局推理缓存只关联到能确认同一身份的账号，避免串号。
- 可关闭自动换号。启用时，只在尚未输出且发生鉴权失败/模型限流时尝试其他本机可用账号；输出后不重放请求，测试按钮不换号。
- 模型目录优先使用远端，其次读取当前账号的本地快照，最后使用备用表；卡片和模型选择器共用一份目录。显示目录来源、更新时间与积分倍率。
- 支持逐模型启用、图片开关与上下文覆盖，以及 15–600 秒元数据刷新间隔。
- 按账号隔离积分缓存，显示钱包明细、更新时间、过时和失败状态；未知余额保留为未知。
- 积分入口位置可切换：输入框内徽章（默认）或输入框下方 dock 药丸，两处同一时刻只显示一个；只在选中 AutoClaw 模型时出现，可打开键盘可操作的详情对话框。
- 设置页提供「添加账号」入口：先在 AutoClaw 桌面应用登录新账号，点击后强制重扫本机登录态；插件不代做登录，也不写回客户端凭据。
- 模型表格每行右侧带「测速」按钮：确认对话框显示费用提示后发送一条真实消息，行内显示回复耗时；同一时刻只允许一个测试请求（`TEST_BUSY`）。
- 支持 DSH 0.2.2-rc.5 的原生工具结果、附件图片与文件引用；修复 SSE 分片、EOF、工具分片、取消、总超时和标准错误分类。
- HTTP 管理接口复用 DSH 连接鉴权。账号令牌不进入管理响应、配置或日志。配置通过 DSH ConfigEditor 保存，不修改 AutoClaw 文件。

## 安装与使用

1. 在 Windows 的 AutoClaw 桌面应用中登录一次。模型调用期间客户端可关闭，前提是登录态仍有效。
2. 在 DSH「插件 → 添加插件」选择本包目录，或选择本包的 npm `.tgz` 文件。
3. 已安装 0.1.0 时，使用同名包替换。以安装结果中的 `application` 和 `warnings` 为准；提示需要重启时，重启 DSH 后再验收新版。
4. 打开「设置 → 模型 → AutoClaw」，点击「刷新」。选择优先账号，按需调整模型与图片设置，点击「保存修改」。新增账号时先在 AutoClaw 客户端登录，再点「添加账号」重扫。
5. 在对话的模型选择器选择 AutoClaw 模型。模型行右侧的「测速」按钮经确认后会发送真实模型消息并消耗上游积分；普通状态读取、配置保存和元数据刷新不发送测试对话。

## 账号与配置

默认只读取 AutoClaw 自己保存的本机登录态：

- `%APPDATA%\AutoClaw-official\accounts\…\account-credentials.enc`
- `%APPDATA%\autoclaw\token-cache.json`

密文解密沿用原版的当前 Windows 用户 DPAPI + AES-GCM 流程。其他平台的系统钥匙串适配尚未实现。插件不自动修改、续期或写回客户端凭据；令牌过期后在 AutoClaw 登录，再点击重新扫描。

本地配置字段如下；`userDataDir` 和 `tokenCacheDataDir` 可通过插件配置指定专用数据目录。

| 字段 | 默认值 | 用途 |
|---|---|---|
| `selectedAccountKey` | 空字符串 | 空值自动选取，否则优先使用指定的本机账号 |
| `autoFailover` | `true` | 允许请求首输出前按规则尝试其他可用账号 |
| `showComposerCredits` | `true` | 会话内积分入口总开关 |
| `creditsPosition` | `input` | 积分入口位置：`input` 输入框内 / `below` 输入框下方 |
| `refreshIntervalSeconds` | `60` | 可见连接卡/积分入口的元数据刷新周期，范围 15–600 |
| `disabledModels` | `[]` | 隐藏的模型 ID |
| `imageDisabledModels` | `[]` | 关闭图片输入的模型 ID |
| `contextOverrides` | `{}` | 每模型的上下文上限，范围 8,192–2,097,152 |

上下文覆盖只调整 DSH 的预算，不会提升上游模型实际容量。上游目录未知、失效或回退时会明确标注；备用目录不代表每个账号都可调用这些模型。810001 按模型繁忙处理，不把它显示成余额耗尽。

## 管理工具与接口

Agent 工具 `autoclaw_manage` 和 UI 共用同一组操作：`status`、`refresh`、`select`、`settings`、`test`。`test` 仅应在用户明确要求真实模型测试时调用。

HTTP 接口统一在 `/api/autoclaw/` 下，要求通过当前 DSH 的连接鉴权；POST 必须为 JSON，请求体上限 64 KB。

| 方法 | 路径 | 参数 |
|---|---|---|
| GET | `status` | 无，返回脱敏快照 |
| POST | `refresh` | `{}`，重新扫描并刷新元数据 |
| POST | `accounts/select` | `{ "accountKey": "…" }` |
| POST | `settings` | `{ "settings": { "autoFailover": false } }` |
| POST | `test` | `{ "model": "当前目录中的模型 ID" }` |

## 开发与验收

Node.js 22.19+ 或 24+；本轮对接的 DSH 为 **0.2.2-rc.5**。

```powershell
npm install --ignore-scripts
npm run verify
npm pack --ignore-scripts
```

测试覆盖协议、账号隔离、目录刷新、配置保存、HTTP 鉴权和 UI 状态控制器，采用固定响应与 loopback 测试服务，不消耗上游积分。发布与实机验证证据见 `docs/VERIFICATION.md`。

上游未确认的签到、浏览器 OAuth、账号密钥导出、图片/视频生成接口未纳入此版本。日常模型请求仍依赖 AutoClaw 上游服务、账号权益和现有协议；离线回归通过不等于所有上游模型实测可用。

## 来源与许可

以 lehuaner/dsh-connect-autoclaw 0.1.0 的协议为基础；三个 dingminhua 连接器用于能力、结构和交互参考。许可与来源见 `LICENSE` 和 `THIRD_PARTY_NOTICES.md`。
