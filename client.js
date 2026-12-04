/** AutoClaw browser half. Native lazy factory; only React is a runtime import.
 * Surface/API contracts: installed DSH 0.2.2-rc.5 and ../CONTRACT.md.
 * The apply context owns one shared status store, all requests and polling.
 */
window.__ModuleLoader__.load({
  id: 'dsh-connect-autoclaw',
  factory(require) {
    'use strict'
    const React = require('react')
    const h = React.createElement
    const NS = 'autoclaw'
    const PACKAGE = 'dsh-connect-autoclaw'
    const PROVIDER = 'autoclaw'
    const API = '/api/autoclaw'
    // Generated from locale/{en,zh}.json ui; regression tests enforce equality.
    const COPY = /* @autoclaw-locales */ {
  "en": {
    "title": "AutoClaw",
    "section.label": "AutoClaw",
    "description": "Use accounts already signed in to the AutoClaw desktop app.",
    "connection.connected": "Connected",
    "connection.signedOut": "Sign-in required",
    "connection.expired": "Sign-in expired",
    "connection.unavailable": "Connection unavailable",
    "connection.reason": "Connection status: {reason}",
    "connection.loginHint": "Sign in or renew your session in AutoClaw, then rescan here.",
    "connection.stale": "This snapshot is out of date. Refresh to verify the connection and credits.",
    "connection.lastFailure": "Last request failed · {model}: {message}",
    "connection.failover": "Account switched from {from} to {to}: {reason}",
    "loading": "Reading connection…",
    "refresh": "Refresh",
    "refreshing": "Refreshing…",
    "retry": "Retry",
    "close": "Close",
    "account.label": "Account",
    "account.automatic": "Automatic account selection",
    "account.none": "No local accounts found",
    "account.available": "Available",
    "account.expired": "Expired",
    "account.noCredential": "Sign-in missing",
    "account.cooldown": "Cooling down until {time}",
    "account.unavailable": "Unavailable",
    "account.selected": "Preferred",
    "account.active": "In use",
    "account.expires": "Sign-in expires {time}",
    "account.list": "Account details ({count})",
    "account.selecting": "Switching account…",
    "account.error": "{account}: {error}",
    "account.add": "Add account",
    "account.adding": "Scanning…",
    "account.addHint": "Sign in to the new account in the AutoClaw desktop app first, then click Add account to rescan local sign-ins.",
    "credits.title": "Credits",
    "credits.total": "Available credits",
    "credits.unknown": "No current balance available",
    "credits.stale": "Cached credits are out of date; refresh for a current balance.",
    "credits.error": "Credit refresh failed: {error}",
    "credits.empty": "No wallet details available",
    "credits.subscription": "Subscription active",
    "credits.updated": "Updated {time}",
    "credits.badge": "Credits {credits}",
    "credits.open": "AutoClaw credits and account details",
    "credits.settingsHint": "Manage accounts and models in Settings → AutoClaw.",
    "catalog.label": "Model catalog",
    "catalog.remote": "Live catalog",
    "catalog.local": "Local catalog",
    "catalog.fallback": "Fallback catalog",
    "catalog.updated": "Catalog updated {time}",
    "catalog.error": "Catalog refresh failed: {error}",
    "models.title": "Models ({count})",
    "models.name": "Model",
    "models.enabled": "Enabled",
    "models.images": "Images",
    "models.context": "Context limit",
    "models.test": "Speed test",
    "models.enableLabel": "Enable {model}",
    "models.imageLabel": "Allow images for {model}",
    "models.contextLabel": "Context limit for {model}",
    "models.contextDefault": "Default: {tokens}",
    "models.contextUnknown": "Use provider default",
    "models.contextHelp": "Leave blank for the provider default. Overrides: 8,192–2,097,152 tokens.",
    "models.noImages": "Not supported",
    "models.cost": "Credit factor ×{factor}",
    "models.reasoning": "Reasoning",
    "models.empty": "No models available. Rescan to reload the catalog.",
    "settings.title": "Connection preferences",
    "settings.autoFailover": "Switch to another available account after an account failure",
    "settings.composerCredits": "Show AutoClaw credits",
    "settings.creditsPosition": "Credits position",
    "settings.creditsPosition.input": "In the input bar",
    "settings.creditsPosition.below": "Below the input bar",
    "settings.refreshInterval": "Refresh interval (seconds)",
    "settings.refreshHelp": "15–600 seconds; refreshes metadata without sending model messages.",
    "settings.readOnly": "Configuration is read-only in this connection.",
    "save": "Save changes",
    "saving": "Saving…",
    "reset": "Discard changes",
    "unsaved": "Unsaved changes",
    "saved": "Changes saved.",
    "refreshed": "Accounts, catalog and credits refreshed.",
    "refreshPending": "Accounts rescanned. Catalog and credits are still refreshing.",
    "accountChanged": "Account preference saved.",
    "error.request": "Request failed: {error}",
    "error.save": "Save failed: {error}",
    "error.select": "Account switch failed: {error}",
    "error.refresh": "Refresh failed: {error}",
    "error.timeout": "The request timed out. Retry to check the latest state.",
    "error.invalidResponse": "The host returned an invalid connection snapshot.",
    "error.interval": "Enter a whole refresh interval between 15 and 600 seconds.",
    "error.context": "{model}: enter a whole context limit between 8,192 and 2,097,152, or leave it blank.",
    "test.confirmTitle": "Speed test {model}",
    "test.costNote": "Sends one real message to {model} and consumes AutoClaw credits (factor ×{factor}); the reply latency is the speed result.",
    "test.costUnknown": "This model’s credit factor is unknown; the test still consumes a small amount of credits.",
    "test.savedModels": "Save or discard your changes before testing.",
    "test.confirm": "Send paid test",
    "test.cancel": "Cancel",
    "test.run": "Speed test",
    "test.busy": "Another speed test is running",
    "test.running": "Testing…",
    "test.success": "{model} responded in {latency} ms · {time}",
    "test.failed": "{model} test failed: {error}",
    "test.reply": "Model reply",
    "test.latency": "{latency} ms",
    "login.open": "Sign in",
    "login.title": "Sign in to AutoClaw",
    "login.cancel": "Cancel",
    "login.tabSms": "Phone",
    "login.tabWechat": "WeChat",
    "login.phone": "Phone number",
    "login.code": "Code",
    "login.sendCode": "Send code",
    "login.resend": "Resend",
    "login.captcha": "Verification",
    "login.captchaSolve": "Complete verification",
    "login.captchaReady": "Verified",
    "login.submit": "Sign in",
    "login.working": "Signing in…",
    "login.signOut": "Sign out",
    "login.wechatHint": "Open the link below, scan it in WeChat and confirm, then refresh here.",
    "login.startWechat": "Get WeChat link",
    "login.openWechat": "Open authorisation page",
    "login.checkAgain": "Done, refresh",
    "loginDone": "Signed in",
    "link.account": "Account",
    "link.gateway": "Gateway",
    "link.models": "Models"
  },
  "zh": {
    "title": "AutoClaw",
    "section.label": "AutoClaw",
    "description": "使用已在 AutoClaw 桌面应用登录的账号。",
    "connection.connected": "已连接",
    "connection.signedOut": "待登录",
    "connection.expired": "登录已到期",
    "connection.unavailable": "连接异常",
    "connection.reason": "连接状态：{reason}",
    "connection.loginHint": "请在 AutoClaw 中登录或续期，再回到这里重新扫描。",
    "connection.stale": "当前快照已失效，请刷新以确认连接和积分。",
    "connection.lastFailure": "最近请求失败 · {model}：{message}",
    "connection.failover": "账号由 {from} 切换为 {to}：{reason}",
    "loading": "正在读取连接…",
    "refresh": "刷新",
    "refreshing": "刷新中…",
    "retry": "重试",
    "close": "关闭",
    "account.label": "账号",
    "account.automatic": "自动选择账号",
    "account.none": "未发现本机账号",
    "account.available": "可用",
    "account.expired": "已到期",
    "account.noCredential": "未登录",
    "account.cooldown": "冷却至 {time}",
    "account.unavailable": "暂不可用",
    "account.selected": "优先账号",
    "account.active": "正在使用",
    "account.expires": "登录到期：{time}",
    "account.list": "账号详情（{count}）",
    "account.selecting": "正在切换账号…",
    "account.error": "{account}：{error}",
    "account.add": "添加账号",
    "account.adding": "正在扫描…",
    "account.addHint": "先在 AutoClaw 桌面应用登录新账号，再点「添加账号」重新扫描本机登录态。",
    "credits.title": "积分",
    "credits.total": "可用积分",
    "credits.unknown": "暂无当前余额",
    "credits.stale": "积分缓存已过时，刷新后可查看当前余额。",
    "credits.error": "积分刷新失败：{error}",
    "credits.empty": "暂无钱包明细",
    "credits.subscription": "订阅有效",
    "credits.updated": "更新：{time}",
    "credits.badge": "积分 {credits}",
    "credits.open": "AutoClaw 积分与账号详情",
    "credits.settingsHint": "账号与模型管理位于「设置 → AutoClaw」。",
    "catalog.label": "模型目录",
    "catalog.remote": "实时目录",
    "catalog.local": "本地目录",
    "catalog.fallback": "回退目录",
    "catalog.updated": "目录更新：{time}",
    "catalog.error": "目录刷新失败：{error}",
    "models.title": "模型（{count}）",
    "models.name": "模型",
    "models.enabled": "启用",
    "models.images": "图片",
    "models.context": "上下文上限",
    "models.test": "测速",
    "models.enableLabel": "启用 {model}",
    "models.imageLabel": "允许 {model} 接收图片",
    "models.contextLabel": "{model} 的上下文上限",
    "models.contextDefault": "默认：{tokens}",
    "models.contextUnknown": "使用提供方默认值",
    "models.contextHelp": "留空使用提供方默认值；可覆盖为 8,192–2,097,152 tokens。",
    "models.noImages": "不支持",
    "models.cost": "积分倍率 ×{factor}",
    "models.reasoning": "推理",
    "models.empty": "暂无可用模型，请重新扫描以加载目录。",
    "settings.title": "连接偏好",
    "settings.autoFailover": "账号请求失败后切换到其他可用账号",
    "settings.composerCredits": "显示 AutoClaw 积分",
    "settings.creditsPosition": "积分显示位置",
    "settings.creditsPosition.input": "输入框",
    "settings.creditsPosition.below": "输入框下方",
    "settings.refreshInterval": "刷新间隔（秒）",
    "settings.refreshHelp": "15–600 秒；只刷新元数据，不发送模型消息。",
    "settings.readOnly": "当前连接中的配置为只读。",
    "save": "保存修改",
    "saving": "正在保存…",
    "reset": "放弃修改",
    "unsaved": "有未保存的修改",
    "saved": "修改已保存。",
    "refreshed": "账号、模型目录和积分已刷新。",
    "refreshPending": "账号已重新扫描，模型目录和积分仍在刷新。",
    "accountChanged": "账号偏好已保存。",
    "error.request": "请求失败：{error}",
    "error.save": "保存失败：{error}",
    "error.select": "账号切换失败：{error}",
    "error.refresh": "刷新失败：{error}",
    "error.timeout": "请求已超时，请重试以确认最新状态。",
    "error.invalidResponse": "Host 返回的连接快照格式异常。",
    "error.interval": "请输入 15 至 600 秒之间的整数刷新间隔。",
    "error.context": "{model}：请输入 8,192 至 2,097,152 之间的整数上下文上限，或留空。",
    "test.confirmTitle": "测速 {model}",
    "test.costNote": "将向 {model} 发送一条真实消息并消耗 AutoClaw 积分（倍率 ×{factor}），回复耗时即测速结果。",
    "test.costUnknown": "该模型的积分倍率未知，仍会消耗少量积分。",
    "test.savedModels": "请先保存或放弃修改，再进行测速。",
    "test.confirm": "发送付费测速",
    "test.cancel": "取消",
    "test.run": "测速",
    "test.busy": "已有测速进行中",
    "test.running": "测速中…",
    "test.success": "{model} 已回复，耗时 {latency} ms · {time}",
    "test.failed": "{model} 测试失败：{error}",
    "test.reply": "模型回复",
    "test.latency": "{latency} ms",
    "login.open": "登录账号",
    "login.title": "登录 AutoClaw 账号",
    "login.cancel": "取消",
    "login.tabSms": "手机号",
    "login.tabWechat": "微信扫码",
    "login.phone": "手机号",
    "login.code": "验证码",
    "login.sendCode": "发送验证码",
    "login.resend": "重新发送",
    "login.captcha": "安全验证",
    "login.captchaSolve": "完成验证",
    "login.captchaReady": "已验证",
    "login.submit": "登录",
    "login.working": "登录中…",
    "login.signOut": "退出",
    "login.wechatHint": "点击下方按钮后，在浏览器里用微信扫码并确认，然后回到这里刷新。",
    "login.startWechat": "获取微信登录链接",
    "login.openWechat": "打开微信授权页",
    "login.checkAgain": "我已完成，刷新",
    "loginDone": "登录成功",
    "link.account": "账号",
    "link.gateway": "网关",
    "link.models": "模型"
  }
}

    const CSS = `
      .ac-page { box-sizing: border-box; width: 100%; max-width: 980px; margin: 0 auto; padding: 24px; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 1.6; }
      .ac-page * { box-sizing: border-box; }
      .ac-page ::selection { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
      .ac-hero { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 24px; align-items: center; padding: 20px; border: 0.5px solid var(--dsw-alias-settings-card-stroke); border-radius: var(--dsw-radius-panel, 12px); background: var(--dsw-alias-bg-layer-1); box-shadow: var(--dsw-shadow-lv1); }
      .ac-head, .ac-section-head, .ac-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .ac-head { justify-content: space-between; }
      .ac-page h2 { margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; text-wrap: balance; }
      .ac-page h3 { margin: 0; font-size: 14px; font-weight: 600; }
      .ac-page p { margin: 6px 0 0; }
      .ac-muted { color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .ac-status { display: inline-flex; align-items: center; gap: 6px; padding: 2px 8px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 12px; white-space: nowrap; }
      .ac-status::before, .ac-state-dot { content: ''; display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
      .ac-link-map { display: flex; align-items: center; justify-content: flex-end; }
      .ac-link-node { display: grid; justify-items: center; gap: 7px; color: var(--dsw-alias-label-secondary); font-size: 11px; white-space: nowrap; }
      .ac-link-dot { width: 11px; height: 11px; border: 2px solid var(--dsw-alias-border-l3); border-radius: 50%; background: var(--dsw-alias-bg-base); }
      .ac-link-node:first-child .ac-link-dot { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-brand-primary); }
      .ac-link-line { width: 34px; height: 1px; margin-bottom: 21px; background: var(--dsw-alias-border-l3); }
      /* Centred pill tabs: one sliding indicator behind four equal-width buttons. */
      .ac-slide-indicator { position: absolute; top: 4px; bottom: 4px; left: 0; border-radius: 999px; background: var(--dsw-alias-bg-base); box-shadow: var(--dsw-shadow-lv1); pointer-events: none; transition: transform var(--ds-transition-duration-fast) var(--ds-ease-in-out), width var(--ds-transition-duration-fast) var(--ds-ease-in-out), opacity var(--ds-transition-duration-fast) var(--ds-ease-in-out); }
      .ac-tabs-host { position: relative; margin-top: 16px; }
      .ac-page .ac-tabs { position: relative; display: flex; align-items: stretch; gap: 2px; width: 100%; padding: 4px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); }
      .ac-page .ac-tabs > button { position: relative; z-index: 1; flex: 1 1 0; min-width: 0; min-height: 32px; padding: 4px 10px; border: 0; border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; text-align: center; white-space: nowrap; cursor: pointer; transition: color var(--ds-transition-duration-fast) var(--ds-ease-in-out); }
      .ac-page .ac-tabs > button:hover { color: var(--dsw-alias-label-primary); background: transparent; }
      .ac-page .ac-tabs > button:hover, .ac-page .ac-tabs > button:focus-visible { background: transparent; }
      .ac-page .ac-tabs > button[aria-selected='true'] { color: var(--dsw-alias-label-primary); font-weight: 600; }
      .ac-page .ac-tabs > button[aria-selected='true']:hover { background: transparent; }
      .ac-panel[hidden], .ac-panel[data-state='inactive'] { display: none; }
      .ac-section { margin-top: 16px; padding: 18px; border: 0.5px solid var(--dsw-alias-settings-card-stroke); border-radius: var(--dsw-radius-xl, 12px); background: var(--dsw-alias-bg-layer-1); box-shadow: var(--dsw-shadow-lv1); }
      .ac-section-head { justify-content: space-between; }
      .ac-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(160px, 280px); gap: 8px 16px; align-items: center; padding: 12px 0; border-bottom: 0.5px solid var(--dsw-alias-settings-card-stroke); }
      .ac-row:last-child { border-bottom: 0; }
      .ac-row-label { color: var(--dsw-alias-label-primary); }
      .ac-page .ac-row-hint { margin-top: 2px; }
      .ac-field { margin-top: 14px; }
      .ac-field label, .ac-control-label { display: block; margin-bottom: 5px; color: var(--dsw-alias-label-secondary); }
      .ac-input-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
      .ac-page input, .ac-page select { width: 100%; min-width: 0; min-height: 34px; padding: 6px 10px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md, 6px); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); caret-color: var(--dsw-alias-brand-primary); font: inherit; }
      .ac-page input::placeholder { color: var(--dsw-alias-label-secondary); opacity: 1; }
      /* Native checkboxes keep their own painting: a custom background paints over the tick. */
      .ac-page input[type='checkbox'] { width: 18px; min-height: 18px; margin: 0; padding: 0; border: 0; background: none; accent-color: var(--dsw-alias-button-primary-fill); }
      .ac-page input[type='checkbox']:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .ac-page button { min-height: 32px; padding: 5px 12px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md, 6px); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; white-space: nowrap; cursor: pointer; transition: background var(--ds-transition-duration-fast) var(--ds-ease-in-out), border-color var(--ds-transition-duration-fast) var(--ds-ease-in-out), color var(--ds-transition-duration-fast) var(--ds-ease-in-out); }
      .ac-page button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
      .ac-page button:disabled, .ac-page input:disabled, .ac-page select:disabled { opacity: .55; cursor: default; }
      .ac-page :is(input, select, button, summary):focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .ac-page button.ac-primary { color: var(--dsw-alias-label-primary-inverted); background: var(--dsw-alias-button-primary-fill); border-color: var(--dsw-alias-button-primary-fill); }
      .ac-page button.ac-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
      .ac-actions { justify-content: flex-end; margin-top: 16px; }
      .ac-page .ac-feedback { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: start; margin-top: 12px; padding: 10px 12px; border: 0.5px solid var(--dsw-alias-settings-card-stroke); border-radius: var(--dsw-radius-md, 6px); background: var(--dsw-alias-bg-layer-1); overflow-wrap: anywhere; }
      .ac-feedback[data-tone='error'] { color: var(--dsw-alias-state-error-primary); }
      .ac-feedback[data-tone='ok'] { color: var(--dsw-alias-state-success-primary); }
      .ac-auth-host { position: relative; margin-top: 14px; }
      .ac-page .ac-auth-tabs { position: relative; display: flex; align-items: stretch; gap: 2px; width: 100%; padding: 4px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); }
      .ac-page .ac-auth-tabs > button { position: relative; z-index: 1; flex: 1 1 0; min-width: 0; min-height: 30px; padding: 3px 10px; border: 0; border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); text-align: center; }
      .ac-page .ac-auth-tabs > button:hover { background: transparent; }
      .ac-page .ac-auth-tabs > button[aria-checked='true'] { color: var(--dsw-alias-label-primary); font-weight: 600; }
      .ac-toast-viewport { position: static; list-style: none; margin: 0; padding: 0; }
      .ac-toast-close { min-height: 24px; padding: 0 6px; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 14px; line-height: 1; }
      .ac-qr { display: grid; place-items: center; width: 180px; height: 180px; margin-top: 14px; padding: 16px; border: 0.5px dashed var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md, 6px); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary); text-align: center; }
      .ac-tooltip { z-index: 1; max-width: 320px; padding: 8px 10px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md, 6px); background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary); box-shadow: var(--dsw-shadow-lv2); font-size: 12px; }
      .ac-auth-panel { padding-top: 12px; animation: ac-panel-in var(--ds-transition-duration-fast) var(--ds-ease-in-out); }
      @keyframes ac-panel-in { from { opacity: 0; transform: translateY(4px) } to { opacity: 1; transform: none } }
      /* Account cards: one card per account with a state badge. */
      .ac-accounts { display: grid; gap: 10px; margin-top: 12px; }
      .ac-account-card { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px 12px; align-items: start; padding: 12px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md, 6px); background: var(--dsw-alias-bg-base); }
      .ac-account-card[data-active='true'] { border-color: var(--dsw-alias-brand-primary); }
      .ac-account-avatar { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 600; }
      .ac-account-card[data-active='true'] .ac-account-avatar { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-inverted); }
      .ac-account-name { font-size: 13px; overflow-wrap: anywhere; }
      .ac-account-meta { margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .ac-account-badges { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
      .ac-badge { display: inline-flex; align-items: center; gap: 5px; padding: 1px 8px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 999px; color: var(--dsw-alias-label-secondary); font-size: 11px; white-space: nowrap; }
      .ac-badge[data-tone='active'] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary); }
      .ac-badge[data-tone='warn'] { color: var(--dsw-alias-state-warn-primary); }
      .ac-account-actions { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
      .ac-account-rename { display: flex; gap: 6px; margin-top: 8px; grid-column: 1 / -1; }
      .ac-account-rename input { min-height: 30px; }
      .ac-account-confirm { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 10px; border: 0.5px solid var(--dsw-alias-state-error-primary); border-radius: var(--dsw-radius-md, 6px); }
      .ac-account-confirm p { margin: 0; flex: 1 1 160px; color: var(--dsw-alias-state-error-primary); font-size: 12px; }
      .ac-page button.ac-danger { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
      .ac-page button.ac-danger:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
      .ac-accounts-empty { display: grid; justify-items: center; gap: 6px; margin-top: 12px; padding: 20px 16px; border: 0.5px dashed var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md, 6px); color: var(--dsw-alias-label-secondary); text-align: center; }
      .ac-table-wrap { margin-top: 12px; overflow-x: auto; }
      .ac-page .ac-table-wrap:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .ac-page table { width: max-content; min-width: 100%; border-collapse: collapse; text-align: left; font-size: 12px; }
      .ac-page th { padding: 8px 10px 8px 0; color: var(--dsw-alias-label-secondary); font-weight: 500; white-space: nowrap; }
      .ac-page td { padding: 10px 10px 10px 0; border-top: 0.5px solid var(--dsw-alias-settings-card-stroke); vertical-align: middle; }
      .ac-page :is(th, td):last-child { padding-right: 0; }
      .ac-model-name { font-size: 13px; white-space: nowrap; }
      .ac-input-types { white-space: nowrap; }
      .ac-model-id { color: var(--dsw-alias-label-tertiary); font-family: var(--dsh-font-family-code-default); font-size: 11px; overflow-wrap: anywhere; }
      .ac-alias { min-width: 130px; }
      .ac-reasoning { min-width: 96px; }
      .ac-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
      .ac-stat { padding: 10px 0; border-top: 0.5px solid var(--dsw-alias-settings-card-stroke); }
      .ac-stat strong { display: block; font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
      .ac-page .ac-toggle { position: relative; width: 38px; min-height: 22px; height: 22px; padding: 0; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); }
      .ac-page .ac-toggle[aria-checked='true'] { background: var(--dsw-alias-button-primary-fill); border-color: var(--dsw-alias-button-primary-fill); }
      .ac-toggle-knob { position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: var(--dsw-alias-bg-base); transition: transform var(--ds-transition-duration-fast) var(--ds-ease-in-out); }
      .ac-toggle[aria-checked='true'] .ac-toggle-knob { transform: translateX(16px); }
      /* Surfaces the template does not have; values follow its scale. */
      .ac-dialog { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xl, 12px); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); padding: 18px; max-width: 420px; width: calc(100vw - 32px); box-shadow: var(--dsw-shadow-lv2); }
      .ac-dialog::backdrop { background: var(--dsw-alias-bg-scrim, var(--dsw-alias-bg-layer-1)); }
      .ac-dialog h3 { margin-bottom: 8px; }
      .ac-reply { margin: 8px 0 0; white-space: pre-wrap; word-break: break-word; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; max-height: 200px; overflow: auto; }
      .ac-dock-entry { display: inline-flex; align-items: center; gap: 6px; }
      .ac-table-wrap { margin-top: 12px; overflow-x: auto; }
      .ac-page .ac-table-wrap:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .ac-check { display: flex; align-items: center; gap: 9px; cursor: pointer; padding: 6px 0; }
      .ac-stack { display: flex; flex-direction: column; gap: 12px; }
      @media (max-width: 620px) {
        .ac-page { padding: 16px; }
        .ac-hero { grid-template-columns: minmax(0, 1fr); gap: 18px; padding: 16px; }
        .ac-link-map { justify-content: flex-start; }
        .ac-head { align-items: flex-start; }
        .ac-section { padding: 14px; }
        .ac-row { grid-template-columns: minmax(0, 1fr); }
        .ac-account-card { grid-template-columns: auto minmax(0, 1fr); }
        .ac-account-actions { grid-column: 1 / -1; justify-content: flex-start; }
        .ac-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .ac-page .ac-tabs > button { padding: 4px 6px; font-size: 13px; }
        .ac-actions { justify-content: flex-start; }
      }
      @media (prefers-reduced-motion: reduce) { .ac-page * { animation: none !important; transition: none !important; } }
    `

    function fault(message, code) {
      return Object.assign(new Error(message || ''), { code: code || '' })
    }
    function errorValue(error) {
      return { message: error && error.message ? error.message : String(error), code: error && error.code ? String(error.code) : '' }
    }
    function isSnapshot(value) {
      return value !== null && typeof value === 'object' && typeof value.signedIn === 'boolean'
        && typeof value.refreshing === 'boolean' && Array.isArray(value.accounts) && Array.isArray(value.models)
        && value.settings !== null && typeof value.settings === 'object'
    }
    function intervalOf(snapshot) {
      const value = snapshot && snapshot.settings && snapshot.settings.refreshIntervalSeconds
      return typeof value === 'number' && Number.isFinite(value) ? Math.max(15, Math.min(600, value)) * 1000 : 60000
    }
    function activeAccount(snapshot) {
      if (!snapshot) return undefined
      const key = snapshot.account && snapshot.account.accountKey
      return snapshot.accounts.find(account => key ? account.accountKey === key : account.active)
    }
    function expired(snapshot, now) {
      const account = activeAccount(snapshot)
      const expiresAt = snapshot && snapshot.account && snapshot.account.expiresAt
      return !!(account && account.expired) || (typeof expiresAt === 'number' && expiresAt <= now)
        || !!(account && typeof account.expiresAt === 'number' && account.expiresAt <= now)
    }
    function fresh(state, now) {
      return !!state.snapshot && !state.error && state.receivedAt !== null
        && now - state.receivedAt <= intervalOf(state.snapshot) * 2
    }
    function connected(state, now) {
      const snapshot = state.snapshot
      const account = activeAccount(snapshot)
      return fresh(state, now) && snapshot.signedIn && !expired(snapshot, now)
        && !(account && account.available === false) && state.action !== 'select'
    }
    function balanceUsable(state, now) {
      return connected(state, now) && !state.snapshot.walletError && !state.snapshot.walletStale
    }
    function selectedProvider(selection) {
      const current = selection && (selection.next != null ? selection.next : selection.lastUsed)
      return current && current.provider
    }
    function formatNumber(value, language) {
      return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString(language) : '—'
    }
    function formatTime(value, language) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      const date = new Date(value)
      return Number.isFinite(date.getTime()) ? date.toLocaleString(language) : '—'
    }
    function displayError(error, t) {
      if (!error) return ''
      if (error.code === 'timeout') return t('error.timeout')
      if (error.code === 'invalid-response') return t('error.invalidResponse')
      return error.message + (error.code ? ' [' + error.code + ']' : '')
    }

    /** Pure controller; never created until apply. Tests exercise transport, not a renderer. */
    function createStatusStore(environment) {
      const env = environment || {}
      const fetcher = env.fetch || ((url, options) => fetch(url, options))
      const now = env.now || Date.now
      const later = env.setTimeout || setTimeout
      const cancel = env.clearTimeout || clearTimeout
      const listeners = new Set()
      const controllers = new Set()
      const timeouts = new Set()
      let state = { snapshot: null, receivedAt: null, loading: false, error: null, action: null, actionError: null, notice: null, testResult: null }
      let poll = null
      let disposed = false
      let version = 0
      let statusPromise = null
      let statusController = null
      let actionPromise = null

      function publish(patch) {
        if (disposed) return
        state = Object.assign({}, state, patch)
        for (const listener of listeners) listener()
      }
      function stopPoll() {
        if (poll !== null) cancel(poll)
        poll = null
      }
      function schedule() {
        stopPoll()
        if (disposed || listeners.size === 0 || statusPromise || actionPromise) return
        let delay = state.error ? 5000 : state.snapshot && state.snapshot.refreshing ? 1000 : intervalOf(state.snapshot)
        const expiresAt = state.snapshot && state.snapshot.account && state.snapshot.account.expiresAt
        if (typeof expiresAt === 'number' && expiresAt > now()) delay = Math.min(delay, Math.max(1, expiresAt - now()))
        poll = later(() => { poll = null; void load() }, delay)
      }
      async function request(path, body, controller, timeoutMs) {
        controllers.add(controller)
        let timedOut = false
        const timeout = later(() => { timedOut = true; controller.abort() }, timeoutMs || 25000)
        timeouts.add(timeout)
        try {
          const response = await fetcher(API + path, {
            method: body === undefined ? 'GET' : 'POST',
            headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
            cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          })
          let payload
          try { payload = await response.json() } catch { throw fault('HTTP ' + response.status, 'invalid-response') }
          if (!response.ok) throw fault(payload && typeof payload.error === 'string' ? payload.error : 'HTTP ' + response.status, payload && payload.code)
          return payload
        } catch (error) {
          if (timedOut) throw fault('', 'timeout')
          throw error
        } finally {
          cancel(timeout)
          timeouts.delete(timeout)
          controllers.delete(controller)
        }
      }
      function adopt(snapshot) {
        if (!isSnapshot(snapshot)) throw fault('', 'invalid-response')
        const oldAccount = state.snapshot && state.snapshot.account && state.snapshot.account.accountKey
        const nextAccount = snapshot.account && snapshot.account.accountKey
        publish({ snapshot, receivedAt: now(), loading: false, error: null, ...(oldAccount !== nextAccount ? { testResult: null } : {}) })
        return snapshot
      }
      function load() {
        if (disposed) return Promise.resolve(null)
        if (actionPromise) return actionPromise.then(() => state.snapshot)
        if (statusPromise) return statusPromise
        stopPoll()
        const revision = ++version
        const controller = new AbortController()
        statusController = controller
        publish({ loading: true })
        const pending = (async () => {
          try {
            const result = await request('/status', undefined, controller)
            if (revision === version && !disposed) return adopt(result)
          } catch (error) {
            if (revision === version && !disposed && !controller.signal.aborted) publish({ loading: false, error: errorValue(error) })
            else if (revision === version && !disposed && error.code === 'timeout') publish({ loading: false, error: errorValue(error) })
          } finally {
            if (statusPromise === pending) { statusPromise = null; statusController = null }
            schedule()
          }
          return null
        })()
        statusPromise = pending
        return pending
      }
      function mutate(action, path, body) {
        if (disposed) return Promise.resolve(null)
        if (actionPromise) return actionPromise
        stopPoll()
        const revision = ++version
        if (statusController) statusController.abort()
        statusPromise = null
        statusController = null
        const controller = new AbortController()
        publish({ loading: false, action, actionError: null, notice: null, ...(action === 'select' || action === 'test' ? { testResult: null } : {}) })
        const pending = (async () => {
          try {
            const result = await request(path, body, controller, action === 'test' ? 60000 : 35000)
            if (revision !== version || disposed) return null
            if (action === 'test') {
              if (!result || typeof result.ok !== 'boolean' || result.model !== body.model) throw fault('', 'invalid-response')
              publish({ testResult: result })
              return result
            }
            // Sign-in steps answer with either a config/proof payload or the new
            // snapshot. Only the snapshot goes through adopt(); the others are
            // handed back to the caller untouched.
            if (action.startsWith('login')) {
              if (isSnapshot(result)) {
                adopt(result)
                publish({ notice: 'loginDone' })
              }
              return result
            }
            adopt(result)
            publish({ notice: action === 'refresh' ? (result.refreshing ? 'refreshPending' : 'refreshed') : action === 'save' ? 'saved' : 'accountChanged' })
            return result
          } catch (error) {
            if (revision === version && !disposed && (!controller.signal.aborted || error.code === 'timeout')) {
              publish({ actionError: { action, ...errorValue(error) }, ...(action === 'select' || action === 'refresh' ? { error: errorValue(error) } : {}) })
            }
            return null
          } finally {
            if (actionPromise === pending) {
              actionPromise = null
              if (revision === version && !disposed) publish({ action: null })
            }
            schedule()
          }
        })()
        actionPromise = pending
        return pending
      }
      function stopRequests() {
        ++version
        for (const controller of controllers) controller.abort()
        controllers.clear()
        for (const timeout of timeouts) cancel(timeout)
        timeouts.clear()
        statusPromise = null
        statusController = null
        actionPromise = null
        publish({ loading: false, action: null })
      }
      const store = {
        getSnapshot: () => state,
        subscribe(listener) {
          if (disposed) return () => {}
          listeners.add(listener)
          if (listeners.size === 1) void load()
          return () => {
            listeners.delete(listener)
            if (listeners.size === 0) { stopPoll(); stopRequests() }
          }
        },
        load,
        refresh: () => mutate('refresh', '/refresh', {}),
        selectAccount: accountKey => mutate('select', '/accounts/select', { accountKey }),
        saveSettings: settings => mutate('save', '/settings', { settings }),
        testModel(model) {
          if (typeof model !== 'string' || model === '' || !connected(state, now())
            || !state.snapshot.models.some(item => item.id === model && item.enabled)) return Promise.resolve(null)
          return mutate('test', '/test', { model })
        },
        clearNotice: () => { publish({ notice: null, actionError: null }) },
        // Sign-in surface. Each step is its own request so a failure names the
        // step that failed rather than collapsing into one opaque "login failed".
        loginConfig: () => mutate('login-config', '/login/config', {}),
        sendLoginCode: (phone, captcha) => mutate('login-code', '/login/send-code', { phone, captcha }),
        signInWithCode: (phone, code) => mutate('login', '/login/code', { phone, code }),
        requestLoginUrl: navigateUri => mutate('login-url', '/login/oauth-url', { navigateUri }),
        completeLogin: (code, state, navigateUri) => mutate('login-oauth', '/login/oauth', { code, state, navigateUri }),
        signOut: accountKey => mutate('logout', '/login/logout', { accountKey }),
        dispose() {
          if (disposed) return
          stopPoll()
          stopRequests()
          listeners.clear()
          disposed = true
        },
      }
      return store
    }

    function copySettings(settings) {
      return {
        autoFailover: settings.autoFailover === true,
        showComposerCredits: settings.showComposerCredits === true,
        creditsPosition: settings.creditsPosition === 'below' ? 'below' : 'input',
        refreshIntervalSeconds: String(settings.refreshIntervalSeconds),
        disabledModels: (settings.disabledModels || []).slice(),
        imageDisabledModels: (settings.imageDisabledModels || []).slice(),
        contextOverrides: Object.fromEntries(Object.entries(settings.contextOverrides || {}).map(([key, value]) => [key, String(value)])),
      }
    }
    function creditsPositionOf(snapshot) {
      return snapshot && snapshot.settings && snapshot.settings.creditsPosition === 'below' ? 'below' : 'input'
    }
    function creditsShown(snapshot) {
      return !(snapshot && snapshot.settings.showComposerCredits === false)
    }
    function draftPatch(draft, baseline) {
      const interval = Number(draft.refreshIntervalSeconds)
      if (String(draft.refreshIntervalSeconds).trim() === '' || !Number.isInteger(interval) || interval < 15 || interval > 600) throw fault('', 'interval')
      const contexts = {}
      for (const [model, raw] of Object.entries(draft.contextOverrides)) {
        if (String(raw).trim() === '') continue
        const value = Number(raw)
        if (!Number.isInteger(value) || value < 8192 || value > 2097152) throw fault(model, 'context')
        Object.defineProperty(contexts, model, { value, enumerable: true, configurable: true, writable: true })
      }
      const normalized = { ...draft, refreshIntervalSeconds: interval, contextOverrides: contexts }
      const base = { ...baseline, refreshIntervalSeconds: Number(baseline.refreshIntervalSeconds), contextOverrides: Object.fromEntries(Object.entries(baseline.contextOverrides).filter(([, value]) => String(value).trim() !== '').map(([key, value]) => [key, Number(value)])) }
      return Object.fromEntries(Object.entries(normalized).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(base[key])))
    }
    function toggleId(ids, id, enabled) {
      return enabled ? ids.filter(value => value !== id) : Array.from(new Set(ids.concat(id)))
    }
    function useStore(store, active) {
      const subscribe = React.useCallback(listener => active ? store.subscribe(listener) : () => {}, [store, active])
      return React.useSyncExternalStore(subscribe, store.getSnapshot, store.getSnapshot)
    }
    function useLanguage(locale) {
      const subscribe = React.useCallback(listener => locale.subscribe(listener), [locale])
      const getSnapshot = React.useCallback(() => locale.getSnapshot(), [locale])
      return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot).active
    }
    function Style() { return h('style', null, CSS) }

    // Every control below uses only the class names the ported stylesheet
    // defines. Adding a class the CSS does not know would render an unstyled
    // element, which is exactly what happened before this pass.
    function Button(props) {
      const variant = props.primary ? ' ac-primary' : props.danger ? ' ac-danger' : ''
      return h('button', { type: 'button', ...props, className: variant.trim(), primary: undefined, danger: undefined }, props.children)
    }
    /** 38×22 pill toggle, knob slides 16px. */
    function Switch(props) {
      return h('button', {
        type: 'button',
        role: 'switch',
        className: 'ac-toggle',
        'aria-label': props.label,
        'aria-checked': props.checked === true,
        disabled: props.disabled,
        onClick: () => props.onChange(props.checked !== true),
      }, h('span', { className: 'ac-toggle-knob', 'aria-hidden': true }))
    }
    function ErrorLine(props) { return props.children ? h('p', { className: 'ac-feedback', 'data-tone': 'error', role: 'alert' }, props.children) : null }

    /** Bordered section panel: heading, optional note, then content. */
    function Section({ title, note, actions, children }) {
      return h('section', { className: 'ac-section' },
        h('div', { className: 'ac-section-head' }, h('h3', null, title), actions ?? null),
        note ? h('p', { className: 'ac-muted' }, note) : null,
        children)
    }

    /** Two-column setting row: label and hint left, control right. */
    function Row({ label, hint, children }) {
      return h('div', { className: 'ac-row' },
        h('div', null, h('div', { className: 'ac-row-label' }, label), hint ? h('p', { className: 'ac-muted ac-row-hint' }, hint) : null),
        h('div', null, children))
    }

    /** Labelled field with 14px top spacing. */
    function Field({ id, label, children }) {
      return h('div', { className: 'ac-field' }, h('label', { className: 'ac-control-label', htmlFor: id }, label), children)
    }

    /** Feedback strip: tone drives the colour. */
    function FeedbackStrip({ tone, children }) {
      if (!children) return null
      return h('div', { className: 'ac-feedback', 'data-tone': tone, role: 'status' }, h('span', null, children))
    }

    /**
     * Sliding pill indicator shared by the main tabs and the sign-in methods.
     *
     * One absolutely-positioned element moved with `transform`, so the browser
     * animates it on the compositor instead of repainting every button. Geometry
     * comes from the rendered list: equal slots derived from its real width,
     * padding and gap. The indicator stays invisible until the first measurement.
     */
    function useSlidingIndicator(index, count) {
      const host = React.useRef(null)
      const [geometry, setGeometry] = React.useState(null)
      const measure = React.useCallback(() => {
        const node = host.current?.querySelector('[role="tablist"], [role="radiogroup"]')
        if (!node || count === 0) return
        const style = getComputedStyle(node)
        const padding = parseFloat(style.paddingLeft) || 0
        const gap = parseFloat(style.columnGap) || 0
        const slot = (node.clientWidth - padding * 2 - gap * (count - 1)) / count
        setGeometry({ slot, offset: index * (slot + gap) })
      }, [index, count])
      React.useEffect(() => {
        measure()
        if (typeof ResizeObserver !== 'function' || !host.current) return undefined
        const observer = new ResizeObserver(measure)
        observer.observe(host.current)
        return () => observer.disconnect()
      }, [measure])
      return {
        hostRef: host,
        node: h('span', {
          className: 'ac-slide-indicator', 'aria-hidden': true,
          style: geometry
            ? { width: `${geometry.slot}px`, transform: `translateX(${geometry.offset}px)`, opacity: 1 }
            : { width: '0px', opacity: 0 },
        }),
      }
    }

    /** Account → gateway → models map that explains the page's shape at a glance. */
    function LinkMap({ t }) {
      const items = ['link.account', 'link.gateway', 'link.models']
      return h('div', { className: 'ac-link-map', 'aria-label': t('section.label') },
        items.flatMap((key, index) => [
          h('span', { className: 'ac-link-node', key }, h('span', { className: 'ac-link-dot', 'aria-hidden': true }), t(key)),
          ...(index < items.length - 1 ? [h('span', { className: 'ac-link-line', key: 'line-' + index, 'aria-hidden': true })] : []),
        ]))
    }

    function StatusTag({ state, t }) {
      const snapshot = state.snapshot
      const now = Date.now()
      const status = !snapshot || !fresh(state, now) ? 'unavailable' : expired(snapshot, now) ? 'expired' : connected(state, now) ? 'connected' : snapshot.signedIn ? 'unavailable' : 'signedOut'
      return h('span', { className: 'ac-status', 'data-state': status }, t('connection.' + status))
    }
    function AccountStatus({ account, t, language }) {
      if (account.expired || (typeof account.expiresAt === 'number' && account.expiresAt <= Date.now())) return t('account.expired')
      if (!account.hasCredential) return t('account.noCredential')
      if (account.cooldownUntil > Date.now()) return t('account.cooldown', { time: formatTime(account.cooldownUntil, language) })
      return t(account.available ? 'account.available' : 'account.unavailable')
    }
    function AccountSection({ state, store, t, language }) {
      const snapshot = state.snapshot
      const id = React.useId()
      if (!snapshot) return null
      const accounts = snapshot.accounts
      const busy = state.action !== null
      const preference = snapshot.settings.selectedAccountKey || ''
      const preferredExists = accounts.some(account => account.accountKey === preference)
      return h('div', null,
        h('div', { className: 'ac-row' },
          h('div', null,
            h('div', { className: 'ac-row-label' }, t('account.label')),
            h('p', { className: 'ac-muted ac-row-hint' }, t('account.addHint'))),
          h('div', { className: 'ac-input-row' },
            h('select', { id, className: 'ac-field', value: preference, disabled: busy || !snapshot.canSave || !fresh(state, Date.now()), onChange: event => { void store.selectAccount(event.target.value) } },
              h('option', { value: '' }, t('account.automatic')),
              !preferredExists && preference ? h('option', { value: preference, disabled: true }, preference + ' · ' + t('account.unavailable')) : null,
              accounts.map(account => h('option', { key: account.accountKey, value: account.accountKey, disabled: !account.hasCredential || account.expired },
                (account.label || account.phone || account.accountKey) + ' · ' + AccountStatus({ account, t, language }) + (account.active ? ' · ' + t('account.active') : '')))),
            h(Button, { onClick: () => { void store.refresh() }, disabled: busy }, t(busy ? 'account.adding' : 'account.add')))),

        !snapshot.signedIn || expired(snapshot, Date.now()) ? h('p', { className: 'ac-feedback', 'data-tone': 'error' }, t('connection.loginHint')) : null,
        snapshot.reason ? h('p', { className: 'ac-muted' }, t('connection.reason', { reason: snapshot.reason })) : null,

        // Account cards: avatar + identity + state badges + actions. Flat, no
        // disclosure — the page answers "which account am I on" in one look.
        accounts.length === 0
          ? h('div', { className: 'ac-accounts-empty' },
            h('span', null, t('account.none')),
            h('span', { className: 'ac-muted' }, t('account.addHint')))
          : h('div', { className: 'ac-accounts', 'aria-label': t('account.list', { count: accounts.length }) },
            accounts.map(account => {
              const name = account.label || account.phone || account.accountKey
              const initial = String(name).replace(/[^A-Za-z0-9\u4e00-\u9fa5]/g, '').slice(0, 1).toUpperCase() || '?'
              return h('div', { className: 'ac-account-card', key: account.accountKey, 'data-active': account.active === true },
                h('span', { className: 'ac-account-avatar', 'aria-hidden': true }, initial),
                h('div', null,
                  h('div', { className: 'ac-account-name' }, name),
                  h('div', { className: 'ac-account-meta' },
                    account.expiresAt ? t('account.expires', { time: formatTime(account.expiresAt, language) }) : AccountStatus({ account, t, language })),
                  h('div', { className: 'ac-account-badges' },
                    h('span', { className: 'ac-badge', 'data-tone': account.available ? 'active' : 'warn' }, AccountStatus({ account, t, language })),
                    account.active ? h('span', { className: 'ac-badge', 'data-tone': 'active' }, t('account.active')) : null,
                    account.selected ? h('span', { className: 'ac-badge' }, t('account.selected')) : null),
                  account.error ? h(ErrorLine, null, t('account.error', { account: name, error: account.error })) : null),
                h('div', { className: 'ac-account-actions' },
                  account.source === 'login' ? h(Button, { onClick: () => { void store.signOut(account.accountKey) }, disabled: busy }, t('login.signOut')) : null))
            })),
        h(LoginPanel, { state, store, t })
      )
    }

    /**
     * In-panel sign-in: SMS code or WeChat.
     *
     * The upstream gateway gates both behind an Aliyun slider, so a captcha proof
     * is obtained first and passed with the request. The widget is loaded lazily —
     * a user who never opens this form never downloads it.
     */
    function LoginPanel({ state, store, t }) {
      const [open, setOpen] = React.useState(false)
      const [method, setMethod] = React.useState('sms')
      const [phone, setPhone] = React.useState('')
      const [code, setCode] = React.useState('')
      const [captcha, setCaptcha] = React.useState(null)
      const [captchaNote, setCaptchaNote] = React.useState(null)
      const [sent, setSent] = React.useState(false)
      const [url, setUrl] = React.useState(null)
      const mountRef = React.useRef(null)
      const busy = state.action !== null
      const titleId = React.useId()

      // Ask the gateway whether a captcha gate is active before the user types.
      React.useEffect(() => {
        if (!open) return
        let live = true
        void store.loginConfig().then(config => {
          if (live && config && config.enabled === true) setCaptchaNote({ enabled: true, config })
        })
        return () => { live = false }
      }, [open])

      if (!open) {
        return h('div', { className: '' },
          h(Button, { primary: true, disabled: busy, onClick: () => setOpen(true) }, t('login.open')))
      }

      const solveCaptcha = async () => {
        try {
          const proof = await requestAliyunProof(captchaNote && captchaNote.config, mountRef.current)
          setCaptcha(proof)
          setCaptchaNote(previous => ({ ...(previous || {}), solved: true }))
          return proof
        } catch (error) {
          setCaptchaNote(previous => ({ ...(previous || {}), error: error.message }))
          return null
        }
      }

      const sendCode = async () => {
        const proof = captchaNote && captchaNote.enabled && !captcha ? await solveCaptcha() : captcha
        if (captchaNote && captchaNote.enabled && !proof) return
        const result = await store.sendLoginCode(phone, proof || undefined)
        if (result && result.cooldownSeconds) setSent(true)
      }

      const submit = async () => {
        const result = await store.signInWithCode(phone, code)
        if (result) { setOpen(false); setPhone(''); setCode(''); setCaptcha(null); setSent(false) }
      }

      const startWechat = async () => {
        const proof = captchaNote && captchaNote.enabled && !captcha ? await solveCaptcha() : captcha
        if (captchaNote && captchaNote.enabled && !proof) return
        const navigateUri = typeof window !== 'undefined' && window.location ? window.location.origin : ''
        const result = await store.requestLoginUrl(navigateUri)
        if (result && result.url) setUrl(result.url)
      }

      const authIndicator = useSlidingIndicator(method === 'sms' ? 0 : 1, 2)
      return h('div', { className: 'ac-section', ref: mountRef },
        h('div', { className: 'ac-section-head' },
          h('h3', { id: titleId }, t('login.title')),
          h(Button, { disabled: busy, onClick: () => setOpen(false) }, t('login.cancel'))),

        // Segmented radio group, not a second tablist: two tablists in one panel
        // make a screen reader announce two tab contexts.
        h('div', { className: 'ac-auth-host', ref: authIndicator.hostRef },
          h('div', { className: 'ac-auth-tabs', role: 'radiogroup', 'aria-label': t('login.title') },
            authIndicator.node,
            h('button', { type: 'button', role: 'radio', className: '', 'aria-checked': method === 'sms', onClick: () => setMethod('sms') }, t('login.tabSms')),
            h('button', { type: 'button', role: 'radio', className: '', 'aria-checked': method === 'wechat', onClick: () => setMethod('wechat') }, t('login.tabWechat')))),

        method === 'sms' ? h('div', { className: 'ac-auth-panel' },
          h(Field, { id: 'ac-phone', label: t('login.phone') },
            h('div', { className: 'ac-input-row' },
              h('input', { id: 'ac-phone', type: 'tel', inputMode: 'numeric', autoComplete: 'tel', maxLength: 11, value: phone, disabled: busy, onChange: event => setPhone(event.target.value.replace(/\D/g, '').slice(0, 11)) }))),
          h(Field, { id: 'ac-code', label: t('login.code') },
            h('div', { className: 'ac-input-row' },
              h('input', { id: 'ac-code', inputMode: 'numeric', autoComplete: 'one-time-code', maxLength: 8, value: code, disabled: busy, onChange: event => setCode(event.target.value.replace(/\D/g, '').slice(0, 8)) }),
              h(Button, { disabled: busy || phone.length !== 11, onClick: () => { void sendCode() } }, t(sent ? 'login.resend' : 'login.sendCode')))),
          captchaNote && captchaNote.enabled
            ? h(Row, { label: t('login.captcha') },
              captchaNote.solved
                ? h('span', { className: 'ac-muted' }, t('login.captchaReady'))
                : h(Button, { disabled: busy, onClick: () => { void solveCaptcha() } }, t('login.captchaSolve')))
            : null,
          captchaNote && captchaNote.error ? h(ErrorLine, null, captchaNote.error) : null,
          h('div', { className: 'ac-actions' },
            h(Button, { primary: true, disabled: busy || phone.length !== 11 || code.length < 4, onClick: () => { void submit() } }, t(busy ? 'login.working' : 'login.submit')))
        ) : h('div', { className: 'ac-auth-panel' },
          h('p', { className: 'ac-muted' }, t('login.wechatHint')),
          url
            ? h('div', { className: 'ac-input-row' },
              h('a', { className: '', href: url, target: '_blank', rel: 'noreferrer noopener' }, t('login.openWechat')),
              h(Button, { onClick: () => { void store.refresh() } }, t('login.checkAgain')))
            : h('div', { className: 'ac-actions' },
              h(Button, { primary: true, disabled: busy, onClick: () => { void startWechat() } }, t('login.startWechat')))
        )
      )
    }

    /**
     * Load Alibaba's captcha SDK and solve one slider.
     *
     * The SDK is loaded from its CDN on demand and mounted inside this plugin's
     * own card, never appended to `document.body`: the host owns the page root,
     * and a plugin that adds a second root there leaks across unmounts. The mount
     * is removed as soon as it reports a proof.
     */
    function requestAliyunProof(config, host) {
      const ALIYUN_SRC = 'https://o.alicdn.com/captcha-frontend/aliyunCaptcha/AliyunCaptcha.js'
      return new Promise((resolve, reject) => {
        if (typeof document === 'undefined') { reject(new Error('当前环境不支持验证码。')); return }
        const sceneId = config && typeof config.sceneId === 'string' ? config.sceneId : ''
        const prefix = config && typeof config.prefix === 'string' ? config.prefix : ''
        const region = config && typeof config.region === 'string' ? config.region : 'cn'
        if (!sceneId || !prefix) { reject(new Error('验证码配置缺失，请重试。')); return }

        const parent = host && host.isConnected ? host : null
        if (!parent) { reject(new Error('验证码挂载点不可用，请重试。')); return }

        const mount = document.createElement('div')
        mount.className = 'ac-captcha-mount'
        parent.appendChild(mount)
        const cleanup = () => { try { mount.remove() } catch { /* already gone */ } }

        const start = () => {
          if (typeof window.initAliyunCaptcha !== 'function') { cleanup(); reject(new Error('验证码组件加载失败。')); return }
          try {
            window.initAliyunCaptcha({
              SceneId: sceneId,
              prefix,
              mode: 'popup',
              element: mount,
              button: mount,
              captchaVerifyCallback: detail => { cleanup(); resolve(detail && detail.captchaVerifyParam); return { captchaResult: true, bizResult: true } },
              onBizResultCallback: () => {},
              getInstance: () => {},
              slideStyle: { width: 320, height: 40 },
              language: 'cn',
              region
            })
          } catch (error) { cleanup(); reject(error) }
        }

        if (typeof window.initAliyunCaptcha === 'function') { start(); return }
        const existing = document.querySelector('script[data-autoclaw-captcha]')
        if (existing) { existing.addEventListener('load', start, { once: true }); return }
        const script = document.createElement('script')
        script.src = ALIYUN_SRC
        script.async = true
        script.dataset.autoclawCaptcha = 'true'
        script.onload = start
        script.onerror = () => { cleanup(); reject(new Error('验证码组件下载失败，请检查网络。')) }
        document.head.appendChild(script)
      })
    }
    function Credits({ state, t, language }) {
      const snapshot = state.snapshot
      if (!snapshot) return null
      const wallet = snapshot.wallet
      const usable = balanceUsable(state, Date.now())
      const entries = wallet && Array.isArray(wallet.visible) ? wallet.visible : []
      return h('div', { className: 'ac-stack' },
        h('div', null, h('div', { className: 'ac-muted' }, t('credits.total')), h('div', { className: '' }, usable && wallet ? formatNumber(wallet.total, language) : '—')),
        h(ErrorLine, null, snapshot.walletError ? t('credits.error', { error: snapshot.walletError }) : ''),
        snapshot.walletStale ? h('p', { className: 'ac-feedback', 'data-tone': 'error' }, t('credits.stale')) : null,
        !usable ? h('p', { className: 'ac-muted' }, t('credits.unknown')) : null,
        usable && entries.length ? h('dl', { className: '' }, entries.map((wallet, index) => h(React.Fragment, { key: String(wallet.type) + '-' + index },
          h('dt', null, wallet.name || wallet.type),
          h('dd', null, typeof wallet.view === 'string' && wallet.view.trim() !== '' ? wallet.view : typeof wallet.display === 'string' && wallet.display.trim() !== '' ? wallet.display : formatNumber(wallet.balance, language))
        ))) : usable ? h('p', { className: 'ac-muted' }, t('credits.empty')) : null,
        usable && wallet && wallet.hasSubscription ? h('span', { className: 'ac-muted' }, t('credits.subscription')) : null,
        h('span', { className: 'ac-muted' }, t('credits.updated', { time: formatTime(typeof snapshot.walletUpdatedAt === 'number' ? snapshot.walletUpdatedAt : snapshot.updatedAt, language) }))
      )
    }
    function Feedback({ state, t }) {
      const failure = state.actionError
      return h('div', { className: 'ac-stack', 'aria-live': 'polite', 'aria-atomic': false },
        state.error ? h(ErrorLine, null, t('error.request', { error: displayError(state.error, t) })) : null,
        state.snapshot && !fresh(state, Date.now()) ? h('p', { className: 'ac-feedback', 'data-tone': 'error' }, t('connection.stale')) : null,
        failure && failure.action !== 'test' ? h(ErrorLine, null, t('error.' + failure.action, { error: displayError(failure, t) })) : null,
        state.notice ? h('p', { className: '', role: 'status' }, t(state.notice)) : null
      )
    }
    function ModelEditor({ state, store, dirty, snapshot, draft, update, disabled, t, language }) {
      const helpId = React.useId()
      const catalog = snapshot.catalog || {}
      const [confirming, setConfirming] = React.useState(null)
      const [runningModel, setRunningModel] = React.useState(null)
      const trigger = React.useRef(null)
      const accountKey = snapshot.account && snapshot.account.accountKey
      React.useEffect(() => { setConfirming(null); setRunningModel(null) }, [accountKey])
      const result = state.testResult
      const testFailure = state.actionError && state.actionError.action === 'test' ? state.actionError : null
      const confirmModel = confirming ? snapshot.models.find(model => model.id === confirming) : null
      const startTest = model => {
        setRunningModel(model)
        return store.testModel(model)
      }
      // Flat section: the whole catalog is visible at once, no disclosure widget.
      return h('div', { className: 'ac-section' },
        h('div', { className: 'ac-section-head' },
          h('h3', { className: '' }, t('models.title', { count: snapshot.models.length })),
          h('span', { className: '' },
            (['remote', 'local', 'fallback'].includes(catalog.source) ? t('catalog.' + catalog.source) : '—')
            + (catalog.updatedAt ? ' · ' + t('catalog.updated', { time: formatTime(catalog.updatedAt, language) }) : ''))),
        h('div', { className: 'ac-stack' },
          h(ErrorLine, null, catalog.error ? t('catalog.error', { error: catalog.error }) : ''),
          snapshot.models.length ? h('div', { className: 'ac-table-wrap' }, h('table', { className: '' },
            h('thead', null, h('tr', null, ['name', 'enabled', 'images', 'context', 'test'].map(key => h('th', { key, scope: 'col' }, t('models.' + key))))),
            h('tbody', null, snapshot.models.map(model => {
              const enabledNow = !draft.disabledModels.includes(model.id)
              const testing = state.action === 'test' && runningModel === model.id
              const rowResult = result && result.model === model.id ? result : null
              return h('tr', { key: model.id },
                h('td', null,
                  h('div', { className: 'ac-model-name' }, model.name || model.id),
                  h('div', { className: 'ac-model-id' }, model.id),
                  h('div', { className: 'ac-muted' }, t('models.cost', { factor: typeof model.creditCostFactor === 'number' ? model.creditCostFactor : '—' }) + (model.reasoning ? ' · ' + t('models.reasoning') : ''))),
                h('td', null, h(Switch, { label: t('models.enableLabel', { model: model.name || model.id }), checked: enabledNow, disabled, onChange: value => update('disabledModels', toggleId(draft.disabledModels, model.id, value)) })),
                h('td', { className: 'ac-input-types' }, model.supportsImage ? h(Switch, { label: t('models.imageLabel', { model: model.name || model.id }), checked: !draft.imageDisabledModels.includes(model.id), disabled, onChange: value => update('imageDisabledModels', toggleId(draft.imageDisabledModels, model.id, value)) }) : h('span', { className: 'ac-muted' }, t('models.noImages'))),
                h('td', null, h('input', {
                  type: 'number', className: 'ac-field', min: 8192, max: 2097152, step: 1, inputMode: 'numeric',
                  'aria-label': t('models.contextLabel', { model: model.name || model.id }), 'aria-describedby': helpId,
                  placeholder: typeof model.contextWindow === 'number' ? String(model.contextWindow) : '—',
                  value: draft.contextOverrides[model.id] === undefined ? '' : draft.contextOverrides[model.id], disabled,
                  onChange: event => update('contextOverrides', { ...draft.contextOverrides, [model.id]: event.target.value }),
                })),
                h('td', { className: '' },
                  h(Button, {
                    onClick: event => { trigger.current = event.currentTarget; setConfirming(model.id) },
                    disabled: dirty || !enabledNow || state.action !== null || !connected(state, Date.now()),
                    title: dirty ? t('test.savedModels') : state.action === 'test' ? t('test.busy') : undefined,
                  }, t(testing ? 'test.running' : 'models.test')),
                  rowResult && !testing ? rowResult.ok
                    ? h('div', { className: 'ac-feedback ac-muted', 'data-tone': 'ok' }, t('test.latency', { latency: formatNumber(rowResult.latencyMs, language) }))
                    : h(ErrorLine, null, t('test.failed', { model: rowResult.model, error: displayError({ message: rowResult.error || '—', code: rowResult.code }, t) }))
                    : null,
                  testFailure && runningModel === model.id && !testing ? h(ErrorLine, null, t('test.failed', { model: model.id, error: displayError(testFailure, t) })) : null
                )
              )
            }))
          )) : h('p', { className: 'ac-muted' }, t('models.empty')),
          h('p', { id: helpId, className: '' }, t('models.contextHelp')),
          dirty ? h('p', { className: '' }, t('test.savedModels')) : null
        ),
        confirmModel ? h(TestConfirmDialog, { model: confirmModel, t, trigger, close: () => setConfirming(null), confirm: () => startTest(confirmModel.id) }) : null
      )
    }
    /** Paid-test confirmation: one native dialog, explicit cost note, cancel by default focus. */
    function TestConfirmDialog({ model, t, close, confirm, trigger }) {
      const ref = React.useRef(null)
      const titleId = React.useId()
      const noticeId = React.useId()
      const replyId = React.useId()
      const [receipt, setReceipt] = React.useState(null)
      const [sending, setSending] = React.useState(false)
      React.useEffect(() => {
        const dialog = ref.current
        const previous = trigger.current
        dialog.showModal()
        return () => {
          if (dialog.open) dialog.close()
          if (previous && previous.isConnected) previous.focus()
        }
      }, [])
      return h('dialog', {
        ref, className: 'ac-dialog', 'aria-labelledby': titleId, 'aria-describedby': receipt ? undefined : noticeId,
        onCancel: event => { event.preventDefault(); close() }, onClose: close,
        onClick: event => {
          if (event.target !== event.currentTarget) return
          const rect = event.currentTarget.getBoundingClientRect()
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close()
        },
      }, h('div', { className: 'ac-stack' },
        h('h3', { id: titleId, className: '' }, t('test.confirmTitle', { model: model.name || model.id })),
        receipt ? h('div', { className: 'ac-stack', 'aria-live': 'polite' },
          receipt.ok
            ? h('p', { className: 'ac-feedback', 'data-tone': 'ok' }, t('test.success', { model: receipt.model, latency: formatNumber(receipt.latencyMs), time: formatTime(receipt.testedAt) }))
            : h(ErrorLine, null, t('test.failed', { model: receipt.model, error: displayError({ message: receipt.error || '—', code: receipt.code }, t) })),
          receipt.reply ? h('pre', { id: replyId, className: 'ac-reply', 'aria-label': t('test.reply') }, receipt.reply) : null,
          h('div', { className: 'ac-actions' }, h(Button, { autoFocus: true, onClick: close }, t('close')))
        ) : h(React.Fragment, null,
          h('p', { id: noticeId, className: '' }, typeof model.creditCostFactor === 'number'
            ? t('test.costNote', { model: model.name || model.id, factor: model.creditCostFactor })
            : t('test.costUnknown')),
          h('div', { className: 'ac-actions' },
            h(Button, { autoFocus: true, disabled: sending, onClick: close }, t('test.cancel')),
            h(Button, { primary: true, disabled: sending, onClick: () => { setSending(true); void confirm().then(result => { setSending(false); if (result) setReceipt(result); else close() }) } }, t(sending ? 'test.running' : 'test.confirm'))
          )
        )
      ))
    }
    /**
     * Pill tabs with one sliding indicator behind equal-width buttons.
     * Panels stay mounted (`hidden`) so switching away from the settings tab does
     * not throw away a half-typed draft.
     */
    function Tabs({ tabs, active, onSelect, t }) {
      const baseId = React.useId()
      const index = Math.max(0, tabs.findIndex(tab => tab.id === active))
      const indicator = useSlidingIndicator(index, tabs.length)
      const move = step => onSelect(tabs[(index + step + tabs.length) % tabs.length].id)
      return h('div', { className: 'ac-tabs-host', ref: indicator.hostRef },
        h('div', { className: '' },
          h('div', { className: 'ac-tabs', role: 'tablist', 'aria-label': t('section.label') },
            indicator.node,
            tabs.map(tab => h('button', {
              key: tab.id,
              type: 'button',
              role: 'tab',
              className: '',
              id: `${baseId}-${tab.id}-tab`,
              'aria-selected': tab.id === active,
              'aria-controls': `${baseId}-${tab.id}-panel`,
              tabIndex: tab.id === active ? 0 : -1,
              onClick: () => onSelect(tab.id),
              onKeyDown: event => {
                if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); move(1) }
                else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); move(-1) }
                else if (event.key === 'Home') { event.preventDefault(); onSelect(tabs[0].id) }
                else if (event.key === 'End') { event.preventDefault(); onSelect(tabs[tabs.length - 1].id) }
              },
            }, tab.label(t))))),
        tabs.map(tab => h('div', {
          key: tab.id,
          role: 'tabpanel',
          id: `${baseId}-${tab.id}-panel`,
          'aria-labelledby': `${baseId}-${tab.id}-tab`,
          className: 'ac-panel',
          hidden: tab.id !== active,
        }, tab.render())))
    }

    /** Usage tab: credits, per-wallet breakdown, last failure and last failover. */
    function UsagePanel({ state, t, language }) {
      const snapshot = state.snapshot
      if (!snapshot) return null
      const wallet = snapshot.wallet
      const usable = balanceUsable(state, Date.now())
      const total = usable && wallet ? formatNumber(wallet.total, language) : '—'
      const wallets = usable && wallet && Array.isArray(wallet.visible) ? wallet.visible : []
      const updated = snapshot.walletUpdatedAt
        ? t('credits.updated', { time: formatTime(snapshot.walletUpdatedAt, language) })
        : t('credits.unknown')
      return h(React.Fragment, null,
        h(Section, { title: t('credits.title'), note: updated },
          h('div', { className: 'ac-stats' },
            h('div', { className: 'ac-stat' },
              h('strong', null, total),
              h('span', { className: 'ac-muted' }, t('credits.total'))),
            h('div', { className: 'ac-stat' },
              h('strong', null, String(wallets.length)),
              h('span', { className: 'ac-muted' }, t('credits.title'))),
            h('div', { className: 'ac-stat' },
              h('strong', null, wallet && wallet.hasSubscription ? t('credits.subscription') : '—'),
              h('span', { className: 'ac-muted' }, t('credits.subscription')))),
          snapshot.walletStale ? h('p', { className: 'ac-feedback', 'data-tone': 'error' }, t('credits.stale')) : null,
          snapshot.walletError ? h(ErrorLine, null, t('credits.error', { error: snapshot.walletError })) : null,
          wallets.length
            ? h('dl', { className: '' }, wallets.map((entry, position) => h(React.Fragment, { key: String(entry.type) + '-' + position },
            h('dt', null, entry.name || entry.type || '—'),
            h('dd', null, entry.view || formatNumber(entry.balance, language)))))
          : h('p', { className: 'ac-muted' }, t('credits.empty'))),
        snapshot.lastFailure
          ? h(Section, { title: t('connection.lastFailure', { model: snapshot.lastFailure.model || '—', message: '' }) },
            h(ErrorLine, null, snapshot.lastFailure.message))
          : null,
        snapshot.lastFailover
          ? h(Section, { title: t('connection.failover', snapshot.lastFailover) })
          : null
      )
    }

    function ConnectionCard(props) {
      const { store, t, locale } = props
      const state = useStore(store, true)
      const language = useLanguage(locale)
      const snapshot = state.snapshot
      const [draftState, setDraft] = React.useState(null)
      const [validation, setValidation] = React.useState(null)
      const [tab, setTab] = React.useState('account')
      const intervalId = React.useId()
      const intervalHelp = React.useId()
      const positionId = React.useId()
      const dirty = !!draftState && JSON.stringify(draftState.value) !== JSON.stringify(draftState.base)
      React.useEffect(() => {
        if (snapshot && !dirty) {
          const next = copySettings(snapshot.settings)
          setDraft({ value: next, base: next })
        }
      }, [snapshot && snapshot.settings, dirty])
      const update = (field, value) => {
        setDraft(current => ({ ...current, value: { ...current.value, [field]: value } }))
        setValidation(null)
        store.clearNotice()
      }
      const disabled = !snapshot || !snapshot.canSave || state.action !== null || !fresh(state, Date.now())
      const reset = () => {
        const next = copySettings(snapshot.settings)
        setDraft({ value: next, base: next })
        setValidation(null)
        store.clearNotice()
      }
      const save = async () => {
        let patch
        try { patch = draftPatch(draftState.value, draftState.base) } catch (error) {
          setValidation(error.code === 'interval' ? t('error.interval') : t('error.context', { model: error.message }))
          return
        }
        const result = await store.saveSettings(patch)
        if (result) {
          const next = copySettings(result.settings)
          setDraft({ value: next, base: next })
          setValidation(null)
        }
      }
      // Card + tabs, following the layout of the CodeArts connector: one bordered
      // card whose header carries the status, and a tab strip over the body.
      const tabs = snapshot ? [
        {
          id: 'account',
          label: translate => translate('account.label'),
          render: () => h(AccountSection, { state, store, t, language }),
        },
        {
          id: 'usage',
          label: translate => translate('credits.title'),
          render: () => h(UsagePanel, { state, t, language }),
        },
        {
          id: 'models',
          label: translate => translate('catalog.label'),
          render: () => h(ModelEditor, { state, store, dirty, snapshot, draft: draftState ? draftState.value : copySettings(snapshot.settings), update, disabled, t, language }),
        },
        {
          id: 'settings',
          label: translate => translate('settings.title'),
          render: () => draftState ? h('div', { className: 'ac-stack' },
            h('label', { className: 'ac-check' }, h(Switch, { label: t('settings.autoFailover'), checked: draftState.value.autoFailover, disabled, onChange: value => update('autoFailover', value) }), h('span', null, t('settings.autoFailover'))),
            h('label', { className: 'ac-check' }, h(Switch, { label: t('settings.composerCredits'), checked: draftState.value.showComposerCredits, disabled, onChange: value => update('showComposerCredits', value) }), h('span', null, t('settings.composerCredits'))),
            h('div', { className: 'ac-row' },
              h('label', { htmlFor: positionId }, t('settings.creditsPosition')),
              h('select', { id: positionId, className: 'ac-field', value: draftState.value.creditsPosition, disabled: disabled || !draftState.value.showComposerCredits, onChange: event => update('creditsPosition', event.target.value) },
                h('option', { value: 'input' }, t('settings.creditsPosition.input')),
                h('option', { value: 'below' }, t('settings.creditsPosition.below')))),
            h('div', { className: 'ac-row' },
              h('label', { htmlFor: intervalId }, t('settings.refreshInterval')),
              h('input', {
                id: intervalId, className: 'ac-field', type: 'number', min: 15, max: 600, step: 1, inputMode: 'numeric',
                'aria-describedby': intervalHelp,
                'aria-invalid': validation !== null && (Number(draftState.value.refreshIntervalSeconds) < 15 || Number(draftState.value.refreshIntervalSeconds) > 600),
                disabled, value: draftState.value.refreshIntervalSeconds,
                onChange: event => update('refreshIntervalSeconds', event.target.value),
              })),
            h('p', { id: intervalHelp, className: '' }, t('settings.refreshHelp')),
            h(ErrorLine, null, validation)
          ) : h('p', { className: 'ac-muted' }, t('loading')),
        },
      ] : []

      return h('section', { className: 'ac-page', 'aria-label': t('section.label'), 'data-autoclaw-connection': true, 'aria-busy': state.loading || state.action !== null },
        h(Style),
        // Hero: identity and status on the left, the account→gateway→models map on
        // the right, so the page's shape reads before any control is touched.
        h('div', { className: 'ac-hero' },
          h('div', null,
            h('div', { className: 'ac-head' },
              h('h2', null, t('title')),
              h('div', { className: 'ac-actions', style: { marginTop: 0 } },
                snapshot ? h(StatusTag, { state, t }) : null,
                h(Button, { onClick: () => { void store.refresh() }, disabled: state.action !== null }, t(state.action === 'refresh' || (snapshot && snapshot.refreshing) ? 'refreshing' : 'refresh')))),
            h('p', { className: 'ac-muted' }, t('description'))),
          h(LinkMap, { t })),

        state.loading && !snapshot ? h('p', { className: 'ac-muted', role: 'status' }, t('loading')) : null,
        state.error && !snapshot ? h(Button, { onClick: () => { void store.load() }, disabled: state.loading }, t('retry')) : null,
        h(Feedback, { state, t }),
        !snapshot || snapshot.canSave ? null : h('p', { className: 'ac-feedback', 'data-tone': 'error' }, t('settings.readOnly')),
        snapshot ? h(Tabs, { tabs, active: tab, onSelect: setTab, t }) : null,
        draftState ? h('div', { className: 'ac-actions' },
          h('span', { className: 'ac-muted', role: 'status' }, dirty ? t('unsaved') : ''),
          h(Button, { disabled: disabled || !dirty, onClick: reset }, t('reset')),
          h(Button, { primary: true, disabled: disabled || !dirty, onClick: () => { void save() } }, t(state.action === 'save' ? 'saving' : 'save')))
          : null
      )
    }
    /** Native dialog top layer escapes the composer's clipping without a second app root. */
    function CreditDialog({ state, store, t, language, close, trigger }) {
      const ref = React.useRef(null)
      const titleId = React.useId()
      React.useEffect(() => {
        const dialog = ref.current
        const previous = trigger.current
        dialog.showModal()
        return () => {
          if (dialog.open) dialog.close()
          if (previous && previous.isConnected) previous.focus()
        }
      }, [])
      return h('dialog', {
        ref, className: 'ac-dialog', 'aria-labelledby': titleId,
        onCancel: event => { event.preventDefault(); close() }, onClose: close,
        onClick: event => {
          if (event.target !== event.currentTarget) return
          const rect = event.currentTarget.getBoundingClientRect()
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close()
        },
      }, h('div', { className: 'ac-stack' },
        h('div', { className: 'ac-head' }, h('h3', { id: titleId, className: '' }, t('credits.open')), h(Button, { autoFocus: true, onClick: close }, t('close'))),
        h(StatusTag, { state, t }),
        h(Feedback, { state, t }),
        state.snapshot && state.snapshot.account ? h('p', { className: 'ac-muted' }, state.snapshot.account.label || state.snapshot.account.phone || state.snapshot.account.accountKey) : null,
        state.snapshot && (!state.snapshot.signedIn || expired(state.snapshot, Date.now())) ? h('p', { className: 'ac-feedback', 'data-tone': 'error' }, t('connection.loginHint')) : null,
        h(Credits, { state, t, language }),
        h('p', { className: 'ac-muted' }, t('credits.settingsHint')),
        h(Button, { onClick: () => { void store.refresh() }, disabled: state.action !== null }, t(state.action === 'refresh' ? 'refreshing' : 'refresh'))
      ))
    }
    function ComposerCredits(props) {
      const selection = props.useProjection ? props.useProjection('modelSelection') : undefined
      const active = selectedProvider(selection) === PROVIDER
      const { store, locale, t } = props
      const state = useStore(store, active)
      const language = useLanguage(locale)
      const [open, setOpen] = React.useState(false)
      const trigger = React.useRef(null)
      const snapshot = state.snapshot
      const visible = active && creditsShown(snapshot) && creditsPositionOf(snapshot) === 'input'
      React.useEffect(() => { if (!visible) setOpen(false) }, [visible])
      if (!visible) return null
      const credits = balanceUsable(state, Date.now()) && snapshot.wallet ? formatNumber(snapshot.wallet.total, language) : '—'
      return h(React.Fragment, null,
        h(Style),
        h('button', { type: 'button', ref: trigger, className: 'ac-badge', 'data-autoclaw-credits': true, 'aria-label': t('credits.open'), 'aria-haspopup': 'dialog', 'aria-expanded': open, title: t('credits.open'), onClick: () => setOpen(value => !value) }, 'AutoClaw · ' + t('credits.badge', { credits })),
        open ? h(CreditDialog, { state, store, t, language, trigger, close: () => setOpen(false) }) : null
      )
    }
    /** Second seat for the 'below' position: same badge and dialog under the composer card. */
    function DockCredits(props) {
      const selection = props.useProjection ? props.useProjection('modelSelection') : undefined
      const active = selectedProvider(selection) === PROVIDER
      const { store, locale, t } = props
      const state = useStore(store, active)
      const language = useLanguage(locale)
      const [open, setOpen] = React.useState(false)
      const trigger = React.useRef(null)
      const snapshot = state.snapshot
      const visible = active && creditsShown(snapshot) && creditsPositionOf(snapshot) === 'below'
      React.useEffect(() => { if (!visible) setOpen(false) }, [visible])
      if (!visible) return null
      const credits = balanceUsable(state, Date.now()) && snapshot.wallet ? formatNumber(snapshot.wallet.total, language) : '—'
      return h(React.Fragment, null,
        h(Style),
        h('span', { className: 'ac-dock-entry' },
          h('button', { type: 'button', ref: trigger, className: 'ac-badge', 'data-autoclaw-credits': true, 'aria-label': t('credits.open'), 'aria-haspopup': 'dialog', 'aria-expanded': open, title: t('credits.open'), onClick: () => setOpen(value => !value) }, 'AutoClaw · ' + t('credits.badge', { credits })),
          open ? h(CreditDialog, { state, store, t, language, trigger, close: () => setOpen(false) }) : null
        )
      )
    }

    function SettingsSectionIcon(props) {
      const edge = typeof props.size === 'number' && props.size > 0 ? props.size : 16
      return h('svg', {
        width: edge, height: edge, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: false,
        style: { display: 'block', opacity: props.active === false ? 0.75 : 1 },
      },
      h('path', { d: 'M7.8 7.8 10.6 10.6M13.4 13.4 16.2 16.2M16.2 7.8 13.4 10.6M10.6 13.4 7.8 16.2' }),
      h('circle', { cx: 6, cy: 6, r: 2.1 }),
      h('circle', { cx: 18, cy: 6, r: 2.1 }),
      h('circle', { cx: 6, cy: 18, r: 2.1 }),
      h('circle', { cx: 18, cy: 18, r: 2.1 }))
    }

    function apply(ctx) {
      const store = createStatusStore()
      ctx.effect(() => () => store.dispose(), 'autoclaw: requests and shared polling')
      ctx.effect(() => ctx.locale.register(NS, COPY), 'autoclaw: locale dictionaries')
      const t = ctx.locale.bind(NS)
      const inject = () => ({ store, t, locale: ctx.locale })
      function register(slot, options, component) {
        ctx.slots.inject(slot, () => {
          try { return ctx.slots.register({ name: slot, locale: NS, inject, ...options }, component) }
          catch (error) { console.error('[dsh-connect-autoclaw] slot registration failed: ' + slot, error); return () => {} }
        })
      }
      function registerSettingsSection() {
        try {
          ctx.slots.inject('settings.section', () => {
            const disposers = []
            disposers.push(ctx.slots.register({
              name: 'settings.section',
              id: PACKAGE,
              order: 32,
              label: () => t('section.label'),
              locale: NS,
              inject: () => ({ store, t, locale: ctx.locale, surface: 'section' }),
            }, ConnectionCard))
            try {
              const iconDisposer = ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
                name: 'settings.section.icon', id: PACKAGE, locale: NS,
              }, SettingsSectionIcon))
              if (typeof iconDisposer === 'function') disposers.push(iconDisposer)
            } catch (error) {
              console.error('[dsh-connect-autoclaw] settings.section.icon failed to register (page still renders):', error)
            }
            return () => { for (const dispose of disposers) try { if (typeof dispose === 'function') dispose() } catch {} }
          })
        } catch (error) {
          console.error('[dsh-connect-autoclaw] settings.section failed to register:', error)
        }
      }
      registerSettingsSection()
      // Two seats, one visible at a time: the Host's modelSelection projection owns
      // visibility; creditsPosition picks the input-bar badge or the dock pill below.
      register('conversation.input.left', { id: 'autoclaw-credits', order: 30 }, ComposerCredits)
      register('conversation.composer.dock', { id: 'autoclaw-credits-below', order: 2 }, DockCredits)
    }
    return {
      name: 'dsh-connect-autoclaw-client', inject: ['slots', 'locale'], apply,
      // Small non-renderer contracts also used by regression tests.
      createStatusStore, selectedProvider, formatNumber, intervalOf, expired, fresh, connected, balanceUsable,
      copySettings, draftPatch, toggleId, creditsPositionOf, creditsShown, locales: COPY,
    }
  },
})
