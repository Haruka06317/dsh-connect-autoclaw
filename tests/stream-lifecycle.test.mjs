import test from 'node:test'
import assert from 'node:assert/strict'
import { streamChat } from '../src/stream.js'
import { AutoClawRuntime } from '../src/runtime.js'
import { normalizeFailure } from '../src/failure.js'

// All I/O is injected. These fixtures never discover credentials or use live fetch.
const encoder = new TextEncoder()
const frame = (value) => `data: ${JSON.stringify(value)}\n\n`
const choice = (delta = {}, finish_reason = null) => ({ choices: [{ delta, finish_reason }] })
const defaults = { token: 'fixture-secret-token', model: 'fixture-model', messages: [], attempts: 1, timeoutMs: 250, finishGraceMs: 15 }

function fixtureResponse(wire, { headers = {}, tail } = {}) {
  let cancelled = 0
  let cleanup
  const body = new ReadableStream({
    start(controller) { controller.enqueue(encoder.encode(wire)); cleanup = tail?.(controller) },
    cancel() { cancelled++; cleanup?.() }
  })
  return { response: new Response(body, { headers }), body, cancelled: () => cancelled }
}

async function capture(options) {
  const events = []
  try {
    for await (const event of streamChat({ ...defaults, ...options })) events.push(event)
    return { events }
  } catch (error) { return { events, error } }
}

function assertCompleted(result, kind = 'stop') {
  assert.equal(result.error, undefined)
  assert.equal(result.events.filter(event => event.type === 'finish').length, 1)
  assert.equal(result.events.at(-1).reason.kind, kind)
  assert.equal(result.events.filter(event => event.type === 'block-end').length, 1)
}

test('lifecycle: finish_reason without DONE bounds drain and cancels an open connection', async () => {
  const fixture = fixtureResponse(frame(choice({ content: 'complete' }, 'stop')))
  const result = await capture({ fetcher: async () => fixture.response })
  assertCompleted(result)
  assert.equal(fixture.cancelled(), 1)
  assert.equal(fixture.body.locked, false)
  assert.ok(!result.events.some(event => event.type === 'usage'), 'missing usage stays unknown')
})

test('lifecycle: a delayed trailing usage frame survives bounded drain', async () => {
  let timer
  const fixture = fixtureResponse(frame(choice({ content: 'complete' }, 'stop')), {
    tail(controller) {
      timer = setTimeout(() => controller.enqueue(encoder.encode(frame({ usage: { prompt_tokens: 12, completion_tokens: 3, prompt_tokens_details: { cached_tokens: 10 } } }))), 5)
    }
  })
  try {
    const result = await capture({ finishGraceMs: 30, fetcher: async () => fixture.response })
    assertCompleted(result)
    assert.deepEqual(result.events.at(-2), { type: 'usage', usage: { inputTokens: 2, outputTokens: 3, totalTokens: 15, cacheReadTokens: 10 } })
  } finally { clearTimeout(timer) }
})

test('lifecycle: nested network cause is retained and reaches the durable message', async () => {
  const original = new TypeError('fetch failed', { cause: Object.assign(new Error('connect failed'), { code: 'ECONNREFUSED', syscall: 'connect', address: '127.0.0.1', port: 7890 }) })
  const result = await capture({ fetcher: async () => { throw original } })
  assert.equal(result.error.code, 'TRANSPORT')
  assert.equal(result.error.cause.cause.code, 'ECONNREFUSED')
  assert.equal(result.error.diagnostics.headersReceived, false)
  assert.equal(result.error.diagnostics.phase, 'headers')
  assert.match(result.error.failure.message, /ECONNREFUSED/)
  assert.ok(!result.events.some(event => event.type === 'finish'))
})

