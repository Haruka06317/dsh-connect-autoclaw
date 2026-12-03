# AutoClaw 0.2.0 对齐与实现说明

## 参考范围

本轮于 2026-12-01 读取四个仓库快照：

- lehuaner/dsh-connect-autoclaw：原版 0.1.0，保留已有 AutoClaw 协议、persona、DPAPI/AES 解密和模型/钱包接口。
- dingminhua/dsh-connect-trae：参考账号、目录、模型测试、用量和设置入口的职责划分。
- dingminhua/dsh-connect-workbuddy：参考逐模型图片开关、模型目录降级、账号池和积分卡片。
- dingminhua/dsh-connect-qoder：参考按模型的失败冷却、首输出前换号、只读积分和设置反馈。

未修改三个参考项目或 DSH 安装源码，也未将参考项目的专属上游接口移植成未经验证的 AutoClaw 功能。

## 文件职责

| 文件 | 职责 |
|---|---|
| `index.js` | Cordis 注册、三项 provider 注册与回滚、volatile 热更新订阅、鉴权 HTTP 路由、共用管理工具和清理 |
| `src/runtime.js` | 账号选择、元数据刷新、目录一致性、`captureCall` 调用快照、配置持久化、失败切换与单模型测试 |
| `src/provider.js` | DSH LlmAdapter 合同、`prepareCall` 快照绑定、模型能力与原生附件投影、`LlmError` 转换 |
| `src/llm.js` | 从宿主解析归因头与 UA token |
| `src/llm-error.js` | AutoClaw 失败 → 宿主 `LlmError`（内置码用宿主 `LLM_FAILURE_CODES`，自定义码走 `fromFailure`） |
| `src/dsh-peer.js` | `@deepseek-ai/dsh-llm` 解析：先包内、再 `DSH_INSTALL_DIR` |
| `src/settings.js` | volatile Config schema、参数校验和脱敏 |
| `src/accounts.js` | 本机两类凭据的身份匹配，避免把全局推理缓存套到别的账号 |
| `src/credential.js` | 只读本机凭据与指定账号模型快照 |
| `src/cache.js` / `src/wallet.js` | 按令牌身份隔离的缓存、单飞、错误退避与钱包解析 |
| `src/messages.js` | 原生/兼容消息、工具结果、图片和文件引用的转换 |
| `src/stream.js` / `src/transport.js` | SSE、工具流、取消、总预算、清理与标准错误 |
| `src/adapter.js` | 上游 HTTP：模型目录与非流式补全（支持注入 fetcher） |
| `client.js` | 原生模块 factory、共享状态控制器、模型连接卡、互斥的双座位积分入口（输入框 / 输入框下方）与逐模型测速 |
| `locale/` / `icon.svg` | 中英文元数据与界面资源、原创连接器图标 |

## 状态与失败原则

1. 钱包按凭据身份分区；目录按账号保存。目录取值顺序为远端、本账号本地快照、备用表，来源与错误一起返回。
2. 已确认的目录变化通过 `llm/models-updated(provider)` 通知模型选择器；不靠用户再切一次模型触发更新。
3. 首输出前才允许鉴权或模型限流换号；同一请求出现输出后，其错误直接返回，避免重复执行工具或重复消耗。
4. 810001 属模型繁忙状态；不写成余额耗尽，也不把整账号所有模型永久停用。
5. 真实模型测试必须是显式操作：模型行「测速」按钮先弹原生确认对话框（含费用提示），确认后才绑定所选账号和模型发送；互斥并有总超时；状态、刷新和保存不调用推理。「添加账号」只是强制重扫本机登录态，登录动作在 AutoClaw 客户端完成。
6. 所有对外快照和失败信息均脱敏。插件配置只保存偏好，不保存令牌；账号数据仍由 AutoClaw 自身管理。
7. 模块卸载撤销 provider、管理工具和 HTTP 注册，取消插件拥有的请求；组件无订阅者时停止轮询。
8. 一次模型调用在 `prepareCall` 冻结「模型元数据 + 账号池 + 换号开关 + 目录代次」，配置在 prepare 与 dispatch 之间变化不会把一次请求拆成两半。
9. 目录在 DSH 语义里是**建议**而非白名单：目录外的模型仍可路由（不虚构能力声明），只有显式关闭项与不可用账号会拒绝。
10. 三项注册（adapter / directory / discovery）是一个事务：顺序固定，任一步失败逆序释放已拿到的 handle。
11. 配置是 `.volatile()`；热更新走 `loader/volatile-update` 重建目录而不重挂插件，改本机数据目录会清空扫描与目录缓存并重扫。

## 特意保留的边界

AutoClaw 上游签到、OAuth、图片/视频生成和跨设备账号导出没有在此轮获得完整且已验证的请求契约，因此本版没有对应按钮或虚构结果。上下文覆盖只改变本地预算；在线模型可用性、费率与账号权益以实际服务端为准。

ws 路线说明：AutoClaw 的对话面是私有签名协议（`x-auth-appid` / `x-auth-sign` / `X-Authorization`，且 `messages[0]` 必须是固定 persona、限长只能用 `max_completion_tokens`），不是 OpenAI 兼容方言，因此走手写 adapter 而非委托 `PiAiAdapter`。这是「上游无现成方言」的判据结果，不是偏好。
