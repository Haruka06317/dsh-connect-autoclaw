# dsh-connect-autoclaw

DSH provider 插件：把 AutoClaw 桌面应用的已登录账号接成 DSH 模型路由，provider key 为 `autoclaw`。

## 模块系统

- **Host 侧是 ESM**（`"type": "module"`，入口 `index.js`，在包根目录不在 `lib/`），用 `export` / `import`。
- **Client 侧不是 ESM**。`client.js` 在**包根目录**（不在 `lib/` 或 `src/`），必须包在 `window.__ModuleLoader__.load({ id, factory: (require) => {...} })` 里，末尾 `exports.apply / exports.inject / exports.name`。
- 常量区分：`PACKAGE = 'dsh-connect-autoclaw'` 用作 **slot id**；`NS = 'autoclaw'` 只用作 **locale 命名空间**；`PROVIDER = 'autoclaw'` 是 provider key。三者不能混用。

## 文件职责

| 文件 | 职责 |
|---|---|
| `index.js` | 插件入口、三项 provider 注册与回滚、volatile 热更新订阅 |
| `src/runtime.js` | 主运行时、`captureCall` 调用快照 |
| `src/credential.js` | 凭据读取 |
| `src/stream.js` | SSE 流解析 |
| `src/messages.js` | 消息转换 |
| `src/persona.js` | 人格注入 |
| `src/adapter.js` | 上游 HTTP（模型目录、非流式补全）与错误翻译 |
| `src/provider.js` | DSH LlmAdapter：`prepareCall` 快照绑定、模型元数据、`LlmError` 转换 |
| `src/llm.js` | DSH 归因 UA token 与合并策略（从 `DSH_INSTALL_DIR` 解析 peer） |
| `src/llm-error.js` | AutoClaw 错误 → DSH `LlmError`（用宿主 `LLM_FAILURE_CODES`） |
| `src/dsh-peer.js` | `@deepseek-ai/dsh-llm` 的可控解析入口 |
| `src/login.js` | 内置登录：短信验证码 / 微信 OAuth / 令牌刷新（端点读自客户端） |
| `src/transport.js` / `src/wallet.js` / `src/settings.js` / `src/headers.js` / `src/cache.js` / `src/accounts.js` / `src/product.js` | 支撑模块 |
| `client.js` | 设置页（`settings.section`，order 32）：卡片 + 四 Tab（账户 / 积分 / 模型 / 偏好） |
| `docs/ARCHITECTURE.md` / `docs/VERIFICATION.md` | 架构与验收记录 |

## 设置页注册（硬约束）

`settings.section` 与 `settings.section.icon` **必须同 id**（用 `PACKAGE`）。

- 不要写能力探测（`ctx.slots.specOf` 之类）。`ctx.slots.inject()` 本身就是探测。
- 图标注册失败内层 try/catch，不拖垮页面。
- 样式只用 `var(--dsw-*)` CSS 变量，**不硬编码 hex**。
- 会话内的积分入口有两个座位、同一时刻只显示一个：`conversation.input.left`（id `autoclaw-credits`，**不要动**）与 `conversation.composer.dock`（id `autoclaw-credits-below`，order 2）；由设置 `creditsPosition`（`input`/`below`，默认 `input`）切换，`showComposerCredits=false` 时两处都隐藏。

## 组件依赖的真实 API

单测里用假 ctx 时必须补齐，否则渲染会崩：

- store 接口：`getSnapshot` / `subscribe` / `load` / `refresh` / `clearNotice` / `testModel` / `selectAccount` / `saveSettings` / `dispose`
- 组件用 `React.useSyncExternalStore`、`React.useId`、`ctx.locale.getSnapshot()`
- snapshot 字段：`account` / `settings` / `models` / `signedIn` / `wallet` / `walletError` / `lastFailure` / `canSave` / `refreshing` / `accounts` / `catalog` / `reason` / `lastFailover`

## locale 结构（与另两个插件不同）

`locale/zh.json` 与 `locale/en.json` 结构是 `{ meta: {...}, ui: {...} }`，`ui` 下是**带点的扁平键**（如 `"section.label"`）。当前各 105 个 ui 键，两边键集必须完全一致。