test('lifecycle: runtime preserves safe diagnostics and never retries a transport failure', async () => {
  let calls = 0
  const runtime = new AutoClawRuntime({
    scanner: async () => [{ accountKey: 'fixture-account', token: defaults.token, businessToken: 'fixture-business-secret', hasCredential: true, active: true }],
    localCatalog: () => [], fetchCatalog: async () => [], fetchWallet: async () => ({}),
    chat: async function* (options) {
      calls++
      assert.equal(options.attempts, 1)
      throw Object.assign(new Error(`fetch failed Bearer ${defaults.token}`), {
        code: 'TRANSPORT', status: 502, requestId: 'fixture-request',
        cause: Object.assign(new Error('socket failed'), { code: 'ECONNRESET' }),
        diagnostics: { phase: 'body', headersReceived: true, firstDeltaAt: 100, lastDeltaAt: 120 }
      })
    }
  })
  try {
    let failure
    try { for await (const _ of runtime.stream({ model: defaults.model }, [])) {} } catch (error) { failure = error }
    assert.equal(calls, 1)
    assert.equal(failure.code, 'TRANSPORT')
    assert.equal(failure.failure.status, 502)
    assert.equal(failure.failure.requestId, 'fixture-request')
    assert.equal(failure.diagnostics.lastDeltaAt, 120)
    assert.equal(failure.cause.code, 'ECONNRESET')
    assert.match(failure.failure.message, /ECONNRESET/)
    const snapshot = runtime.snapshot().lastFailure
    assert.equal(snapshot.diagnostics.phase, 'body')
    assert.equal(snapshot.cause.code, 'ECONNRESET')
    assert.equal(JSON.stringify({ failure, snapshot }).includes(defaults.token), false)
  } finally { runtime.dispose() }
})

test('diagnostics: an underlying cause with no code still reaches the durable failure message', async () => {
  const result = await capture({ fetcher: async () => { throw new TypeError('fetch failed', { cause: new Error('fixture TLS certificate signature mismatch') }) } })
  assert.equal(result.error.code, 'TRANSPORT')
  assert.match(result.error.failure.message, /TLS certificate signature mismatch/)
})

const toolDelta = (argumentsText = '{"value":1}') => ({ tool_calls: [{ index: 0, id: 'fixture-call', function: { name: 'fixture_tool', arguments: argumentsText } }] })

for (const [reason, kind, args] of [
  ['tool_calls', 'tool-calls', '{"value":1}'],
  ['function_call', 'tool-calls', '{}'],
  ['length', 'max-tokens', '{}'],
  ['tool_calls', 'max-tokens', '{"value":']
]) {
  test(`lifecycle: ${reason} with ${args} closes once with ${kind} after drain`, async () => {
    const fixture = fixtureResponse(frame(choice(toolDelta(args), reason)))
    const result = await capture({ fetcher: async () => fixture.response })
    assertCompleted(result, kind)
    assert.equal(result.events.find(event => event.type === 'block-end').block.arguments, args)
    assert.equal(fixture.cancelled(), 1)
  })
}

for (const hang of [true, false]) {
  test(`lifecycle: complete tool JSON without terminal evidence fails (${hang ? 'hang' : 'EOF'})`, async () => {
    let calls = 0
    const fixture = fixtureResponse(frame(choice(toolDelta())), { tail: hang ? undefined : controller => controller.close() })
    const result = await capture({ attempts: 3, timeoutMs: 30, fetcher: async () => { calls++; return fixture.response } })
    assert.equal(result.error.code, hang ? 'TIMEOUT' : 'TRUNCATED_RESPONSE')
    assert.equal(calls, 1)
    assert.ok(!result.events.some(event => event.type === 'finish' || event.type === 'block-end'))
    assert.equal(fixture.body.locked, false)
  })
}

