import test from 'node:test'
import assert from 'node:assert/strict'
import { AUTOCLAW_PERSONA } from '../src/persona.js'
import { API_BASE, INFER_PATH } from '../src/product.js'
import { StreamTranslator, buildBody, streamChat, mapUsage, mapFinish, AutoClawError } from '../src/stream.js'
import { toChatMessages, prepareChatMessages } from '../src/messages.js'
import { SseDecoder } from '../src/transport.js'

// Every upstream interaction is a local fixture. No credential discovery or live fetch.
const encoder = new TextEncoder()
const delta = (value, finish_reason = null) => ({ choices: [{ index: 0, delta: value, finish_reason }] })
const event = (value) => `data: ${typeof value === 'string' ? value : JSON.stringify(value)}\n\n`
const normal = () => event(delta({ content: 'fixture reply' })) + event(delta({}, 'stop')) + event('[DONE]')
const defaults = { token: 'fixture-token', model: 'fixture-model', messages: [{ role: 'user', content: 'fixture question' }], attempts: 1, timeoutMs: 2000 }

function response(chunks, { status = 200, headers, failure, hang = false, cancelled = () => {} } = {}) {
	let index = 0
	return new Response(new ReadableStream({
		pull(controller) {
			if (index < chunks.length) {
				const chunk = chunks[index++]
				controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk)
			} else if (failure) controller.error(failure)
			else if (!hang) controller.close()
		},
		cancel(reason) { cancelled(reason) }
	}), { status, headers: { 'content-type': 'text/event-stream', ...headers } })
}

async function capture(options) {
	const events = []
	try {
		for await (const value of streamChat({ ...defaults, ...options })) events.push(value)
		return { events }
	} catch (error) { return { events, error } }
}

function assertTerminal(result, kind = 'stop') {
	assert.equal(result.error, undefined)
	const finishes = result.events.filter((value) => value.type === 'finish')
	assert.equal(finishes.length, 1)
	assert.equal(finishes[0].reason.kind, kind)
	assert.equal(result.events.at(-1), finishes[0])
}

function assertNoSuccess(result, code) {
	assert.ok(result.error)
	if (code) assert.equal(result.error.code, code)
	assert.ok(!result.events.some((value) => value.type === 'finish'))
}

function freeze(value) {
	if (value && typeof value === 'object') {
		Object.values(value).forEach(freeze)
		Object.freeze(value)
	}
	return value
}

function assertBlockProtocol(events) {
	const starts = new Map()
	const ends = new Map()
	for (const value of events) {
		if (value.type === 'block-start') {
			assert.ok(!starts.has(value.index), `duplicate start ${value.index}`)
			starts.set(value.index, value.blockType)
		} else if (value.type.endsWith('-delta')) {
			assert.ok(starts.has(value.index), `delta before start ${value.index}`)
			assert.ok(!ends.has(value.index), `delta after close ${value.index}`)
		} else if (value.type === 'block-end') {
			assert.equal(starts.get(value.index), value.block.type)
			assert.ok(!ends.has(value.index), `duplicate end ${value.index}`)
			ends.set(value.index, value.block)
		}
	}
	assert.equal(starts.size, ends.size)
	return [...ends.values()]
}

test('translator: interleaved reasoning/text/tool streams open each index exactly once', () => {
	const tr = new StreamTranslator()
	const events = [
		...tr.push({ reasoning_content: 'think 1', content: 'text 1' }),
		...tr.push({ tool_calls: [{ index: 0, id: 'call_', function: { name: 'look_', arguments: '{"a":' } }] }),
		...tr.push({ reasoning_content: 'think 2', content: 'text 2' }),
		...tr.push({ tool_calls: [{ index: 0, id: '123', function: { name: 'up', arguments: '1}' } }] }),
		...tr.closeAll()
	]
	assert.deepEqual(assertBlockProtocol(events), [
		{ type: 'reasoning', text: 'think 1think 2' },
		{ type: 'text', text: 'text 1text 2' },
		{ type: 'tool-call', id: 'call_123', name: 'look_up', arguments: '{"a":1}' }
	])
	const calls = events.filter((value) => value.type === 'tool-call-delta')
	assert.equal(calls.at(-1).id, 'call_123')
	assert.equal(calls.at(-1).name, 'look_up')
	assert.deepEqual(tr.closeAll(), [])
})

