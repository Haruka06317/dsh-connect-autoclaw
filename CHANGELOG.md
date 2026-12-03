# 更新日志

## 未发布（0.2.0 工作副本）

- 新增积分显示位置切换：输入框内徽章（默认）或输入框下方 dock 药丸（`creditsPosition`，`input`/`below`），两处互斥显示，`showComposerCredits` 仍是总开关。
- 设置页新增「添加账号」入口：提示先在 AutoClaw 客户端登录，点击后强制重扫本机登录态；不引入签到/OAuth/密钥导出。
- 模型表格逐行右侧新增「测速」按钮：原生确认对话框展示费用提示（倍率未知时明示），确认后发送单模型真实测试，行内显示耗时回执，对话框内展示回复；沿用 `TEST_BUSY` 并发互斥。移除独立的「测试单个模型」区块。
- UI 精简：去掉页面重复描述、账号错误重复列表、扫描时间/刷新间隔冗余读数、模型 ID 副行与逐行上下文默认值提示；积分明细折叠收纳；整体间距与控件密度收紧，样式仍全部使用 `--dsw-*` 变量。
- locale ui 键 99 → 105（zh/en 同步）；离线回归 161 → 164 项。

### 按 DSH provider 规范重整 Host 契约

- 补 `registerModelDiscovery`，模型发现只接受「一次性草稿凭据 + 固定 AutoClaw 端点」，不用存档凭据、不写设置；`maxTokens` 在发现结果里封顶 32768。
- 三项注册（Adapter / Directory / Discovery）放进同一 try，任一步失败按逆序释放已拿到的 handle；释放改走 `ctx.effect(() => () => …)`。
- `prepareCall` 快照冻结：模型元数据、账号池、换号开关与目录代次在一次调用内绑定，配置在 prepare 与 dispatch 之间变化不会被拆成两半。
- `Config` 改 `.volatile()` 并接 `loader/volatile-update`：改设置只重建目录，不重挂插件；改本机数据目录会清空扫描与目录缓存并重新扫描。
- `defaultMaxTokens` 自己封顶（32768，且不越过「窗口 − 65536」的压缩余量），不再把上游 393216 直接当默认输出。
- 失败统一转成宿主 `LlmError`（用宿主导出的 `LLM_FAILURE_CODES` 判定内置码，自定义码走 `fromFailure`）。
- 出站请求的 `User-Agent` 改为「AutoClaw 客户端 UA + DSH 归因 token」多产品格式（RFC 9110），归因 token 取自宿主 `userAgent()`。
- 目录语义改回 DSH 的「建议」：目录外的模型仍可路由，只按显式关闭项拒绝；目录内的模型才声明图片/窗口能力。
- 目录接口不再回显上游错误正文（避免令牌进入错误消息），并支持注入 fetcher 以便本地模拟网关验收。
- 配置 schema 加边界：模型 ID 数组 ≤200 条、上下文覆盖 ≤200 项。
- `files` 白名单移除 `docs/`、`scripts/`、`tests/`；补 `dsh-client-locale` 注入顺序与 `@deepseek-ai/dsh-llm` 可选 peer。
- 修复空客户端 UA 会拼出前导空格、产生非法请求头值的缺陷（由新增归因测试捕获）。
- 新增 `provider-contract` 回归；离线回归 164 → 211 项。
- 新增 `tests/client-render.test.mjs`：自带钩子运行时递归执行所有已注册组件（含嵌套子组件），补掉「组件从未被调用」的盲区；离线回归 211 → 221 项。
- 新增 `tests/attribution.test.mjs`：钉住「客户端 UA + DSH 归因 token」的合并策略；离线回归 221 → 239 项。
- 新增 `scripts/fake-upstream.mjs` 与 `tests/e2e-upstream.test.mjs`：只监听 loopback 的假上游，经**真实 HTTP + 真实 SSE** 验证目录、钱包、流式、拆帧工具调用重组与负向错误；离线回归 228 → 239 项。
- 新增 `AUTOCLAW_API_BASE` 端点覆盖，**只接受 loopback**，用于本地模拟上游验收；非 loopback 值一律忽略，避免变成令牌外泄通道。
- 新增 `scripts/probe-host.mjs` 二级验收：把插件挂到真实 `@deepseek-ai/dsh-llm` 服务上，验证三项注册可见、`DUPLICATE_ADAPTER` / `DUPLICATE_DISCOVERY` 码正确、离线失败以结构化 `AUTH` 抵达宿主、dispose 后全部撤销；`npm run verify` 现在串起 check → 239 项测试 → 10 项宿主探针。
- 隔离 `DSH_HOME` 实跑通过：全新 headless profile 装本地包、默认模型指向 autoclaw、对假上游跑完一次真实会话（工具调用 → 工具结果 → 第二轮 → 正常终止，exit=0）。

