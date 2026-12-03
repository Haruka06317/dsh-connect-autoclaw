/**
 * Level-2 acceptance: the real plugin against a fake upstream over real HTTP.
 *
 * Everything here goes through the actual wire path — real fetch, real SSE
 * decoding, real header construction, real signing — against a local server that
 * reproduces the upstream's awkward parts: the persona rule, the refusal of a
 * "max_tokens" field, split tool-call frames, and separate business/inference
 * auth headers.
 *
 * The point is to prove the plugin works as a whole, not that each unit works.
 * A unit test cannot catch "the wire path sends the wrong auth header".
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { createFakeUpstream, FIXTURE_MODELS } from '../scripts/fake-upstream.mjs'
import { AutoClawRuntime, createHttpAdapter } from '../index.js'
import { resolveBaseOverride, apiBase } from '../src/endpoint.js'

const MODEL = { id: 'fixture-auto', name: 'Fixture Auto', contextWindow: 131072, maxTokens: 65536, supportsImage: true, creditCostFactor: 0.4 }
const TOKEN = 'fixture-upstream-token'

/** Boots the fake upstream and points the plugin at it for the duration of one test. */
async function withUpstream(fn) {
  const fake = createFakeUpstream({ token: TOKEN })
  const base = await fake.listen()
  const previous = process.env.AUTOCLAW_API_BASE
  process.env.AUTOCLAW_API_BASE = base
  try {
    return await fn({ fake, base })
  } finally {
    if (previous === undefined) delete process.env.AUTOCLAW_API_BASE
    else process.env.AUTOCLAW_API_BASE = previous
    await fake.close()
  }
}

function runtimeWith(overrides = {}) {
  return new AutoClawRuntime({
    scanner: async () => [{ accountKey: 'acct-a', accountId: 'acct-a', token: TOKEN, hasCredential: true, active: true, expiresAt: Date.now() + 3600000 }],
    localCatalog: () => [MODEL],
    persist: async () => {},
    ...overrides
  })
}

// ──────────────────────────── endpoint override ─────────────────────────────

test('endpoint: only loopback overrides are honoured', () => {
  assert.equal(resolveBaseOverride('http://127.0.0.1:8080'), 'http://127.0.0.1:8080')
  assert.equal(resolveBaseOverride('http://localhost:9999'), 'http://localhost:9999')
  assert.equal(resolveBaseOverride('http://[::1]:8080'), 'http://[::1]:8080')
  // Anything off-box is refused: this hook must not become a token exfiltration path.
  assert.equal(resolveBaseOverride('https://evil.example.com'), undefined)
  assert.equal(resolveBaseOverride('http://10.0.0.5:8080'), undefined)
  assert.equal(resolveBaseOverride('http://user:pw@127.0.0.1:8080'), undefined)
  assert.equal(resolveBaseOverride('file:///etc/passwd'), undefined)
  assert.equal(resolveBaseOverride(''), undefined)
  assert.equal(resolveBaseOverride(undefined), undefined)
})

test('endpoint: unset override falls back to the production host', () => {
  const previous = process.env.AUTOCLAW_API_BASE
  delete process.env.AUTOCLAW_API_BASE
  try {
    assert.equal(apiBase('https://production.example'), 'https://production.example')
    process.env.AUTOCLAW_API_BASE = 'http://127.0.0.1:1234'
    assert.equal(apiBase('https://production.example'), 'http://127.0.0.1:1234')
    process.env.AUTOCLAW_API_BASE = 'https://evil.example.com'
    assert.equal(apiBase('https://production.example'), 'https://production.example', 'a non-loopback value must be ignored')
  } finally {
    if (previous === undefined) delete process.env.AUTOCLAW_API_BASE
    else process.env.AUTOCLAW_API_BASE = previous
  }
})

// ───────────────────────────── catalog + wallet ─────────────────────────────

test('e2e: the model catalog is fetched over real HTTP with the business auth header', async () => {
  await withUpstream(async ({ fake }) => {
    const runtime = runtimeWith({ fetchCatalog: undefined })
    try {
      await runtime.refresh({ force: true })
      const snapshot = runtime.snapshot()
      assert.equal(snapshot.catalog.source, 'remote')
      assert.deepEqual(snapshot.models.map(model => model.id).sort(), FIXTURE_MODELS.map(model => model.id).sort())
      assert.ok(fake.seen.catalog > 0, 'the fake upstream never received a catalog request')
      assert.deepEqual(fake.seen.rejected, [], `upstream rejected: ${fake.seen.rejected.join(', ')}`)
    } finally { runtime.dispose() }
  })
})

test('e2e: the wallet is read over real HTTP and unknown values stay unknown', async () => {
  await withUpstream(async ({ fake }) => {
    const runtime = runtimeWith()
    try {
      await runtime.refresh({ force: true })
      const snapshot = runtime.snapshot()
      assert.equal(snapshot.wallet.total, 1234)
      assert.ok(fake.seen.wallet > 0, 'the fake upstream never received a wallet request')
      assert.ok(!fake.seen.rejected.includes('wallet:authorization'))
    } finally { runtime.dispose() }
  })
})

// ─────────────────────────────── streaming ──────────────────────────────────