test('translator: args can precede fragmented identity; every delta still has a start', () => {
	const tr = new StreamTranslator()
	const events = [
		...tr.push({ tool_calls: [{ index: 1, function: { arguments: '{' } }] }),
		...tr.push({ tool_calls: [{ index: 0, id: 'a', function: { name: 'a' } }, { index: 1, id: 'b', function: { name: 'g' } }] }),
		...tr.push({ tool_calls: [{ index: 0, id: 'a', function: { name: 'a', arguments: '{}' } }, { index: 1, function: { arguments: '}' } }] }),
		...tr.closeAll()
	]
	assert.deepEqual(assertBlockProtocol(events), [
		{ type: 'tool-call', id: 'b', name: 'g', arguments: '{}' },
		{ type: 'tool-call', id: 'aa', name: 'aa', arguments: '{}' }
	])
	assert.equal(tr.brokenToolCall, false)
})

for (const [label, call] of [
	['missing id', { function: { name: 'f', arguments: '{}' } }],
	['missing name', { id: 'x', function: { arguments: '{}' } }],
	['truncated arguments', { id: 'x', function: { name: 'f', arguments: '{"x":' } }]
]) {
	test(`translator: ${label} suppresses execution via max-tokens finish`, () => {
		const tr = new StreamTranslator()
		const events = [...tr.push({ tool_calls: [call] }), ...tr.closeAll()]
		assertBlockProtocol(events)
		assert.equal(tr.brokenToolCall, true)
		assert.deepEqual(mapFinish('tool_calls', true, tr.brokenToolCall), { kind: 'max-tokens' })
	})
}

test('finish: length takes precedence over observed complete tool calls', () => {
	assert.deepEqual(mapFinish('length', true, false), { kind: 'max-tokens' })
	assert.equal(mapFinish('aborted', false, false).kind, 'aborted')
	assert.equal(mapFinish('error', false, false).kind, 'error')
})

for (const [label, raw, expected] of [
	['completion only', { completion_tokens: 7 }, { inputTokens: 0, outputTokens: 7, totalTokens: 7 }],
	['prompt only', { prompt_tokens: 12 }, { inputTokens: 12, outputTokens: 0, totalTokens: 12 }],
	['total only', { total_tokens: 9 }, { inputTokens: 0, outputTokens: 0, totalTokens: 9 }],
	['cache exclusive', { prompt_tokens: 12, completion_tokens: 3, prompt_tokens_details: { cached_tokens: 10 } }, { inputTokens: 2, outputTokens: 3, totalTokens: 15, cacheReadTokens: 10 }],
	['cache clamp', { prompt_tokens: 2, prompt_tokens_details: { cached_tokens: 7 } }, { inputTokens: 0, outputTokens: 0, totalTokens: 2, cacheReadTokens: 2 }],
	['reasoning only', { completion_tokens_details: { reasoning_tokens: 4 } }, { inputTokens: 0, outputTokens: 0, totalTokens: 0, reasoningTokens: 4 }],
	['invalid counts', { prompt_tokens: -2, completion_tokens: NaN }, undefined],
	['empty', {}, undefined]
]) {
	test(`usage: ${label}`, () => { assert.deepEqual(mapUsage(raw), expected) })
}

test('request body keeps persona and native protocol while forwarding all request controls', async () => {
	let calls = 0
	const result = await capture({ temperature: 0, stop: ['END'], reasoningEffort: 'low', maxTokens: 64,
		fetcher: async (url, init) => {
			calls++
			assert.equal(url, API_BASE + INFER_PATH)
			assert.equal(init.method, 'POST')
			assert.equal(init.headers['X-Authorization'], 'Bearer fixture-token')
			const body = JSON.parse(init.body)
			assert.equal(body.messages[0].content, AUTOCLAW_PERSONA)
			assert.equal(body.temperature, 0)
			assert.deepEqual(body.stop, ['END'])
			assert.equal(body.reasoning_effort, 'low')
			assert.equal(body.max_completion_tokens, 64)
			assert.ok(!('max_tokens' in body))
			return response([normal()])
		} })
	assertTerminal(result)
	assert.equal(calls, 1)
	assertBlockProtocol(result.events)
	const body = buildBody({ model: 'm', messages: [] })
	assert.ok(!('temperature' in body) && !('stop' in body) && !('reasoning_effort' in body))
})