### 内置登录与设置页重设计

**登录（新能力）**

端点全部读自已安装的 AutoClaw 客户端 `dist/main.cjs`，不是推测：

| 用途 | 端点 |
|---|---|
| 验证码开关 | `POST /userapi/v1/agent-send-code-captcha-config` |
| 发短信 | `POST /userapi/v1/agent-send-code` |
| 验证码登录 | `POST /userapi/v1/agent-login` |
| 微信 OAuth 地址 | `POST /userapi/overseasv1/zai-oauth-url` |
| 微信换取凭据 | `POST /userapi/overseasv1/zai-oauth-login` |
| 刷新令牌 | `POST /userapi/v1/refresh`，400002 时回落 `agent-refresh` |

- 验证码当前**强制开启**（只读探测实测 `enabled:true`，`captcha_supplier:aliyun`），因此短信与微信两条路径都先取 `ali_captcha_verify_param`。
- 验证码 SDK 从阿里云 CDN 按需加载，挂在**本插件卡片内部**，不往 `document.body` 追加节点。
- 登录得到的凭据只在进程内持有，**不写入 AutoClaw 客户端自己的文件**——那些文件属于桌面端，插件改写会在客户端下次更新时毁掉真实会话。
- 未登录/过期时的提示与「添加账号」重扫入口保留。

**设置页重设计**

- 去掉所有 `details`/`summary` 折叠：账号列表与模型表都改为平铺，一眼看全。
- 风格改为「安静精密」：单卡片单边框、层级靠字重与间距、分隔用发丝线而非容器、数字统一 tabular。
- 新增挂载点与焦点环、选区配色，主题变量全覆盖。
- 组件测试补 3 项（平铺无折叠、登录入口存在、模型表不折叠）。

**验收**：262 项离线测试 / 0 失败，10 项宿主探针 / 0 失败，impeccable 机械检测返回空。

- 由「单页平铺 + `details` 折叠」改为**卡片 + 四 Tab**：账户 / 积分 / 模型 / 偏好。卡片头部承载标题、描述、连接状态与刷新按钮；正文是 Tab 条 + 面板。
- 新增独立「积分」Tab：大字余额、更新时间、逐钱包明细、过期提示、上次失败与上次换号。数据全部来自既有 snapshot 字段（`wallet` / `walletStale` / `walletUpdatedAt` / `walletError` / `lastFailure` / `lastFailover`），**没有新增后端字段**。
- 过时余额按既有规则隐藏为破折号，不把缓存值当作当前余额展示。
- Tab 面板保持挂载（`hidden`），切换 Tab 不会丢掉「偏好」页里未保存的草稿；Tab 支持左右方向键切换，`role=tab` / `role=tabpanel` / `aria-selected` / `aria-controls` 齐备。
- 样式对齐参考插件：卡片边框用 `--dsw-alias-settings-card-stroke` / `-fill`，Tab 选中态用 `--dsw-alias-button-primary-fill`，全部为 `--dsw-*` 主题变量，无硬编码颜色。
- 顺带修掉一处真实缺陷：`snapshot` 为空时直接读 `snapshot.canSave` 会抛 `Cannot read properties of null`。
- 新增 3 项组件测试（卡片与 Tab 结构、积分面板内容、过时余额不冒充当前值）；离线回归 236 → 239 项。

## 0.2.0 — 2026-12-01

- 重做 AutoClaw 连接卡和双语资源，增加账号、模型、图片输入、上下文与刷新偏好管理。
- 新增本机账号池及首输出前的鉴权/限流换号；隔离账号的积分、目录和错误状态。
- 修复推理令牌缓存未接线，原生工具结果、附件图片与文件引用序列化。
- 修复 SSE 帧边界、交错块生命周期、工具分片、取消、总超时和结构化错误。
- 新增当前 DSH 鉴权保护的管理 API，以及共用操作的 autoclaw_manage 工具。
- 新增模型目录变化通知、配置保存结果反馈、单模型显式测试和并发测试互斥。
- 补齐图标、locale、许可、来源、发布检查及离线回归测试。

本版未增加尚无已验证 AutoClaw 请求契约的签到或 OAuth 流程。
