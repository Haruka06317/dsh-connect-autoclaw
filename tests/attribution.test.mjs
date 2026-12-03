/**
 * Request-attribution regression.
 *
 * The provider contract requires every outbound request to carry the harness
 * identity. AutoClaw additionally fingerprints the desktop client's User-Agent,
 * so both must be on the wire in one RFC 9110 product list. These tests pin the
 * composition so a future "cleanup" cannot silently drop either identity.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { buildHeaders, USER_AGENT } from '../src/headers.js'
import { dshUserAgentToken, withAttribution } from '../src/llm.js'

const isProductList = value => typeof value === 'string' && value.length > 0 && !/[\r\n]/.test(value)

test('the harness resolves its own attribution token from the running installation', () => {
  const token = dshUserAgentToken()
  assert.ok(isProductList(token), `not a product token: ${token}`)
  assert.match(token, /^deepseek-harness\/\S+ \(\+https?:\/\/\S+\)/, `unexpected token shape: ${token}`)
})

test('attribution keeps the client identity and appends the harness token', () => {
  const merged = withAttribution(USER_AGENT)
  assert.ok(merged.startsWith(USER_AGENT), 'the client UA must remain first for upstream fingerprinting')
  assert.ok(merged.length > USER_AGENT.length, 'the harness token was not appended')
  assert.ok(merged.includes('deepseek-harness/'), 'the harness identity is missing')
  assert.ok(isProductList(merged), 'the merged value is not a valid header value')
})

test('withAttribution degrades cleanly for empty or missing input', () => {
  const token = dshUserAgentToken()
  // An empty client UA must yield the token alone — never a leading space, which
  // would be an invalid header value.
  assert.equal(withAttribution(''), token)
  assert.equal(withAttribution(undefined), token)
  assert.equal(withAttribution(null), token)
  // Trailing whitespace on a real UA must not survive into the header.
  assert.equal(withAttribution('client/1.0 '), `client/1.0 ${token}`)
})

test('inference headers carry both identities plus the AutoClaw signing set', () => {
  const headers = buildHeaders({ token: 'fixture-token', kind: 'inference', model: 'zai_auto' })
  const ua = headers['User-Agent']
  assert.ok(ua.startsWith(USER_AGENT), 'client UA missing from the inference request')
  assert.ok(ua.includes('deepseek-harness/'), 'harness attribution missing from the inference request')
  assert.equal(headers['X-Authorization'], 'Bearer fixture-token')
  assert.ok(!('Authorization' in headers), 'the inference surface must not send the business Authorization header')
  assert.equal(headers['x-request-model'], 'zai_auto')
  for (const name of ['x-auth-appid', 'x-auth-sign', 'x-auth-timestamp', 'x-channel', 'x-client-type', 'x-product', 'x-version']) {
    assert.ok(headers[name], `missing AutoClaw signing header ${name}`)
  }
})

test('business headers carry both identities and the standard Authorization header', () => {
  const headers = buildHeaders({ token: 'fixture-token', kind: 'business' })
  assert.ok(headers['User-Agent'].includes('deepseek-harness/'), 'harness attribution missing from the business request')
  assert.equal(headers.Authorization, 'Bearer fixture-token')
  assert.ok(!('X-Authorization' in headers), 'the business surface must not send the inference header')
  assert.ok(!('x-session-id' in headers), 'the business surface must not fabricate an inference session')
})

test('a Bearer-prefixed token is normalised once, never double-prefixed', () => {
  const headers = buildHeaders({ token: 'Bearer fixture-token', kind: 'inference' })
  assert.equal(headers['X-Authorization'], 'Bearer fixture-token')
})

test('no attribution value ever contains a credential', () => {
  const headers = buildHeaders({ token: 'secret-token-value', kind: 'inference' })
  assert.ok(!headers['User-Agent'].includes('secret-token-value'), 'the token leaked into the User-Agent')
})