test('SSE: CRLF and UTF-8 splits, comments, multiline data, and final usage frame', async () => {
	const wire = '\uFEFF: keepalive\r\nevent: message\r\ndata: {"choices":[\r\ndata: {"delta":{"content":"中文😀"},"finish_reason":null}]}\r\n\r\n' +
		event(delta({}, 'stop')).replaceAll('\n', '\r\n') + event({ usage: { completion_tokens: 2 } }).replaceAll('\n', '\r\n') + 'data: [DONE]\r\n\r\n'
	const bytes = encoder.encode(wire)
	const result = await capture({ fetcher: async () => response(Array.from(bytes, (value) => Uint8Array.of(value))) })
	assertTerminal(result)
	assert.equal(result.events.find((value) => value.type === 'block-end').block.text, '中文😀')
	assert.deepEqual(result.events.at(-2), { type: 'usage', usage: { inputTokens: 0, outputTokens: 2, totalTokens: 2 } })
})

test('SSE decoder: bare CR and split CRLF preserve actual event framing', () => {
	const decoder = new SseDecoder()
	assert.deepEqual(decoder.push('event: message\r'), [])
	assert.deepEqual(decoder.push('\ndata: one\rdata: two\r\r'), [])
	// A trailing CR is held until the next byte or EOF, so a split CRLF is one newline.
	assert.deepEqual(decoder.push('', true), [{ event: 'message', data: 'one\ntwo' }])
})

test('SSE: EOF dispatches final no-newline finish frame', async () => {
	const result = await capture({ fetcher: async () => response([event(delta({ content: 'tail' })), `data: ${JSON.stringify(delta({}, 'stop'))}`]) })
	assertTerminal(result)
})

test('SSE: DONE is terminal, ignores stragglers and cancels a still-open response', async () => {
	let cancelled = 0
	const res = response([event(delta({ content: 'ok' })) + event('[DONE]') + 'data: invalid-after-done\n\n'], { hang: true, cancelled: () => cancelled++ })
	const result = await capture({ fetcher: async () => res })
	assertTerminal(result)
	assert.equal(cancelled, 1)
	assert.equal(res.body.locked, false)
})

test('SSE: usage fields arriving separately are merged instead of reset to zero', async () => {
	const result = await capture({ fetcher: async () => response([
		event(delta({ content: 'ok' })), event({ usage: { prompt_tokens: 12, prompt_tokens_details: { cached_tokens: 10 } } }),
		event({ usage: { completion_tokens: 3, completion_tokens_details: { reasoning_tokens: 1 } } }), event(delta({}, 'stop'))
	]) })
	assertTerminal(result)
	assert.deepEqual(result.events.at(-2).usage, { inputTokens: 2, outputTokens: 3, totalTokens: 15, cacheReadTokens: 10, reasoningTokens: 1 })
})

for (const [label, wire, code] of [
	['malformed JSON', 'data: {broken}\n\n', 'PROTOCOL_ERROR'],
	['non-object JSON', 'data: null\n\n', 'PROTOCOL_ERROR'],
	['business auth error', event({ code: 401001, message: 'fixture expired' }), 'AUTH'],
	['OpenAI error envelope', event({ error: { message: 'fixture failure' } }), 'SERVER'],
	['named error event', 'event: error\ndata: {"message":"fixture event failure"}\n\n', 'SERVER'],
	['plaintext error event', 'event: error\ndata: fixture stream failure\n\n', 'SERVER'],
	['empty error event', 'event: error\n\n', 'SERVER'],
	['error finish reason', event(delta({}, 'error')), 'SERVER'],
	['aborted finish reason', event(delta({}, 'aborted')), 'ABORTED'],
	['unknown finish reason', event(delta({}, 'unrecognized')), 'PROTOCOL_ERROR'],
	['empty terminal', event('[DONE]'), 'EMPTY_RESPONSE']
]) {
	test(`SSE: ${label} is an explicit failure, with no fake stop or retry`, async () => {
		let calls = 0
		const result = await capture({ attempts: 2, fetcher: async () => { calls++; return response([wire]) } })
		assertNoSuccess(result, code)
		assert.equal(calls, 1)
	})
}

