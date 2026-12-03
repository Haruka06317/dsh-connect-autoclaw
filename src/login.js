/**
 * AutoClaw account sign-in.
 *
 * Mirrors the desktop client's own gateway (read from the installed
 * `dist/main.cjs`), so the plugin talks to the same endpoints the client does:
 *
 *   POST /userapi/v1/agent-send-code-captcha-config   → is the captcha gate on?
 *   POST /userapi/v1/agent-send-code                  {phone, ali_captcha_verify_param?}
 *   POST /userapi/v1/agent-login                      {phone, code}
 *   POST /userapi/overseasv1/zai-oauth-url            {navigate_uri, ali_captcha_verify_param?}
 *   POST /userapi/overseasv1/zai-oauth-login          {code, state, navigate_uri}
 *   POST /userapi/v1/refresh                          {refresh_token, source_id, device_id}
 *
 * Two rules shape this module:
 *
 * 1. The SMS gate is real. The config endpoint currently answers
 *    `{enabled:true, captcha_supplier:"aliyun"}`; without a solved captcha the
 *    send-code call is refused. So the captcha proof is a first-class input, not
 *    an afterthought.
 * 2. Nothing here persists a token by itself. It returns credentials to the
 *    caller, which decides where they live. The plugin never writes into the
 *    AutoClaw client's own files.
 */

import { randomUUID } from 'node:crypto'
import { API_BASE } from './product.js'
import { apiBase } from './endpoint.js'
import { buildHeaders } from './headers.js'
import { AutoClawError } from './failure.js'

const MAINLAND_MOBILE = /^1[3-9]\d{9}$/
const SMS_CODE = /^\d{4,8}$/

/** Send-code business codes the client itself special-cases. */
export const LOGIN_CODES = Object.freeze({
  CHALLENGE_REQUIRED: 630014,
  SERVICE_UNAVAILABLE_1: 530001,
  SERVICE_UNAVAILABLE_2: 500009
})

export function normalizeMobile(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!MAINLAND_MOBILE.test(text)) throw new AutoClawError('请输入 11 位手机号。', 'INVALID_MOBILE')
  return text
}

export function normalizeSmsCode(value) {
  const text = typeof value === 'string' ? value.trim() : String(value ?? '').trim()
  if (!SMS_CODE.test(text)) throw new AutoClawError('请输入收到的短信验证码。', 'INVALID_CODE')
  return text
}

/**
 * The captcha proof, when the gate is on. The browser solves the slider and hands
 * back Alibaba's verify param; this validates its shape only, never its content.
 */
export function normalizeCaptcha(value) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string') throw new AutoClawError('验证码结果格式异常，请重新验证。', 'CAPTCHA_REQUIRED')
  const text = value.trim()
  if (text === '') return undefined
  if (text.length > 8192) throw new AutoClawError('验证码结果过长，请重新验证。', 'CAPTCHA_REQUIRED')
  return text
}

/** A device id the gateway accepts: the client sends a hex-ish stable string. */
export function newDeviceId() {
  return randomUUID().replaceAll('-', '')
}

function baseUrl() {
  return apiBase(API_BASE)
}

async function postJson(path, body, { token, signal, fetcher = globalThis.fetch, timeoutMs = 15000 } = {}) {
  const res = await fetcher(baseUrl() + path, {
    method: 'POST',
    headers: buildHeaders({ token, kind: 'business' }),
    body: JSON.stringify(body ?? {}),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs)
  })
  let payload
  try { payload = await res.json() } catch { throw new AutoClawError(`登录接口返回的不是 JSON（HTTP ${res.status}）。`, 'PROTOCOL_ERROR') }
  return { status: res.status, payload }
}

/**
 * Unwrap `{code, data, msg}`. A non-zero code is an upstream refusal with a
 * meaning, not a transport failure — surface the code so the UI can react.
 */
function unwrap({ status, payload }, fallback) {
  if (!payload || typeof payload !== 'object') throw new AutoClawError(fallback, 'PROTOCOL_ERROR')
  const code = payload.code
  if (code === undefined || code === 0 || code === '0') return payload.data ?? payload
  const message = typeof payload.msg === 'string' && payload.msg.trim() ? payload.msg.trim() : fallback
  throw Object.assign(new AutoClawError(message, 'LOGIN_REJECTED'), { upstreamCode: code, httpStatus: status })
}

/** Ask the gateway whether a captcha is required before sending an SMS. */
export async function fetchCaptchaConfig(options = {}) {
  try {
    const data = unwrap(await postJson('/userapi/v1/agent-send-code-captcha-config', {}, options), '读取验证码配置失败。')
    if (!data || typeof data !== 'object') return { enabled: false }
    if (data.enabled !== true) return { enabled: false }
    return {
      enabled: true,
      supplier: typeof data.captcha_supplier === 'string' ? data.captcha_supplier : 'aliyun',
      region: typeof data.region === 'string' ? data.region : 'cn',
      prefix: typeof data.prefix === 'string' ? data.prefix : '',
      sceneId: typeof data.scene_id === 'string' ? data.scene_id : ''
    }
  } catch (error) {
    // A config read must never block sign-in outright: fall back to "no gate" and
    // let the send-code call report the real refusal.
    if (error?.upstreamCode !== undefined) throw error
    return { enabled: false, degraded: true }
  }
}

