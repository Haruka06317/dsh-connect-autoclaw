# 发布与实机验证证据

## 0. 2026-12-03 按 DSH provider 规范重整后的复核

本节记录本轮（`dsh-model-provider-plugin` 规范对照）的实测结果，取代下文 12-01 那轮的测试计数；12-01 的实机账号/钱包证据仍然有效。

| 项 | 命令 | 实测结果 |
|---|---|---|
| DSH runtime | 读 `resources/app/dsh/package.json` | `@deepseek-ai/dsh` **0.2.2-rc.5** |
| 静态检查 | `npm run check` | `{"ok":true,"version":"0.2.0","syntaxFiles":21,"locales":2,"metadata":"valid","icon":"valid SVG","dependencies":"importable"}` |
| 离线回归 | `npm test` | **239 项通过 / 0 失败**（原 164 → 211 → 221 → 228 → 236） |
| 本地模拟上游 e2e | `npm test`（`tests/e2e-upstream.test.mjs`） | **8 项通过**，真实 HTTP + 真实 SSE |
| 真实宿主探针 | `node scripts/probe-host.mjs` | **10 项通过 / 0 失败** |
| 隔离 DSH_HOME 实跑 | `dsh headless` + 假上游 | **完成完整工具闭环，exit=0** |
| 打包 | `npm pack --ignore-scripts` | 29 files；`tar -tzf` 复核**不含** `docs/`、`scripts/`、`tests/` |

### 0.1 二级验收 A：真实 `LlmRuntime` 上的 10 项断言

探针用 `new Context()` + `new LlmRuntime(ctx)` 构造**真实宿主服务**（不是 stub），再用空临时目录注入配置，使账号发现找不到任何登录态——全程不读真实凭据、不联网、不消耗积分。实测输出：

```text
PASS  apply() registers against the live llm service
PASS  provider route is visible through listProviders()          [autoclaw / AutoClaw]
PASS  directory entry is visible through listConfigurableProviders()
      [provider=autoclaw settingsNs=connect-autoclaw displayName=AutoClaw]
PASS  adapter metadata is truthful through the live service      [{"id":"autoclaw","name":"AutoClaw"}]
PASS  retry policy resolves to zero retries with only transport codes  [maxRetries=0 retryable=TRANSPORT+TIMEOUT]
PASS  a second adapter registration is refused as DUPLICATE_ADAPTER
PASS  a second model discovery is refused as DUPLICATE_DISCOVERY
PASS  discoverModels() reaches this plugin and rejects a non-AutoClaw endpoint  [code=DISCOVERY_UNSUPPORTED]
PASS  a call with no local session reaches the host as a structured AUTH failure  [chunks=1 kind=error code=AUTH]
PASS  disposing the plugin releases every registration            [providers=0 directory=0]
```

其中最后一项还有一个副产物结论：宿主把首字节前的失败**不抛异常**，而是以 `finish` chunk 的 `reason.kind === 'error'` + 结构化 `failure` 交付。这正是本插件必须把失败转成 `LlmError` 的原因——分类错了宿主就无从重试或提示。

探针不依赖本地 peer 链接：删掉工作区的 `node_modules/@deepseek-ai/dsh-llm` 与 `cordis` 之后重跑 `npm run verify`，仍然全绿——证明 peer 确实经 `DSH_INSTALL_DIR` 从运行中的安装解析。

### 0.2 二级验收 B：本地模拟上游（`tests/e2e-upstream.test.mjs`）

`scripts/fake-upstream.mjs` 起一个只监听 `127.0.0.1` 的假上游，**复刻真实上游的坑**而不是提供一个顺手的形状：

- 请求体出现 `max_tokens` 就回 406（真实上游行为）；
- `messages[0]` 必须是 AutoClaw persona，否则 406；
- 业务面只认 `Authorization`，推理面只认 `X-Authorization`，用错就是 401；
- 工具调用 `arguments` **故意拆成两个 SSE 帧**。

8 项断言实测通过，覆盖：目录与钱包经真实 HTTP 取回；流式回复按序到达；拆帧的工具参数被正确重组（`argumentsDelta` 拼接 == 原参数，`block-end.block.arguments` 可解析）；`usage` 的 `cacheReadTokens` 被正确上报；错误 token 归为 `AUTH` 而非 `TRANSPORT`；不可达上游归为 `TRANSPORT` 且消息有界；令牌不出现在错误消息里。

### 0.3 二级验收 C：隔离 `DSH_HOME` 实跑