for (const [label, tail, code] of [
  ['explicit error', 'event: error\ndata: {"message":"fixture error"}\n\n', 'SERVER'],
  ['malformed JSON', 'data: invalid\n\n', 'PROTOCOL_ERROR'],
  ['conflicting finish', frame(choice({}, 'length')), 'PROTOCOL_ERROR'],
  ['unknown finish', frame(choice({}, 'unknown')), 'PROTOCOL_ERROR'],
  ['late text', frame(choice({ content: 'unexpected' })), 'PROTOCOL_ERROR'],
  ['late tool delta', frame(choice(toolDelta())), 'PROTOCOL_ERROR']
]) {
  test(`lifecycle: ${label} during drain remains a failure`, async () => {
    let calls = 0
    const fixture = fixtureResponse(frame(choice({ content: 'partial' }, 'stop')) + tail)
    const result = await capture({ attempts: 3, fetcher: async () => { calls++; return fixture.response } })
    assert.equal(result.error.code, code)
    assert.equal(calls, 1)
    assert.ok(!result.events.some(event => event.type === 'finish' || event.type === 'block-end'))
    assert.equal(fixture.cancelled(), 1)
  })
}

test('lifecycle: repeated finish, usage and heartbeats never extend the first drain deadline', async () => {
  let report
  const fixture = fixtureResponse(frame(choice({ content: 'complete' }, 'stop')), {
    tail(controller) {
      const timer = setInterval(() => controller.enqueue(encoder.encode(': heartbeat\n\n' + frame(choice({}, 'stop')) + frame({ usage: { completion_tokens: 3 } }))), 2)
      return () => clearInterval(timer)
    }
  })
  const result = await capture({ finishGraceMs: 30, onDiagnostics: value => { report = value }, fetcher: async () => fixture.response })
  assertCompleted(result)
  assert.equal(report.endMode, 'grace')
  assert.equal(report.usageState, 'partial')
  assert.equal(fixture.cancelled(), 1)
})

test('lifecycle: split trailing cache/usage fields merge before DONE and exclude cached input', async () => {
  const wire = frame(choice({ reasoning_content: 'thought', content: 'complete' }, 'stop')) +
    frame({ usage: { prompt_tokens: 12, prompt_tokens_details: { cached_tokens: 10 } } }) +
    frame({ usage: { completion_tokens: 3, completion_tokens_details: { reasoning_tokens: 2 } } }) + 'data: [DONE]\n\n'
  let report
  const fixture = fixtureResponse(wire)
  const result = await capture({ onDiagnostics: value => { report = value }, fetcher: async () => fixture.response })
  assert.equal(result.error, undefined)
  assert.deepEqual(result.events.at(-2).usage, { inputTokens: 2, outputTokens: 3, totalTokens: 15, cacheReadTokens: 10, reasoningTokens: 2 })
  assert.equal(result.events.filter(event => event.type === 'block-end').length, 2)
  assert.equal(result.events.filter(event => event.type === 'finish').length, 1)
  assert.equal(report.endMode, 'done')
  assert.equal(report.usageState, 'reported')
  assert.ok(report.firstDeltaAt <= report.lastDeltaAt)
  assert.ok(report.headersAt <= report.firstByteAt)
})

test('lifecycle: heartbeat bytes do not reset meaningful-progress idle timeout', async () => {
  const fixture = fixtureResponse(': initial heartbeat\n\n', {
    tail(controller) {
      const timer = setInterval(() => controller.enqueue(encoder.encode(': heartbeat\n\n')), 2)
      return () => clearInterval(timer)
    }
  })
  const result = await capture({ idleTimeoutMs: 25, fetcher: async () => fixture.response })
  assert.equal(result.error.code, 'TIMEOUT')
  assert.equal(result.error.diagnostics.timeoutKind, 'idle')
  assert.equal(result.error.diagnostics.headersReceived, true)
  assert.equal(result.error.diagnostics.firstDeltaAt, undefined)
  assert.ok(result.error.diagnostics.lastByteAt >= result.error.diagnostics.firstByteAt)
  assert.equal(fixture.cancelled(), 1)
})