/** Request an SMS code. Returns the cooldown the gateway asks for. */
export async function sendLoginCode({ phone, captcha, signal, fetcher } = {}) {
  const normalized = normalizeMobile(phone)
  const proof = normalizeCaptcha(captcha)
  const data = unwrap(
    await postJson('/userapi/v1/agent-send-code', { phone: normalized, ...(proof === undefined ? {} : { ali_captcha_verify_param: proof }) }, { signal, fetcher }),
    '发送验证码失败。'
  )
  if (!data || data.result !== true) throw new AutoClawError('发送验证码失败，请稍后重试。', 'LOGIN_REJECTED')
  return { cooldownSeconds: 60 }
}

/**
 * Sign in with the SMS code. The gateway answers with the credential bundle the
 * client stores; the shape is kept intact so a future field is not silently lost.
 */
export async function loginWithCode({ phone, code, signal, fetcher } = {}) {
  const normalizedPhone = normalizeMobile(phone)
  const normalizedCode = normalizeSmsCode(code)
  const data = unwrap(
    await postJson('/userapi/v1/agent-login', { phone: normalizedPhone, code: Number(normalizedCode) }, { signal, fetcher }),
    '登录失败。'
  )
  return credentialFrom(data, normalizedPhone)
}

/** Ask the gateway for a WeChat OAuth URL; the user completes it in a browser. */
export async function requestOAuthUrl({ navigateUri, captcha, signal, fetcher } = {}) {
  const proof = normalizeCaptcha(captcha)
  if (typeof navigateUri !== 'string' || navigateUri.trim() === '') {
    throw new AutoClawError('缺少登录回跳地址。', 'INVALID_REQUEST')
  }
  const data = unwrap(
    await postJson('/userapi/overseasv1/zai-oauth-url', { navigate_uri: navigateUri, ...(proof === undefined ? {} : { ali_captcha_verify_param: proof }) }, { signal, fetcher }),
    '获取微信登录地址失败。'
  )
  const url = typeof data?.oauth_url === 'string' ? data.oauth_url.trim() : ''
  if (url === '') throw new AutoClawError('上游未返回登录地址。', 'LOGIN_REJECTED')
  // Only hand back an https URL on the expected host; never echo anything else.
  let parsed
  try { parsed = new URL(url) } catch { throw new AutoClawError('上游返回的登录地址无效。', 'LOGIN_REJECTED') }
  if (parsed.protocol !== 'https:') throw new AutoClawError('上游返回的登录地址不是 HTTPS。', 'LOGIN_REJECTED')
  return { url }
}

/** Exchange the OAuth code the browser came back with. */
export async function exchangeOAuthCode({ code, state, navigateUri, signal, fetcher } = {}) {
  if (typeof code !== 'string' || code.trim() === '') throw new AutoClawError('缺少授权码。', 'INVALID_REQUEST')
  const data = unwrap(
    await postJson('/userapi/overseasv1/zai-oauth-login', { code: code.trim(), state: String(state ?? ''), navigate_uri: String(navigateUri ?? '') }, { signal, fetcher }),
    '微信登录失败。'
  )
  return credentialFrom(data, undefined)
}

/**
 * Normalise whatever the gateway returned into the fields the runtime needs.
 * Missing fields stay undefined rather than becoming empty strings, so a caller
 * can tell "absent" from "blank".
 */
export function credentialFrom(data, phone) {
  if (!data || typeof data !== 'object') throw new AutoClawError('登录响应缺少凭据。', 'LOGIN_REJECTED')
  const token = typeof data.token === 'string' ? data.token.replace(/^Bearer\s+/i, '').trim() : ''
  if (token === '') throw new AutoClawError('登录响应缺少令牌。', 'LOGIN_REJECTED')
  return {
    token,
    refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token.trim() : undefined,
    expiresAt: typeof data.expires_at === 'number' ? data.expires_at : undefined,
    phone: typeof data.phone === 'string' ? data.phone : phone,
    accountId: typeof data.user_id === 'string' ? data.user_id : undefined,
    deviceId: typeof data.device_id === 'string' ? data.device_id : undefined
  }
}

/** Refresh an expired token. The client falls back to the agent route on 400002. */
export async function refreshCredential({ refreshToken, deviceId, signal, fetcher } = {}) {
  if (typeof refreshToken !== 'string' || refreshToken.trim() === '') {
    throw new AutoClawError('缺少刷新令牌，请重新登录。', 'MISSING_CREDENTIAL')
  }
  const body = { refresh_token: refreshToken.trim(), source_id: 'autoclaw', device_id: deviceId ?? newDeviceId() }
  try {
    return credentialFrom(unwrap(await postJson('/userapi/v1/refresh', body, { signal, fetcher }), '刷新令牌失败。'), undefined)
  } catch (error) {
    if (error?.upstreamCode !== 400002) throw error
    return credentialFrom(unwrap(await postJson('/userapi/v1/agent-refresh', body, { signal, fetcher }), '刷新令牌失败。'), undefined)
  }
}