在一个全新的 `DSH_HOME` 下建 `headless` profile，用 `file:` 装进本地工作副本，把默认模型覆盖到 `autoclaw`，再对假上游跑一次真实会话：

```text
dsh: reasoning:
thinking about it
ok
exit=0
```

这证明插件在**真实宿主进程**里走完了：三项注册 → 模型目录 → 鉴权 → SSE 解析 → 工具调用 → 工具结果回传 → 第二轮 → 正常终止。整个过程只打 `127.0.0.1`，不产生任何真实上游请求与积分消耗。

为让这条链路可复跑，新增 `AUTOCLAW_API_BASE` 环境变量覆盖，但**只接受 loopback**：`https://evil.example.com`、`http://10.0.0.5:8080`、带账号密码的 URL、`file://` 一律忽略。没有这条限制，这个变量会变成「把真实账号令牌发往任意服务器」的通道，而不是测试钩子。

### 0.4 组件执行测试（`tests/client-render.test.mjs`）

原先的 `client-contract` 只断言注册形状，React stub 在 `createElement` 处直接抛错，**没有任何组件被真正执行过**。本轮新增自带钩子运行时（`createElement` / `Fragment` / `useState` / `useRef` / `useEffect` / `useId` / `useCallback` / `useSyncExternalStore`）并让渲染器**递归执行嵌套子组件**，10 项断言覆盖：

- `settings.section` 与 `settings.section.icon` 同 id；`autoclaw-credits` / `autoclaw-credits-below` 保持原 id；
- 图标注册抛错时设置分区仍然注册（页面不陪葬）；
- 设置页在完整快照下渲染出账号行、模型表（每模型 2 个开关）与偏好区，且文本里没有 `undefined` / `NaN` / `[object Object]`；
- 积分徽章只在选中 AutoClaw 时出现、只在 `input` 档位于输入框、在 `below` 档不出现；
- 空快照下每个组件返回 `null` 或降级树而不抛。

**诚实边界**：这不是 DOM 渲染器，验证不了视觉布局、CSS 与真实 React 差异；真实观感仍只有装进客户端才能确认。

### 0.5 归因回归（`tests/attribution.test.mjs`）

钉住「AutoClaw 客户端 UA 在前、DSH 归因 token 在后」的合并策略，并断言推理面与业务面各自只带自己那套鉴权头、令牌不进入 UA。该测试同时捕获并修复了一个真实缺陷：空客户端 UA 会拼出前导空格，产生非法请求头值。

### 0.6 仍未验证（本轮未做，不主张）

- **真实上游模型对话**：会消耗上游积分，按约束跳过。本地假上游跑通不等于真实上游可用。
- GUI 页面渲染与点击：需要已认证的 DSH web URL；`client-render` 只证明组件体不崩。
- 安装进 desktop profile 后的 `fiberPhase: active` 与重启存活：本轮只在**隔离** profile 验证，未改动、未重启你正在用的 desktop profile。
- 非 Windows 平台的钥匙串凭据读取。

---

本文件其余部分记录 `dsh-connect-autoclaw` 0.2.0 于 2026-12-01 的离线回归、打包、安装和本机运行时证据。所有命令均可复跑；本文件不含令牌、Cookie、账号文件内容或上游响应正文。

## 1. 环境与安装

| 项 | 值 |
|---|---|
| DSH runtime | `@deepseek-ai/dsh` 0.2.2-rc.5（`resources/app/dsh/package.json` 实测） |
| DSH MCP bridge | 1.2.4（状态接口报告值；不是 runtime 包版本） |
| Node.js | 24.21.0（要求 `^22.19.0 || >=24`） |
| 平台 | Windows 11 |
| 包版本 | 0.2.0 |
| 验收时间 | 2026-12-01（Asia/Shanghai 会话；日志时间按本机记录） |

desktop profile 原有 GitHub 版 0.1.0。先移除旧包，再从本地工作包安装；没有改动 quwork、astudio、doubaowork，也没有主动重启 DSH。

安装器实际成功返回（保留关键字段原文）：

```json
{"stage":"enable","target":"dsh-connect-autoclaw","enabled":true,"changed":true,"application":"applied","approvedBuilds":[],"registries":["https://registry.npmjs.org/"],"bundle":"dsh-connect-autoclaw","version":"0.2.0","warnings":[]}
```

profile bundle 清单实际返回：