test('lifecycle: partial output idle timeout retains first/last delta and request id', async () => {
  const fixture = fixtureResponse(frame(choice({ reasoning_content: 'thought', content: 'partial' })), { headers: { 'x-request-id': 'fixture-id' } })
  const result = await capture({ idleTimeoutMs: 25, fetcher: async () => fixture.response })
  assert.equal(result.error.code, 'TIMEOUT')
  assert.equal(result.error.failure.requestId, 'fixture-id')
  assert.equal(result.error.failure.status, 200)
  assert.equal(result.error.diagnostics.timeoutKind, 'idle')
  assert.ok(result.error.diagnostics.firstDeltaAt > 0)
  assert.ok(result.error.diagnostics.lastDeltaAt >= result.error.diagnostics.firstDeltaAt)
  assert.match(result.error.failure.message, /firstDelta=/)
  assert.match(result.error.failure.message, /lastDelta=/)
  assert.ok(!result.events.some(event => event.type === 'finish'))
})

test('lifecycle: continuous meaningful progress never resets the hard total budget', async () => {
  const fixture = fixtureResponse(frame(choice({ content: 'partial' })), {
    tail(controller) {
      const timer = setInterval(() => controller.enqueue(encoder.encode(frame(choice({ reasoning_content: 'more' })))), 5)
      return () => clearInterval(timer)
    }
  })
  const result = await capture({ timeoutMs: 150, idleTimeoutMs: 90, fetcher: async () => fixture.response })
  assert.equal(result.error.code, 'TIMEOUT')
  assert.equal(result.error.diagnostics.timeoutKind, 'total')
  assert.ok(result.events.filter(event => event.type === 'reasoning-delta').length > 0)
  assert.equal(fixture.cancelled(), 1)
})

test('lifecycle: total timeout during drain never becomes success', async () => {
  const fixture = fixtureResponse(frame(choice({ content: 'complete' }, 'stop')))
  const result = await capture({ timeoutMs: 25, finishGraceMs: 200, fetcher: async () => fixture.response })
  assert.equal(result.error.code, 'TIMEOUT')
  assert.equal(result.error.diagnostics.timeoutKind, 'total')
  assert.equal(result.error.diagnostics.phase, 'draining')
  assert.ok(!result.events.some(event => event.type === 'finish' || event.type === 'block-end'))
})

test('lifecycle: waiting for headers records a total timeout with no response', async () => {
  const result = await capture({ timeoutMs: 25, fetcher: async () => new Promise(() => {}) })
  assert.equal(result.error.code, 'TIMEOUT')
  assert.equal(result.error.diagnostics.timeoutKind, 'total')
  assert.equal(result.error.diagnostics.headersReceived, false)
  assert.equal(result.error.diagnostics.firstByteAt, undefined)
  assert.equal(result.error.diagnostics.phase, 'headers')
})

test('lifecycle: cancellation during drain keeps the caller reason and no executable close', async () => {
  const caller = new AbortController()
  const reason = new DOMException('fixture caller cancellation', 'TimeoutError')
  const fixture = fixtureResponse(frame(choice(toolDelta(), 'tool_calls')))
  const events = []
  let error
  try {
    for await (const event of streamChat({ ...defaults, signal: caller.signal, fetcher: async () => fixture.response })) {
      events.push(event)
      if (event.type === 'tool-call-delta') caller.abort(reason)
    }
  } catch (cause) { error = cause }
  assert.equal(error, reason)
  assert.ok(!events.some(event => event.type === 'finish' || event.type === 'block-end'))
  assert.equal(fixture.cancelled(), 1)
  assert.equal(fixture.body.locked, false)
})

test('lifecycle: drain cleanup does not await an uncooperative reader cancel', async () => {
  let cancelled = 0
  const body = new ReadableStream({
    start(controller) { controller.enqueue(encoder.encode(frame(choice({ content: 'complete' }, 'stop')))) },
    cancel() { cancelled++; return new Promise(() => {}) }
  })
  const result = await capture({ fetcher: async () => new Response(body) })
  assertCompleted(result)
  assert.equal(cancelled, 1)
  assert.equal(body.locked, false)
})

test('lifecycle: observer exceptions do not replace successful completion', async () => {
  const fixture = fixtureResponse(frame(choice({ content: 'complete' }, 'stop')) + 'data: [DONE]\n\n')
  const result = await capture({ onDiagnostics() { throw new Error('fixture observer failure') }, fetcher: async () => fixture.response })
  assertCompleted(result)
})

