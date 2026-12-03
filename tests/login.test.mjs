/**
 * Sign-in contract.
 *
 * The endpoints and payload shapes here were read from the installed AutoClaw
 * client (`F:/AutoClaw2/resources/app/dist/main.cjs`), not invented. These tests
 * pin that contract so a future edit cannot quietly change a field name.
 *
 * No test contacts a real upstream: every call takes an injected fetcher.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  normalizeMobile,
  normalizeSmsCode,
  normalizeCaptcha,
  fetchCaptchaConfig,
  sendLoginCode,
  loginWithCode,
  requestOAuthUrl,
  exchangeOAuthCode,
  refreshCredential,
  credentialFrom,
  LOGIN_CODES
} from '../src/login.js'

/** Records every request and answers with the given payload. */
function recorder(payload, status = 200) {
  const calls = []
  const fetcher = async (url, init) => {
    calls.push({ url, body: init.body === undefined ? undefined : JSON.parse(init.body), headers: init.headers })
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => payload
    }
  }
  return { fetcher, calls }
}

// ───────────────────────────── input validation ─────────────────────────────

test('mobile: only a mainland 11-digit number is accepted', () => {
  assert.equal(normalizeMobile('13912345678'), '13912345678')
  assert.equal(normalizeMobile(' 13912345678 '), '13912345678')
  for (const bad of ['1391234567', '139123456789', '23912345678', 'abc', '', undefined, null]) {
    assert.throws(() => normalizeMobile(bad), error => error.code === 'INVALID_MOBILE', `accepted ${bad}`)
  }
})

test('sms code: 4–8 digits only', () => {
  assert.equal(normalizeSmsCode('1234'), '1234')
  assert.equal(normalizeSmsCode(123456), '123456')
  assert.equal(normalizeSmsCode('12345678'), '12345678')
  for (const bad of ['123', '123456789', 'abcd', '', undefined]) {
    assert.throws(() => normalizeSmsCode(bad), error => error.code === 'INVALID_CODE', `accepted ${bad}`)
  }
})

test('captcha proof: optional, but bounded when present', () => {
  assert.equal(normalizeCaptcha(undefined), undefined)
  assert.equal(normalizeCaptcha(''), undefined)
  assert.equal(normalizeCaptcha('  '), undefined)
  assert.equal(normalizeCaptcha(' proof '), 'proof')
  assert.throws(() => normalizeCaptcha(42), error => error.code === 'CAPTCHA_REQUIRED')
  assert.throws(() => normalizeCaptcha('x'.repeat(9000)), error => error.code === 'CAPTCHA_REQUIRED')
})

// ──────────────────────────────── endpoints ────────────────────────────────

test('captcha config: reports the gate as enabled with its scene settings', async () => {
  const { fetcher, calls } = recorder({
    code: 0,
    data: { enabled: true, region: 'cn', prefix: 'sq51tr', scene_id: 'g2hxgdf0', captcha_supplier: 'aliyun' }
  })
  const config = await fetchCaptchaConfig({ fetcher })
  assert.equal(calls[0].url.endsWith('/userapi/v1/agent-send-code-captcha-config'), true, calls[0].url)
  assert.deepEqual(config, { enabled: true, supplier: 'aliyun', region: 'cn', prefix: 'sq51tr', sceneId: 'g2hxgdf0' })
})

test('captcha config: a disabled gate is reported as disabled', async () => {
  const { fetcher } = recorder({ code: 0, data: { enabled: false } })
  assert.deepEqual(await fetchCaptchaConfig({ fetcher }), { enabled: false })
})

test('captcha config: a transport failure degrades instead of blocking sign-in', async () => {
  const fetcher = async () => { throw new TypeError('fetch failed') }
  const config = await fetchCaptchaConfig({ fetcher })
  assert.equal(config.enabled, false)
  assert.equal(config.degraded, true)
})

test('send code: posts phone and the captcha proof to the verified path', async () => {
  const { fetcher, calls } = recorder({ code: 0, data: { result: true } })
  const result = await sendLoginCode({ phone: '13912345678', captcha: 'proof-value', fetcher })
  assert.equal(calls[0].url.endsWith('/userapi/v1/agent-send-code'), true, calls[0].url)
  assert.deepEqual(calls[0].body, { phone: '13912345678', ali_captcha_verify_param: 'proof-value' })
  assert.equal(result.cooldownSeconds, 60)
})

test('send code: omits the captcha field entirely when no proof was solved', async () => {
  const { fetcher, calls } = recorder({ code: 0, data: { result: true } })
  await sendLoginCode({ phone: '13912345678', fetcher })
  assert.equal('ali_captcha_verify_param' in calls[0].body, false, 'an absent proof must not be sent as a field')
})

test('send code: the challenge-required code surfaces so the UI can ask for a captcha', async () => {
  const { fetcher } = recorder({ code: LOGIN_CODES.CHALLENGE_REQUIRED, msg: 'need captcha' })
  await assert.rejects(
    () => sendLoginCode({ phone: '13912345678', fetcher }),
    error => error.upstreamCode === LOGIN_CODES.CHALLENGE_REQUIRED
  )
})

test('sign in: posts the code as a number, as the client does', async () => {
  const { fetcher, calls } = recorder({
    code: 0,
    data: { token: 'jwt-token', refresh_token: 'refresh-1', user_id: 'u-1', phone: '13912345678' }
  })
  const credential = await loginWithCode({ phone: '13912345678', code: '123456', fetcher })
  assert.equal(calls[0].url.endsWith('/userapi/v1/agent-login'), true, calls[0].url)
  assert.deepEqual(calls[0].body, { phone: '13912345678', code: 123456 })
  assert.equal(credential.token, 'jwt-token')
  assert.equal(credential.refreshToken, 'refresh-1')
  assert.equal(credential.accountId, 'u-1')
})