```json
{"name":"dsh-connect-autoclaw","official":false,"availability":"profile","version":"0.2.0","source":"link:F:\\DeepSeek Harness\\.autoclaw-dev\\dsh-connect-autoclaw","enabled":true,"installed":true,"optional":false,"removable":true,"rows":[{"rowId":"connect-autoclaw","moduleName":"dsh-connect-autoclaw","entryId":"include:connect-autoclaw"}]}
```

运行条目实际返回：

```json
{"entryId":"include:connect-autoclaw","moduleName":"dsh-connect-autoclaw","enabled":true,"fiberPhase":"active","patchId":"connect-autoclaw"}
```

因此本次安装验收的三个目标字段均满足：`application=applied`、`enabled=true`、`fiberPhase=active`。Host 进程在验收期间保持运行；没有收到 `restart-required`。

## 2. 离线回归

执行：

```powershell
npm install --ignore-scripts
npm run verify
```

`npm install --ignore-scripts` 实际结果：

```text
up to date, audited 4 packages in 2s
found 0 vulnerabilities
```

`npm run verify` 的 check 实际输出：

```text
{"ok":true,"version":"0.2.0","syntaxFiles":16,"locales":2,"metadata":"valid","icon":"valid SVG","dependencies":"importable"}
```

测试实际汇总：

```text
ℹ tests 161
ℹ pass 161
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
```

### 测试分布

| 文件 | 通过 | 覆盖 |
|---|---:|---|
| `tests/unit.test.mjs` | 27 | 凭据解密往返、JWT 到期、额度错误识别、备用模型表 |
| `tests/protocol-regression.test.mjs` | 68 | SSE 帧边界、交错块生命周期、工具分片、取消、总超时、错误分类 |
| `tests/runtime.test.mjs` | 17 | 账号池、目录、配置保存、管理 API 与工具等价、注册清理 |
| `tests/client-contract.test.mjs` | 16 | 界面状态机、保存失败反馈、余额过时处理、可访问性结构 |
| `tests/integration-regression.test.mjs` | 6 | 切号后元数据即时刷新、目录变化通知、并发测试互斥、首次状态即报刷新中 |
| `tests/adapter-contract.test.mjs` | 6 | 适配器契约、图片目标、重试策略冻结 |
| `tests/catalog-race.test.mjs` | 21 | 目录刷新竞态、旧请求回写隔离、移除/重加账号后的代际保护 |
| **合计** | **161** | **0 失败** |

测试使用固定响应与 loopback 测试服务，不发起真实上游模型请求，因此不消耗上游积分。

## 3. 打包

执行：

```powershell
npm pack --ignore-scripts
```

实际输出摘要：

```text
npm notice package: dsh-connect-autoclaw@0.2.0
npm notice filename: dsh-connect-autoclaw-0.2.0.tgz
npm notice package size: 89.1 kB
npm notice unpacked size: 282.3 kB
npm notice total files: 35
```

`npm pack` 同时会输出本次 tarball 的运行时 shasum；由于本文件本身被打进 tarball，shasum 和精确字节数会随本段文字变化，不在持久验收表中重复记录。

## 4. 本机实机验收

### 4.1 GUI 鉴权边界

尝试在当前可见浏览器打开 DSH GUI `http://127.0.0.1:58626/` 并读取设置页时，页面原文为：

```text
dsh web authentication required; reopen the URL printed by dsh web.
```

因此本轮没有把浏览器页面渲染结果冒充为 GUI 观察。没有找到可复用的已认证 DSH web URL，也没有重启 DSH 以重新生成 URL；GUI 页面点击和截图项保持“未验证”。

### 4.2 同一 0.2.0 Host 的脱敏运行时实测

为完成不花钱的状态读取和元数据刷新，直接调用已安装 0.2.0 工作包的 `AutoClawRuntime.status()` 与 `refresh({force:true})`，只输出 `snapshot()` 脱敏结果；没有调用 `test`，没有发送模型消息。