## 功能边界

保留：账号列表（脱敏账号 / 到期 / 可用 / 冷却）、优先账号选择、自动换号开关、积分与钱包（**未知余额显示破折号而非 0**）、积分位置切换（输入框 / 输入框下方）、添加账号入口（= 强制重扫本机登录态，登录动作本身在 AutoClaw 客户端完成）、模型目录来源与更新时间、逐模型开关、图片开关、上下文覆盖、刷新间隔 15–600s、保存反馈、逐模型测速按钮（确认对话框带费用提示与 `TEST_BUSY` 并发互斥，行内显示耗时回执）。

**不要编造**：签到、账号密钥导出。

内置登录已实现（短信验证码 + 微信 OAuth），但边界是：

- 登录凭据只在进程内持有，**不写入 AutoClaw 客户端自己的文件**。
- 端点必须来自客户端实测，不得凭猜补新端点。
- 验证码 SDK 挂在本插件卡片内部，**不往 `document.body` 追加节点**。

## 测试（`--test-isolation=none` 不能省）

```bash
node --test --test-isolation=none tests/*.test.mjs   # 262 项
node scripts/check.mjs
node scripts/probe-host.mjs                          # 真实宿主服务探针，10 项
```

测试文件：`unit` / `login` / `runtime` / `protocol-regression` / `client-contract` / `client-render` / `catalog-race` / `adapter-contract` / `integration-regression` / `stream-lifecycle` / `provider-contract` / `attribution` / `e2e-upstream`。

- `provider-contract`：模型发现的凭据/端点守卫与 `maxTokens` 封顶、三件注册的失败回滚、`defaultMaxTokens` 上限、`prepareCall` 快照隔离、volatile 配置热更新。
- `client-render`：自带钩子运行时**真正执行**每个已注册组件（含嵌套子组件），补掉「组件从未被调用」的盲区；它不是 DOM 渲染器，不验证视觉与 CSS。
- `attribution`：钉住「客户端 UA + DSH 归因 token」的合并策略，任一侧丢失即变红。
- `e2e-upstream`：起一个只监听 `127.0.0.1` 的假上游（`scripts/fake-upstream.mjs`），经**真实 HTTP + 真实 SSE** 验证目录/钱包/流式/拆帧工具调用/负向错误。假上游故意复刻真实上游的坑：带 `max_tokens` 回 406、`messages[0]` 必须是 persona、业务面与推理面用不同鉴权头。
- `scripts/probe-host.mjs`：把插件挂到**真实** `@deepseek-ai/dsh-llm` 服务上，验证三项注册可见、重复检测码正确、离线失败以结构化 AUTH 抵达宿主、dispose 后全部撤销。它用空临时目录，**不读真实凭据、不联网**。

### 隔离实跑（复跑方式）

```powershell
# 1) 假上游（只监听 loopback）
node scripts/fake-upstream.mjs --serve 18099 --any-token
# 2) 全新 DSH_HOME 里装本地包，把默认模型指到 autoclaw，再跑一次会话
$env:DSH_HOME='<临时目录>\home'; $env:AUTOCLAW_API_BASE='http://127.0.0.1:18099'
dsh plugin --profile headless add "file:<本目录绝对路径>"
dsh headless "read token.txt and answer with its content"
```

`AUTOCLAW_API_BASE` **只接受 loopback**（`127.0.0.1` / `localhost` / `[::1]`），其它地址一律忽略——它不是可配置上游，而是验证钩子；放开就等于给「把真实令牌发往任意服务器」留了口子。

## 不要做的事

- 不改 `package.json` 的 `main` / `exports` / `files`，除非同时更新 `cordis.patch.yml`。
- 不引入新依赖（运行时只依赖 `@deepseek-ai/schemastery`；`@deepseek-ai/dsh-llm` 是可选 peer，从宿主解析）。
- 不发真实付费模型请求，除非明确要求。状态读取、配置保存、元数据刷新不花钱。
- 不把 `docs/`、`scripts/`、`tests/` 放回 `files` 白名单。
- 不用 PowerShell 的 `Set-Content` / `-replace` 批量改这些中文文档：会按 GBK 误解码并不可逆损坏。