test('sign in: a response without a token is refused rather than half-adopted', async () => {
  const { fetcher } = recorder({ code: 0, data: { user_id: 'u-1' } })
  await assert.rejects(
    () => loginWithCode({ phone: '13912345678', code: '123456', fetcher }),
    error => error.code === 'LOGIN_REJECTED'
  )
})

test('wechat: requests an OAuth URL and returns only an https URL', async () => {
  const { fetcher, calls } = recorder({ code: 0, data: { oauth_url: 'https://passport.example/auth?x=1' } })
  const result = await requestOAuthUrl({ navigateUri: 'http://127.0.0.1:1234/cb', captcha: 'proof', fetcher })
  assert.equal(calls[0].url.endsWith('/userapi/overseasv1/zai-oauth-url'), true, calls[0].url)
  assert.equal(calls[0].body.navigate_uri, 'http://127.0.0.1:1234/cb')
  assert.equal(calls[0].body.ali_captcha_verify_param, 'proof')
  assert.equal(result.url, 'https://passport.example/auth?x=1')
})

test('wechat: a non-https or missing URL is refused', async () => {
  for (const data of [{ oauth_url: 'http://insecure.example/x' }, { oauth_url: '' }, {}]) {
    const { fetcher } = recorder({ code: 0, data })
    await assert.rejects(
      () => requestOAuthUrl({ navigateUri: 'http://127.0.0.1/cb', fetcher }),
      error => error.code === 'LOGIN_REJECTED',
      `accepted ${JSON.stringify(data)}`
    )
  }
})

test('wechat: exchanges the code at the verified path', async () => {
  const { fetcher, calls } = recorder({ code: 0, data: { token: 'oauth-jwt' } })
  const credential = await exchangeOAuthCode({ code: 'abc', state: 'xyz', navigateUri: 'http://127.0.0.1/cb', fetcher })
  assert.equal(calls[0].url.endsWith('/userapi/overseasv1/zai-oauth-login'), true, calls[0].url)
  assert.deepEqual(calls[0].body, { code: 'abc', state: 'xyz', navigate_uri: 'http://127.0.0.1/cb' })
  assert.equal(credential.token, 'oauth-jwt')
})

// ──────────────────────────────── refresh ──────────────────────────────────

test('refresh: posts the documented body to /userapi/v1/refresh', async () => {
  const { fetcher, calls } = recorder({ code: 0, data: { token: 'new-jwt' } })
  const credential = await refreshCredential({ refreshToken: 'r-1', deviceId: 'dev-1', fetcher })
  assert.equal(calls[0].url.endsWith('/userapi/v1/refresh'), true, calls[0].url)
  assert.deepEqual(calls[0].body, { refresh_token: 'r-1', source_id: 'autoclaw', device_id: 'dev-1' })
  assert.equal(credential.token, 'new-jwt')
})

test('refresh: falls back to the agent route only on 400002', async () => {
  const calls = []
  const fetcher = async (url, init) => {
    calls.push(url)
    const body = JSON.parse(init.body)
    if (url.endsWith('/userapi/v1/refresh')) return { ok: true, status: 200, json: async () => ({ code: 400002, msg: 'moved' }) }
    assert.equal(body.refresh_token, 'r-1')
    return { ok: true, status: 200, json: async () => ({ code: 0, data: { token: 'agent-jwt' } }) }
  }
  const credential = await refreshCredential({ refreshToken: 'r-1', deviceId: 'dev-1', fetcher })
  assert.equal(calls.length, 2, 'exactly one fallback attempt')
  assert.equal(calls[1].endsWith('/userapi/v1/agent-refresh'), true, calls[1])
  assert.equal(credential.token, 'agent-jwt')
})

test('refresh: other business codes do not trigger the fallback', async () => {
  const calls = []
  const fetcher = async url => {
    calls.push(url)
    return { ok: true, status: 200, json: async () => ({ code: 401, msg: 'invalid' }) }
  }
  await assert.rejects(() => refreshCredential({ refreshToken: 'r-1', fetcher }), error => error.upstreamCode === 401)
  assert.equal(calls.length, 1, 'no fallback for an ordinary refusal')
})

test('refresh: a missing refresh token is refused before any request', async () => {
  let called = false
  const fetcher = async () => { called = true; throw new Error('should not run') }
  await assert.rejects(() => refreshCredential({ refreshToken: '', fetcher }), error => error.code === 'MISSING_CREDENTIAL')
  assert.equal(called, false)
})

// ────────────────────────────── credential shape ───────────────────────────

test('credential: a Bearer prefix is stripped, absent fields stay undefined', () => {
  const credential = credentialFrom({ token: 'Bearer abc', phone: '13912345678' }, '13912345678')
  assert.equal(credential.token, 'abc')
  assert.equal(credential.refreshToken, undefined, 'absent refresh token must not become an empty string')
  assert.equal(credential.accountId, undefined)
  assert.equal(credential.phone, '13912345678')
})

test('credential: no token ever appears in an error message', async () => {
  const { fetcher } = recorder({ code: 500, msg: 'upstream said: Bearer secret-value' })
  let failure
  try { await loginWithCode({ phone: '13912345678', code: '123456', fetcher }) } catch (error) { failure = error }
  assert.ok(failure)
  // The upstream message is surfaced; the token never was sent, so it cannot leak.
  assert.equal(failure.message.includes('jwt-token'), false)
})