test('SSE: missing completion marker after output is a truncation, never retried', async () => {
	let calls = 0
	const result = await capture({ attempts: 3, fetcher: async () => { calls++; return response([event(delta({ content: 'partial' }))]) } })
	assertNoSuccess(result, 'TRUNCATED_RESPONSE')
	assert.ok(result.events.some((value) => value.type === 'text-delta'))
	assert.equal(calls, 1)
})

for (const [label, tail, failure] of [
	['reader error', '', new Error('fixture reset')],
	['malformed frame', 'data: not-json\n\n'],
	['retryable upstream error', event({ code: 810001 })]
]) {
	test(`retry: ${label} after output never replays the request`, async () => {
		let calls = 0
		const result = await capture({ attempts: 3, fetcher: async () => { calls++; return response([event(delta({ content: 'partial' })), ...(tail ? [tail] : [])], { failure }) } })
		assertNoSuccess(result)
		assert.ok(result.events.some((value) => value.type === 'text-delta'))
		assert.equal(calls, 1)
	})
}

test('retry: first-attempt fetch failure before output can retry once', async () => {
	let calls = 0
	const result = await capture({ attempts: 2, fetcher: async () => {
		if (++calls === 1) throw new Error('fixture connect reset')
		return response([normal()])
	} })
	assertTerminal(result)
	assert.equal(calls, 2)
	assert.equal(result.events.filter((value) => value.type === 'text-delta').length, 1)
})

test('retry: WAF cookie is retained, and logical session/query ids remain stable', async () => {
	const requests = []
	const result = await capture({ attempts: 2, fetcher: async (url, init) => {
		requests.push(init)
		return requests.length === 1
			? new Response('fixture WAF', { status: 406, headers: { 'set-cookie': 'acw_tc=fixture-cookie; Path=/' } })
			: response([normal()])
	} })
	assertTerminal(result)
	assert.equal(requests.length, 2)
	assert.equal(requests[1].headers.Cookie, 'acw_tc=fixture-cookie')
	assert.equal(requests[0].headers['x-session-id'], requests[1].headers['x-session-id'])
	assert.equal(requests[0].headers['x-query-id'], requests[1].headers['x-query-id'])
	assert.equal(requests[0].body, requests[1].body)
})

test('retry: caller cancellation interrupts backoff and starts no next attempt', async () => {
	const caller = new AbortController()
	const reason = new Error('fixture user cancel during backoff')
	let calls = 0
	const timer = setTimeout(() => caller.abort(reason), 25)
	try {
		const result = await capture({ signal: caller.signal, attempts: 3, fetcher: async () => { calls++; throw new Error('fixture offline') } })
		assert.equal(result.error, reason)
		assertNoSuccess(result)
		assert.equal(calls, 1)
	} finally { clearTimeout(timer) }
})

test('timeout: supplied live AbortSignal does not disable the total retry ceiling', async () => {
	const caller = new AbortController()
	let calls = 0
	let passedSignal
	const result = await capture({ signal: caller.signal, timeoutMs: 25, attempts: 4, fetcher: async (url, init) => {
		calls++; passedSignal = init.signal; throw new Error('fixture offline')
	} })
	assertNoSuccess(result, 'TIMEOUT')
	assert.equal(calls, 1)
	assert.equal(caller.signal.aborted, false)
	assert.equal(passedSignal.aborted, true)
})

test('abort: already cancelled request never calls fetcher', async () => {
	const caller = new AbortController()
	const reason = new Error('fixture pre-cancel')
	caller.abort(reason)
	let calls = 0
	const result = await capture({ signal: caller.signal, fetcher: async () => { calls++; return response([normal()]) } })
	assert.equal(result.error, reason)
	assert.equal(calls, 0)
})