test('e2e: a streamed reply arrives as ordered chunks with a split tool call', async () => {
  await withUpstream(async ({ fake }) => {
    const runtime = runtimeWith()
    const adapter = createHttpAdapter(runtime)
    try {
      const chunks = []
      for await (const chunk of adapter.stream({
        provider: 'autoclaw', model: 'fixture-auto', messages: [{ role: 'user', content: 'read token.txt' }]
      })) chunks.push(chunk)

      assert.ok(fake.seen.inference > 0, 'no inference request reached the fake upstream')
      assert.deepEqual(fake.seen.rejected, [], `upstream rejected: ${fake.seen.rejected.join(', ')}`)

      // Chunk vocabulary: only the seven documented types may appear.
      const allowed = new Set(['block-start', 'text-delta', 'reasoning-delta', 'tool-call-delta', 'block-end', 'usage', 'finish'])
      for (const chunk of chunks) assert.ok(allowed.has(chunk.type), `unexpected chunk type ${chunk.type}`)

      const text = chunks.filter(c => c.type === 'text-delta').map(c => c.text).join('')
      assert.match(text, /Reading the file/, 'the assistant text never arrived')

      const reasoning = chunks.filter(c => c.type === 'reasoning-delta').map(c => c.text).join('')
      assert.match(reasoning, /thinking about it/, 'the reasoning block never arrived')

      // The tool call was split across two SSE frames; the plugin must reassemble it.
      // Deltas carry an incremental `argumentsDelta`; the assembled value is on block-end.
      const toolDeltas = chunks.filter(c => c.type === 'tool-call-delta')
      assert.ok(toolDeltas.length >= 2, `expected the split call to produce multiple deltas, got ${toolDeltas.length}`)
      for (const delta of toolDeltas) {
        assert.equal(typeof delta.argumentsDelta, 'string', 'argumentsDelta must be a string per the host contract')
        assert.equal(typeof delta.id, 'string', 'tool-call-delta id must be a string per the host contract')
      }
      const streamedArgs = toolDeltas.map(c => c.argumentsDelta).join('')
      assert.deepEqual(JSON.parse(streamedArgs), { path: 'token.txt' }, 'the concatenated deltas do not form the original arguments')

      const toolBlock = chunks.find(c => c.type === 'block-end' && c.block?.type === 'tool-call')
      assert.ok(toolBlock, 'no tool-call block-end was emitted')
      assert.equal(toolBlock.block.name, 'read')
      assert.equal(toolBlock.block.id, 'call_fixture')
      assert.deepEqual(JSON.parse(toolBlock.block.arguments), { path: 'token.txt' }, 'the assembled tool arguments are wrong')

      const usage = chunks.find(c => c.type === 'usage')
      assert.ok(usage, 'no usage chunk was emitted')
      assert.equal(usage.usage.outputTokens, 24)
      assert.equal(usage.usage.cacheReadTokens, 100, 'cached prompt tokens were not reported')

      const finish = chunks.at(-1)
      assert.equal(finish.type, 'finish')
      assert.equal(finish.reason.kind, 'tool-calls')
    } finally { runtime.dispose() }
  })
})

test('e2e: the wire request carries the persona, omits max_tokens, and signs correctly', async () => {
  await withUpstream(async ({ fake }) => {
    const runtime = runtimeWith()
    const adapter = createHttpAdapter(runtime)
    try {
      for await (const _ of adapter.stream({ provider: 'autoclaw', model: 'fixture-auto', messages: [{ role: 'user', content: 'hi' }] })) { /* drain */ }
      // The fake upstream records these as rejections if the plugin gets them wrong.
      assert.ok(!fake.seen.rejected.includes('inference:max_tokens'), 'the plugin sent max_tokens, which upstream answers with 406')
      assert.ok(!fake.seen.rejected.includes('inference:persona'), 'messages[0] was not the AutoClaw persona')
      assert.ok(!fake.seen.rejected.includes('inference:x-authorization'), 'the inference surface used the wrong auth header')
    } finally { runtime.dispose() }
  })
})

// ─────────────────────────────── negative path ──────────────────────────────

test('e2e: a wrong token fails as an authentication error, not a transport error', async () => {
  await withUpstream(async ({ fake }) => {
    const runtime = runtimeWith({
      scanner: async () => [{ accountKey: 'acct-bad', token: 'wrong-token', hasCredential: true, active: true, expiresAt: Date.now() + 3600000 }]
    })
    const adapter = createHttpAdapter(runtime)
    try {
      let failure
      try {
        for await (const _ of adapter.stream({ provider: 'autoclaw', model: 'fixture-auto', messages: [{ role: 'user', content: 'hi' }] })) { /* none */ }
      } catch (error) { failure = error }
      assert.ok(failure, 'a 401 from upstream did not surface as a failure')
      assert.equal(failure.code, 'AUTH', `expected AUTH, got ${failure.code}`)
      assert.ok(!/wrong-token/.test(failure.message), 'the token leaked into the error message')
      assert.ok(fake.seen.rejected.includes('inference:x-authorization'), 'the fake upstream never saw the bad token')
    } finally { runtime.dispose() }
  })
})

test('e2e: an unreachable upstream fails as TRANSPORT with a bounded message', async () => {
  const previous = process.env.AUTOCLAW_API_BASE
  // Port 1 is reserved and never listening.
  process.env.AUTOCLAW_API_BASE = 'http://127.0.0.1:1'
  const runtime = runtimeWith()
  const adapter = createHttpAdapter(runtime)
  try {
    let failure
    try {
      for await (const _ of adapter.stream({ provider: 'autoclaw', model: 'fixture-auto', messages: [{ role: 'user', content: 'hi' }] })) { /* none */ }
    } catch (error) { failure = error }
    assert.ok(failure, 'a refused connection did not surface as a failure')
    assert.equal(failure.code, 'TRANSPORT')
    assert.ok(failure.message.length < 700, 'the transport message was not bounded')
  } finally {
    if (previous === undefined) delete process.env.AUTOCLAW_API_BASE
    else process.env.AUTOCLAW_API_BASE = previous
    runtime.dispose()
  }
})