for (const options of [{ finishGraceMs: 0 }, { finishGraceMs: Infinity }, { idleTimeoutMs: -1 }, { idleTimeoutMs: NaN }, { temperature: Infinity }]) {
  test(`lifecycle: invalid options ${Object.keys(options)} reject before I/O`, async () => {
    let calls = 0
    const result = await capture({ ...options, fetcher: async () => { calls++; throw new Error('unexpected I/O') } })
    assert.equal(calls, 0)
    assert.ok(result.error instanceof RangeError || result.error instanceof TypeError)
    assert.equal(result.error.code, undefined, 'local validation is not TRANSPORT')
  })
}

test('diagnostics: secrets, Cookie fields and authenticated URLs are absent from every public field', () => {
  const secret = 'fixture-private-credential'
  const original = Object.assign(new Error(`fetch failed Bearer ${secret}\nhttps://fixture-user:fixture-pass@fixture.invalid/private?key=fixture-query-secret`), {
    code: 'TRANSPORT', requestId: secret,
    cause: Object.assign(new Error('Cookie: sid=fixture-cookie-one; other=fixture-cookie-two'), {
      code: 'ECONNREFUSED', address: secret, port: 7890,
      request: { body: 'fixture-sensitive-prompt' }, headers: { authorization: secret }
    }),
    diagnostics: { phase: `body ${secret}`, headersReceived: true, request: { token: secret } }
  })
  const failure = normalizeFailure(original, { secrets: [secret] })
  assert.equal(failure.code, 'TRANSPORT')
  assert.match(failure.failure.message, /ECONNREFUSED/)
  const wire = JSON.stringify(failure)
  for (const sensitive of [secret, 'fixture-user', 'fixture-pass', 'fixture-query-secret', 'fixture-cookie-one', 'fixture-cookie-two', 'fixture-sensitive-prompt']) assert.equal(wire.includes(sensitive), false, sensitive)
  assert.equal(failure.requestId, '[redacted]')
  assert.equal(failure.cause.port, 7890)
})

test('diagnostics: circular AggregateError and throwing getters stay bounded without accessor calls', () => {
  let getterCalls = 0
  const nested = Object.assign(new Error('fixture socket failure'), { code: 'ECONNRESET' })
  nested.cause = nested
  const original = new AggregateError([nested, ...Array.from({ length: 100 }, () => new Error('x'.repeat(10000)))], 'fixture aggregate failure')
  Object.defineProperty(original, 'cause', { get() { getterCalls++; throw new Error('unexpected getter') } })
  const failure = normalizeFailure(original, { code: 'TRANSPORT' })
  assert.equal(getterCalls, 0)
  assert.match(failure.failure.message, /ECONNRESET/)
  assert.ok(JSON.stringify(failure).length < 12000)
  assert.ok(failure.cause.errors.length <= 3)
  assert.match(JSON.stringify(failure.cause), /circular cause/)
})

test('diagnostics: runtime success exposes only safe stream lifecycle metadata', async () => {
  const fixture = fixtureResponse(frame(choice({ content: 'complete' }, 'stop')))
  const runtime = new AutoClawRuntime({
    scanner: async () => [{ accountKey: 'fixture-account', token: defaults.token, hasCredential: true, active: true }],
    localCatalog: () => [], fetchCatalog: async () => [], fetchWallet: async () => ({}),
    chat: options => streamChat({ ...options, finishGraceMs: 15, fetcher: async () => fixture.response })
  })
  try {
    const events = []
    for await (const event of runtime.stream({ model: defaults.model }, [])) events.push(event)
    assert.equal(events.at(-1).type, 'finish')
    const snapshot = runtime.snapshot()
    assert.equal(snapshot.lastStreamDiagnostics.endMode, 'grace')
    assert.equal(snapshot.lastStreamDiagnostics.usageState, 'missing')
    assert.equal(JSON.stringify(snapshot).includes(defaults.token), false)
  } finally { runtime.dispose() }
})