test('abort: caller reason survives a fetcher that ignores cancellation', async () => {
	const caller = new AbortController()
	const reason = new Error('fixture cancelled waiting for headers')
	let calls = 0
	const timer = setTimeout(() => caller.abort(reason), 25)
	try {
		const result = await capture({ signal: caller.signal, attempts: 3, fetcher: async () => { calls++; return new Promise(() => {}) } })
		assert.equal(result.error, reason)
		assertNoSuccess(result)
		assert.equal(calls, 1)
	} finally { clearTimeout(timer) }
})

test('timeout: body read is bounded, reader is cancelled and no fake stop is emitted', async () => {
	let cancelled = 0
	const res = response([event(delta({ content: 'partial' }))], { hang: true, cancelled: () => cancelled++ })
	const result = await capture({ timeoutMs: 25, attempts: 3, fetcher: async () => res })
	assertNoSuccess(result, 'TIMEOUT')
	assert.ok(result.events.some((value) => value.type === 'text-delta'))
	assert.equal(cancelled, 1)
	assert.equal(res.body.locked, false)
})

test('abort: cancellation between yielded chunks stops immediately without closing executable calls', async () => {
	const caller = new AbortController()
	const reason = new Error('fixture mid-stream cancellation')
	let cancelled = 0
	const events = []
	try {
		for await (const value of streamChat({ ...defaults, signal: caller.signal, fetcher: async () => response([normal()], { hang: true, cancelled: () => cancelled++ }) })) {
			events.push(value)
			if (value.type === 'text-delta') caller.abort(reason)
		}
		assert.fail('expected cancellation')
	} catch (error) { assert.equal(error, reason) }
	assert.ok(!events.some((value) => value.type === 'finish' || value.type === 'block-end'))
	assert.equal(cancelled, 1)
})

test('cleanup: consumer early return cancels upstream and releases reader', async () => {
	let cancelled = 0
	const res = response([normal()], { hang: true, cancelled: () => cancelled++ })
	for await (const value of streamChat({ ...defaults, fetcher: async () => res })) {
		assert.equal(value.type, 'block-start')
		break
	}
	assert.equal(cancelled, 1)
	assert.equal(res.body.locked, false)
})

for (const timeoutMs of [0, -1, Infinity, NaN]) {
	test(`timeout: invalid timeout ${timeoutMs} rejects before I/O`, async () => {
		let calls = 0
		const result = await capture({ timeoutMs, fetcher: async () => { calls++; return response([normal()]) } })
		assert.ok(result.error instanceof RangeError)
		assert.equal(calls, 0)
	})
}

test('failure: AutoClawError carries the rc.5 own-property code/failure contract', () => {
	const error = new AutoClawError('fixture failure', 'AUTH', 'fixture raw upstream')
	assert.deepEqual(error.failure, { message: 'fixture failure', code: 'AUTH' })
	assert.equal(error.detail, 'fixture raw upstream')
	assert.equal(Object.getOwnPropertyDescriptor(error, 'code').value, error.failure.code)
})

test('history: native tool role/toolCallId and legacy wrappers retain ordering and identity', () => {
	const result = toChatMessages([
		{ role: 'assistant', content: [{ type: 'tool-call', id: 'a', name: 'f', arguments: '{}' }, { type: 'tool-call', id: 'b', name: 'g', arguments: '{}' }] },
		{ role: 'tool', toolCallId: 'a', content: [{ type: 'text', text: 'native result' }] },
		{ role: 'user', content: [{ type: 'tool-result', callId: 'b', content: 'legacy result' }] },
		{ role: 'assistant', content: [{ type: 'text', text: 'answer' }] }
	])
	assert.deepEqual(result.map((value) => value.role), ['assistant', 'tool', 'tool', 'assistant'])
	assert.deepEqual(result.slice(1, 3).map((value) => [value.tool_call_id, value.content]), [['a', 'native result'], ['b', 'legacy result']])
})

const imageRef = freeze({ attachmentId: 'fixture-image', mediaType: 'image/png', bytes: 3, width: 4, height: 5 })
const fileRef = freeze({ attachmentId: 'fixture-file', name: 'fixture.txt', bytes: 42 })
const imageBytes = Uint8Array.of(1, 2, 3)
const variant = () => ({ data: imageBytes, mediaType: 'image/webp', bytes: 3, width: 4, height: 5 })