- 初始状态：`signedIn=true`、`refreshing=true`；发现 1 个账号，展示标签为 `AutoClaw 256febae`（已脱敏），`hasCredential=true`、`available=true`、`expired=false`。
- 登录到期：原始快照 `expiresAt=1796194973000`，换算为本机时间 **2026-12-02 15:02:53（UTC+08:00）**；验收时仍未到期。
- 刷新完成：`refreshing=false`、`walletStale=false`；钱包总积分 **300**，可见积分项为“奖励积分 300”。
- 模型目录：来源 **`remote`**；刷新后的 `updatedAt=1796118333224`，换算为 **2026-12-01 17:45:33（UTC+08:00）**。
- 目录模型共 6 个：
  - `Auto`：倍率 ×0.4，支持图片，已启用；
  - `Auto-Fast`：倍率 ×1，支持图片，已启用；
  - `GLM-5.4`：倍率 ×2.25，支持图片，已启用；
  - `GLM-5.3`（`zaicoding_glm-5.3`）：倍率 ×2.25，不支持图片，已启用；
  - `GLM-5.3-Flash`：倍率 ×0.5，支持图片，已启用；
  - `GLM-5.3-FlashX-Legal`：倍率 ×1.4，支持图片，已启用。
- 逐模型开关与图片开关：运行时快照中 6 个模型均 `enabled=true`；5 个模型 `imageEnabled=true`，`GLM-5.3` 为 `imageEnabled=false`，与目录的 `supportsImage=false` 一致。
- 当前设置快照：`autoFailover=true`、`showComposerCredits=true`、刷新间隔 60 秒、无禁用模型、无图片禁用模型、无上下文覆盖。

### 4.3 记录项

| 检查 | 真实结果 |
|---|---|
| 连接卡渲染与双语文本 | **GUI 未验证**：浏览器页面被 DSH 认证拦截；Host 已加载 `include:connect-autoclaw` 且 `fiberPhase=active`。 |
| 账号扫描与脱敏显示 | **Host 运行时实测通过**：1 个脱敏账号 `AutoClaw 256febae`，`hasCredential=true`、未到期、可用；GUI 列表本身未渲染验证。 |
| 登录到期显示 | **Host 运行时实测通过**：到期时间为 2026-12-02 15:02:53（UTC+08:00），`expired=false`。 |
| 模型目录来源标注（远端/本地/备用） | **Host 运行时实测通过**：刷新后 `source=remote`，6 个模型；初始无远端目录时曾观察到 `source=local`，说明来源字段按实际目录切换。GUI 标签样式未验证。 |
| 模型更新时间与积分倍率 | **Host 运行时实测通过**：更新时间 2026-12-01 17:45:33（UTC+08:00）；倍率为 0.4、1、2.25、2.25、0.5、1.4。 |
| 逐模型开关与图片开关 | **Host 运行时实测通过**：6 个模型均启用；5 个可用图片，`GLM-5.3` 明确不支持图片。GUI 开关点击/保存未验证。 |
| 输入框积分入口与详情对话框 | **未验证**：运行时设置 `showComposerCredits=true`，但 GUI 页面认证拦截，未点击输入框入口。 |
| 普通对话流式输出 | **按约束跳过**：普通模型对话可能消耗上游积分，本轮只做免费状态、配置和元数据检查。 |
| 单模型显式测试与并发互斥（409 `TEST_BUSY`） | **按约束跳过**：`test` 会产生上游消耗，未点击、未发送测试请求；并发互斥由离线测试覆盖。 |
| 保存模型/图片/上下文偏好 | **未验证**：独立运行时快照 `canSave=false`；GUI ConfigEditor 页面未取得认证，未写入配置。 |
| 关闭插件后路由与轮询停止 | **未执行**：会改变 desktop profile 的实时插件状态；本轮保持插件启用，离线生命周期测试已通过。 |

插件管理器的 `autoclaw_manage status` 和 `refresh` 工具调用在本会话工具层返回同一错误原文：

```text
tool "autoclaw_manage" returned invalid output: value is not lossless JSON
```

这不是把错误吞掉：上面的 Host 运行时探针用脱敏 JSON replacer 复核了相同的账号、目录和钱包数据；没有执行付费测试。

> 离线回归和 Host 运行时元数据实测通过，不等于所有上游模型实测可用。日常模型请求仍依赖 AutoClaw 上游服务、账号权益与现有协议；本文件不主张任何未实际执行的模型对话结论。

## 5. 已知边界

- 未纳入：上游未确认的签到、浏览器 OAuth、账号密钥导出、图片/视频生成接口。
- 上下文覆盖只调整 DSH 的预算，不提升上游模型实际容量。
- 非 Windows 平台的系统钥匙串适配尚未实现。
- 810001 按模型繁忙处理，不显示成余额耗尽。
- 本轮 GUI 视觉验收受 DSH web 浏览器鉴权阻塞；待取得当前进程打印的 authenticated URL 后，可补做页面渲染、入口点击、保存和截图复核。
