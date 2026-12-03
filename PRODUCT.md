# PRODUCT

## What this is

`dsh-connect-autoclaw` is a DeepSeek Harness provider plugin. It registers the models of a
locally signed-in AutoClaw desktop account as an `autoclaw` provider route, so a DSH user can
pick those models in the model picker without an API key.

## Who it is for

One person, on their own Windows machine, who already uses both DSH and the AutoClaw desktop
app. They are technically capable but are not administering a fleet. They open the settings
page to answer one of four questions and then leave.

## The four questions the settings page answers

1. **Am I connected?** Which account is in use, and is its sign-in still valid?
2. **How much credit is left?** One number, and whether it is current.
3. **Which models can I use?** The catalog, with per-model switches.
4. **How does it behave?** Failover, credits placement, refresh cadence.

## Modes

**Operate.** This is a settings surface inside a tool. The visitor is completing a task, not
being persuaded. Scanability, consistency, and the real usage scene outrank expression.

## Constraints that are not negotiable

- **Credentials stay local.** The plugin reads the AutoClaw credential store; it does not
  export, upload, or print tokens. Error messages are redacted.
- **Spending is explicit.** A real model call costs upstream credits. Any action that spends
  must be an explicit, confirmed user act, never an automatic background probe.
- **Unknown is not zero.** An unknown balance renders as a dash. A stale balance is labelled
  stale or withheld, never presented as current.
- **No invented surface.** Every field shown comes from a real upstream response. Features
  without a verified contract are absent rather than faked.
- **Theme-owned colour.** Colour comes from `--dsw-*` tokens only, so the page follows the
  host theme in light and dark.

## Login (added this round)

The page now offers in-panel sign-in rather than only rescanning the desktop app.

Verified upstream contract (read from the installed AutoClaw client, `dist/main.cjs`):

| Purpose | Endpoint |
|---|---|
| SMS gate config | `POST /userapi/v1/agent-send-code-captcha-config` |
| Send SMS | `POST /userapi/v1/agent-send-code` `{phone, ali_captcha_verify_param?}` |
| Sign in with code | `POST /userapi/v1/agent-login` `{phone, code}` |
| OAuth URL (WeChat) | `POST /userapi/overseasv1/zai-oauth-url` `{navigate_uri, ali_captcha_verify_param?}` |
| Exchange OAuth code | `POST /userapi/overseasv1/zai-oauth-login` `{code, state, navigate_uri}` |
| Refresh | `POST /userapi/v1/refresh`, fallback `POST /userapi/v1/agent-refresh` |

The captcha gate is currently **enabled** (`captcha_supplier: aliyun`, region `cn`), so both
SMS and WeChat paths must obtain an `ali_captcha_verify_param` first. The captcha SDK is loaded
in the browser from Alibaba's CDN, the same way the reference connector loads GeeTest.

## What this product is not

Not a credit reseller, not a multi-tenant gateway, not a check-in bot. It does not invent
features the upstream has not documented.