test('attachments: image refs use readImageRequest receiver, route target, signal and returned encoding', async () => {
	const caller = new AbortController()
	const request = freeze({ system: 'fixture system', messages: [{ role: 'user', content: [{ type: 'text', text: 'look' }, { type: 'image', attachment: imageRef }] }] })
	const before = JSON.stringify(request)
	let calls = 0
	const attachments = { async readImageRequest(ref, target, signal) {
		calls++
		assert.equal(this, attachments)
		assert.equal(ref, imageRef)
		assert.deepEqual(target, { width: 2, height: 2, maxBytes: 2 })
		assert.equal(signal, caller.signal)
		return variant()
	} }
	const result = await prepareChatMessages(request, { attachments, signal: caller.signal, imageRequestTarget: () => ({ width: 2, height: 2, maxBytes: 2 }) })
	assert.equal(calls, 1)
	assert.equal(JSON.stringify(request), before)
	assert.equal(result[0].content[0].type, 'text')
	assert.match(result[0].content[0].text, /\[system-note\]/)
	assert.deepEqual(result[0].content.at(-1), { type: 'image_url', image_url: { url: 'data:image/webp;base64,AQID' } })
})

test('attachments: default image target preserves the normalized dimensions and bytes', async () => {
	let seen
	await prepareChatMessages({ messages: [{ role: 'user', content: [{ type: 'image', attachment: imageRef }] }] }, {
		attachments: { async readImageRequest(ref, target) { seen = target; return variant() } }
	})
	assert.deepEqual(seen, { width: 4, height: 5, maxBytes: 3 })
})

test('attachments: fileRequestText preserves user/native tool/legacy tool files', async () => {
	let calls = 0
	const result = await prepareChatMessages({ messages: [
		{ role: 'user', content: [{ type: 'file', attachment: fileRef }] },
		{ role: 'tool', toolCallId: 'a', content: [{ type: 'file', attachment: fileRef }] },
		{ role: 'user', content: [{ type: 'tool-result', callId: 'b', content: [{ type: 'file', attachment: fileRef }] }] }
	] }, { fileRequestText(ref) { assert.equal(ref, fileRef); calls++; return 'fixture saved read-only file handle' } })
	assert.equal(calls, 3)
	assert.deepEqual(result.map((value) => value.content), Array(3).fill('fixture saved read-only file handle'))
	assert.deepEqual(result.map((value) => value.role), ['user', 'tool', 'tool'])
})

test('attachments: native/legacy result images follow every matching tool result', async () => {
	const result = await prepareChatMessages({ messages: [
		{ role: 'tool', toolCallId: 'a', content: [{ type: 'image', attachment: imageRef }] },
		{ role: 'user', content: [{ type: 'tool-result', callId: 'b', content: [{ type: 'image', attachment: imageRef }] }] },
		{ role: 'assistant', content: 'describe' }
	] }, { attachments: { async readImageRequest() { return variant() } } })
	assert.deepEqual(result.map((value) => value.role), ['tool', 'tool', 'user', 'assistant'])
	assert.deepEqual(result.slice(0, 2).map((value) => value.tool_call_id), ['a', 'b'])
	assert.equal(result[2].content.filter((value) => value.type === 'image_url').length, 2)
})

for (const [label, content, options] of [
	['missing resolver', [{ type: 'image', attachment: imageRef }], {}],
	['empty returned bytes', [{ type: 'image', attachment: imageRef }], { attachments: { async readImageRequest() { return { data: new Uint8Array(), mediaType: 'image/png' } } } }],
	['missing inline data', [{ type: 'image' }], {}],
	['file without projector', [{ type: 'file', attachment: fileRef }], {}],
	['empty file projection', [{ type: 'file', attachment: fileRef }], { fileRequestText: () => '' }]
]) {
	test(`attachments: ${label} fails explicitly instead of dropping content`, async () => {
		await assert.rejects(prepareChatMessages({ messages: [{ role: 'user', content }] }, options), (error) => error.code === 'UNSUPPORTED_CONTENT')
	})
}

test('attachments: storage resolution error and cancellation reasons propagate intact', async () => {
	const request = { messages: [{ role: 'user', content: [{ type: 'image', attachment: imageRef }] }] }
	const reason = new Error('fixture image verification failure')
	await assert.rejects(prepareChatMessages(request, { attachments: { async readImageRequest() { throw reason } } }), (error) => error === reason)
	const caller = new AbortController()
	await assert.rejects(prepareChatMessages({ ...request, signal: caller.signal }, {
		attachments: { async readImageRequest() { caller.abort(reason); return variant() } }
	}), (error) => error === reason)
})

test('attachments: pre-cancelled prepare never resolves an image', async () => {
	const caller = new AbortController()
	const reason = new Error('fixture prepare cancel')
	caller.abort(reason)
	let calls = 0
	await assert.rejects(prepareChatMessages({ signal: caller.signal, messages: [{ role: 'user', content: [{ type: 'image', attachment: imageRef }] }] }, {
		attachments: { async readImageRequest() { calls++; return variant() } }
	}), (error) => error === reason)
	assert.equal(calls, 0)
})

test('timeout: HTTP error-body reads are cancelled under the same total budget', async () => {
	let cancelled = 0
	const res = response(['fixture error prefix'], { status: 503, hang: true, cancelled: () => cancelled++ })
	const result = await capture({ timeoutMs: 25, attempts: 3, fetcher: async () => res })
	assertNoSuccess(result, 'TIMEOUT')
	assert.equal(cancelled, 1)
	assert.equal(res.body.locked, false)
})

test('cleanup: a response arriving after abort is cancelled even if fetcher ignored signal', { timeout: 2000 }, async () => {
	const caller = new AbortController()
	const reason = new Error('fixture cancel before late response')
	const started = Promise.withResolvers()
	const late = Promise.withResolvers()
	const closed = Promise.withResolvers()
	const running = capture({ signal: caller.signal, fetcher: () => { started.resolve(); return late.promise } })
	await started.promise
	caller.abort(reason)
	const result = await running
	assert.equal(result.error, reason)
	const res = response([], { hang: true, cancelled: (value) => closed.resolve(value) })
	late.resolve(res)
	assert.equal(await closed.promise, reason)
	assert.equal(res.body.locked, false)
})

test('HTTP: status 429 keeps retryable RATE_LIMIT failure and status without live network', async () => {
	const result = await capture({ fetcher: async () => new Response('{"message":"fixture rate limit"}', { status: 429 }) })
	assertNoSuccess(result, 'RATE_LIMIT')
	assert.equal(result.error.failure.status, 429)
	assert.equal(result.error.retryable, true)
})

test('SSE: missing response body is an explicit empty response failure', async () => {
	const result = await capture({ fetcher: async () => new Response(null, { status: 200 }) })
	assertNoSuccess(result, 'EMPTY_RESPONSE')
})

test('SSE: invalid UTF-8 is a protocol failure without automatic retry', async () => {
	let calls = 0
	const result = await capture({ attempts: 2, fetcher: async () => { calls++; return response([Uint8Array.of(0xc3, 0x28)]) } })
	assertNoSuccess(result, 'PROTOCOL_ERROR')
	assert.equal(calls, 1)
})

test('SSE: complete tool call plus length finish remains max-tokens, not tool-calls', async () => {
	const result = await capture({ fetcher: async () => response([
		event(delta({ tool_calls: [{ index: 0, id: 'fixture', function: { name: 'f', arguments: '{}' } }] })),
		event(delta({}, 'length'))
	]) })
	assertTerminal(result, 'max-tokens')
	assertBlockProtocol(result.events)
})

test('legacy sync: inline images still work; unresolved referenced images fail loudly', () => {
	assert.deepEqual(toChatMessages([{ role: 'user', content: [{ type: 'image', data: 'AQID', mediaType: 'image/png' }] }])[0].content,
		[{ type: 'image_url', image_url: { url: 'data:image/png;base64,AQID' } }])
	assert.throws(() => toChatMessages([{ role: 'user', content: [{ type: 'image', attachment: imageRef }] }]), (error) => error.code === 'UNSUPPORTED_CONTENT')
})
