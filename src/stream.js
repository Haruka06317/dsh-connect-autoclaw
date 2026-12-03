/**
 * AutoClaw 原生 HTTP SSE 协议与 Harness 块事件翻译。
 * 保留已捕获的 persona、请求头和路径；限长使用 max_completion_tokens，
 * 不发送会触发上游 406 的 max_tokens。DSH system 由 messages.js 放入 user note。
 */
import { randomUUID } from 'node:crypto'
import { API_BASE, ERROR_CODES, INFER_PATH, PROVIDER_ID, PROVIDER_NAME } from './product.js'
import { apiBase } from './endpoint.js'
import { buildHeaders, isWafBlock } from './headers.js'
import { explainError } from './adapter.js'
import { AUTOCLAW_PERSONA } from './persona.js'
import { toChatMessages as buildMessages, toToolDefs } from './messages.js'
import { fetchWithSignal, readSse, readText, requestScope, waitForRetry } from './transport.js'

import { AutoClawError, errorField, normalizeFailure, safeDiagnostics } from './failure.js'
export { AutoClawError } from './failure.js'

export function detectQuotaExhausted(error) {
	if (error?.kind === 'busy' || error?.kind === 'quota' || error?.code === ERROR_CODES.PAY_VIEW) return true
	const text = `${error?.message ?? ''}${error?.detail ?? ''}${typeof error?.failure === 'string' ? error.failure : error?.failure?.message ?? ''}`
	return text.includes('810001') || text.includes('pay-view')
}

function codeOf(kind, status) {
	if (kind === 'auth' || status === 401) return 'AUTH'
	if (kind === 'model') return 'UNSUPPORTED_CONTENT'
	if (kind === 'busy' || kind === 'quota' || status === 429) return 'RATE_LIMIT'
	return 'SERVER'
}

/** 旧的 request 形态同步入口。 */
export function toChatMessages(request) {
	return buildMessages(request?.messages, request?.system)
}
export { toToolDefs, prepareChatMessages } from './messages.js'

export function buildBody({ model, messages = [], maxTokens, tools, temperature, stop, reasoningEffort }) {
	const body = {
		model,
		messages: [{ role: 'system', content: AUTOCLAW_PERSONA }, ...messages],
		stream: true,
		stream_options: { include_usage: true },
		store: false
	}
	if (Number.isSafeInteger(maxTokens) && maxTokens > 0) body.max_completion_tokens = maxTokens
	if (temperature !== undefined) {
		if (!Number.isFinite(temperature)) throw new TypeError('temperature must be finite')
		body.temperature = temperature
	}
	if (stop !== undefined) {
		if (!Array.isArray(stop) || stop.some((value) => typeof value !== 'string')) throw new TypeError('stop must be a string array')
		body.stop = stop
	}
	if (reasoningEffort !== undefined) {
		if (typeof reasoningEffort !== 'string' || reasoningEffort === '') throw new TypeError('reasoningEffort must be a non-empty string')
		body.reasoning_effort = reasoningEffort
	}
	const defs = toToolDefs(tools)
	if (defs !== undefined) body.tools = defs
	return body
}

/** 每个索引恰好开/关一次；工具 id/name 是增量，发往 DSH 的值是累积值。 */
export class StreamTranslator {
	constructor() {
		this.open = new Map()
		this.nextIndex = 0
		this.brokenToolCall = false
	}

	slot(key, kind) {
		let block = this.open.get(key)
		if (block === undefined) {
			block = { index: this.nextIndex++, kind, text: '', args: '', id: '', name: '', started: false }
			this.open.set(key, block)
		}
		return block
	}

	start(block, out) {
		if (block.started) return
		block.started = true
		out.push({ type: 'block-start', index: block.index, blockType: block.kind })
	}

	push(delta) {
		const out = []
		if (delta === null || typeof delta !== 'object') return out
		const reasoning = delta.reasoning_content ?? delta.reasoning
		if (typeof reasoning === 'string' && reasoning !== '') {
			const block = this.slot('reasoning', 'reasoning')
			this.start(block, out)
			block.text += reasoning
			out.push({ type: 'reasoning-delta', index: block.index, text: reasoning })
		}
		if (typeof delta.content === 'string' && delta.content !== '') {
			const block = this.slot('text', 'text')
			this.start(block, out)
			block.text += delta.content
			out.push({ type: 'text-delta', index: block.index, text: delta.content })
		}
		if (Array.isArray(delta.tool_calls)) {
			for (const call of delta.tool_calls) {
				if (call === null || typeof call !== 'object') continue
				const position = Number(call.index ?? 0)
				if (!Number.isSafeInteger(position) || position < 0) throw new AutoClawError('AutoClaw: 工具调用索引无效', 'PROTOCOL_ERROR')
				const block = this.slot(`tool:${position}`, 'tool-call')
				this.start(block, out)
				const id = typeof call.id === 'string' ? call.id : ''
				const name = typeof call.function?.name === 'string' ? call.function.name : ''
				const args = typeof call.function?.arguments === 'string' ? call.function.arguments : ''
				block.id += id
				block.name += name
				block.args += args
				if (id !== '' || name !== '' || args !== '') {
					out.push({
						type: 'tool-call-delta', index: block.index, id: block.id,
						...(block.name !== '' ? { name: block.name } : {}), argumentsDelta: args
					})
				}
			}
		}
		return out
	}

	closeAll() {
		const out = []
		for (const block of [...this.open.values()].sort((a, b) => a.index - b.index)) {
			if (block.kind === 'tool-call') {
				const raw = block.args === '' ? '{}' : block.args
				let broken = block.id === '' || block.name === ''
				try { JSON.parse(raw) } catch { broken = true }
				if (broken) this.brokenToolCall = true
				this.start(block, out)
				out.push({ type: 'block-end', index: block.index, block: { type: 'tool-call', id: block.id, name: block.name, arguments: raw } })
			} else if (block.text !== '') {
				out.push({ type: 'block-end', index: block.index, block: { type: block.kind, text: block.text } })
			}
		}
		this.open.clear()
		return out
	}
}

export function mapFinish(reason, sawToolCall, brokenToolCall) {
	if (reason === 'aborted' || reason === 'cancelled') return { kind: 'aborted', failure: { message: 'AutoClaw: 上游中断了对话', code: 'ABORTED' } }
	if (reason === 'error' || reason === 'content_filter') return { kind: 'error', failure: { message: `AutoClaw: 上游终止原因 ${reason}`, code: reason === 'content_filter' ? 'UNSUPPORTED_CONTENT' : 'SERVER' } }
	if (brokenToolCall || reason === 'length') return { kind: 'max-tokens' }
	if (reason === 'tool_calls' || reason === 'function_call' || sawToolCall) return { kind: 'tool-calls' }
	return { kind: 'stop' }
}

function upstreamFailure(status, text, forceError = false) {
	let parsed
	try { parsed = JSON.parse(text) } catch {}
	const nested = parsed?.error
	const source = nested !== null && typeof nested === 'object' ? nested : parsed
	const detail = source !== undefined ? JSON.stringify(source) : text
	const explained = explainError(status, detail)
	const message = typeof nested === 'string' ? nested : source?.message ?? source?.msg
	const error = new AutoClawError(`AutoClaw: ${message || (forceError && !parsed ? text : explained.message) || '上游返回错误事件'}`, codeOf(explained.kind, status), text)
	error.kind = explained.kind
	error.retryable = explained.retryable === true && (!forceError || source?.code !== undefined)
	error.status = status
	error.failure.status = status
	return error
}

function mergeUsage(previous, next) {
	if (next === null || typeof next !== 'object' || Array.isArray(next)) return previous
	return {
		...previous, ...next,
		prompt_tokens_details: { ...previous?.prompt_tokens_details, ...next.prompt_tokens_details },
		completion_tokens_details: { ...previous?.completion_tokens_details, ...next.completion_tokens_details }
	}
}

/**
 * timeoutMs is a shared hard budget; optional idleTimeoutMs measures meaningful progress.
 * A recognized finish_reason drains trailing usage for at most finishGraceMs, never indefinitely.
 * Caller cancellation keeps its identity. Once any block is yielded, this call never replays.
 */
export async function* streamChat({
	token, model, messages, signal, cookie, maxTokens, tools, attempts = 2, sessionId, queryId,
	temperature, stop, reasoningEffort, fetcher = globalThis.fetch, timeoutMs = 300000,
	idleTimeoutMs = 0, finishGraceMs = 1500, onDiagnostics
}) {
	if (!Number.isSafeInteger(attempts) || attempts < 1) throw new RangeError('attempts must be a positive integer')
	if (!Number.isFinite(finishGraceMs) || finishGraceMs <= 0 || finishGraceMs > 2147483647) throw new RangeError('finishGraceMs must be finite and between 0 and 2147483647 milliseconds')
	const body = JSON.stringify(buildBody({ model, messages, maxTokens, tools, temperature, stop, reasoningEffort }))
	const scope = requestScope(signal, timeoutMs, { idleTimeoutMs })
	const started = performance.now()
	let state = { startedAt: Date.now(), phase: 'headers', headersReceived: false, timeoutMs, idleTimeoutMs, finishGraceMs, responseBytes: 0 }
	let lastProgress = started
	let jar = typeof cookie === 'string' ? cookie : ''
	const sid = sessionId ?? randomUUID()
	const qid = queryId ?? randomUUID()
	const secrets = () => [token, cookie, jar, ...[cookie, jar].flatMap(value => typeof value === 'string' ? value.split(';').map(part => part.slice(part.indexOf('=') + 1).trim()).filter(Boolean) : [])]
	const diagnostics = () => ({ ...state, elapsedMs: Math.round(performance.now() - started), idleMs: Math.round(performance.now() - lastProgress) })
	const wrap = cause => {
		if (signal?.aborted) throw signal.reason
		const source = scope.signal.aborted ? scope.signal.reason : cause
		let error = source
		if (!(source instanceof AutoClawError) && !scope.signal.aborted) {
			const code = errorField(source, 'name') === 'AbortError' ? 'ABORTED' : errorField(source, 'code') === 'ERR_ENCODING_INVALID_ENCODED_DATA' ? 'PROTOCOL_ERROR' : 'TRANSPORT'
			error = new AutoClawError(`AutoClaw: 对话传输失败 —— ${errorField(source, 'message') ?? '传输异常'}`, code, undefined, { cause: source })
			error.retryable = code === 'TRANSPORT'
		}
		return normalizeFailure(error, { secrets: secrets(), context: diagnostics() })
	}
	try {
		for (let attempt = 1; attempt <= attempts; attempt++) {
			let sawOutput = false
			state = { startedAt: state.startedAt, phase: 'headers', headersReceived: false, timeoutMs, idleTimeoutMs, finishGraceMs, responseBytes: 0, attempt }
			lastProgress = performance.now()
			try {
				scope.check()
				const res = await fetchWithSignal(fetcher, apiBase(API_BASE) + INFER_PATH, {
					method: 'POST',
					headers: buildHeaders({ token, kind: 'inference', model, cookie: jar || undefined, sessionId: sid, queryId: qid }),
					body, signal: scope.signal
				})
				scope.check()
				Object.assign(state, { phase: 'body', headersReceived: true, headersAt: Date.now(), status: res.status, requestId: res.headers.get('x-request-id') ?? res.headers.get('request-id') ?? undefined })
				lastProgress = performance.now()
				scope.startIdle()
				const noteChunk = chunk => {
					scope.check()
					state.firstByteAt ??= Date.now()
					state.lastByteAt = Date.now()
					state.responseBytes += chunk.byteLength ?? 0
				}
				const acw = /acw_tc=([^;\s]+)/.exec(res.headers.get('set-cookie') ?? '')
				if (acw) jar = `acw_tc=${acw[1]}`
				if (!res.ok) {
					const text = await readText(res.body, scope.signal, chunk => { noteChunk(chunk); scope.progress(); lastProgress = performance.now() })
					scope.check()
					if (isWafBlock(res.status, text, res.headers)) {
						const error = new AutoClawError('AutoClaw 上游返回 406（请求体未通过校验）', 'TRANSIENT')
						error.retryable = true
						error.failure.status = res.status
						throw error
					}
					throw upstreamFailure(res.status, text)
				}
				if (!res.body || typeof res.body.getReader !== 'function') throw new AutoClawError('AutoClaw: 上游响应没有流式 body', 'EMPTY_RESPONSE')
				const tr = new StreamTranslator()
				let usage
				let finishReason
				let terminated = false
				let sawToolCall = false
				let finishTimer
				let finishDeadline
				const drain = new AbortController()
				const drainReason = new Error('AutoClaw: terminal usage drain complete')
				const readSignal = AbortSignal.any([scope.signal, drain.signal])
				const checkDrain = () => {
					scope.check()
					if (finishDeadline !== undefined && performance.now() >= finishDeadline) drain.abort(drainReason)
					readSignal.throwIfAborted()
				}
				try {
					for await (const event of readSse(res.body, readSignal, chunk => { noteChunk(chunk); checkDrain() })) {
						checkDrain()
						const payload = event.data.trim()
						if (event.event === 'error') throw upstreamFailure(200, payload, true)
						if (payload === '[DONE]') { terminated = true; state.endMode = 'done'; state.terminalAt ??= Date.now(); break }
						if (payload === '') continue
						let frame
						try { frame = JSON.parse(payload) } catch { throw new AutoClawError('AutoClaw: 上游 SSE data 不是有效 JSON', 'PROTOCOL_ERROR') }
						if (frame === null || typeof frame !== 'object' || Array.isArray(frame)) throw new AutoClawError('AutoClaw: 上游 SSE data 不是消息对象', 'PROTOCOL_ERROR')
						if (frame.error !== undefined && frame.error !== null || frame.code !== undefined && frame.code !== 0 && frame.code !== '0') throw upstreamFailure(200, payload, true)
						const choice = frame.choices?.[0]
						const fr = choice?.finish_reason
						if (typeof fr === 'string' && fr !== '') {
							if (['error', 'content_filter', 'aborted', 'cancelled'].includes(fr)) {
								const reason = mapFinish(fr, false, false)
								throw new AutoClawError(reason.failure.message, reason.failure.code)
							}
							if (!['stop', 'length', 'tool_calls', 'function_call'].includes(fr)) throw new AutoClawError(`AutoClaw: 未识别的 finish_reason ${fr}`, 'PROTOCOL_ERROR')
							if (finishReason !== undefined && fr !== finishReason) throw new AutoClawError('AutoClaw: 冲突的 finish_reason', 'PROTOCOL_ERROR')
						}
						const delta = choice?.delta ?? {}
						const contentAfterFinish = [delta.content, delta.reasoning_content, delta.reasoning].some(value => typeof value === 'string' && value !== '') || Array.isArray(delta.tool_calls) && delta.tool_calls.length > 0
						if (finishReason !== undefined && contentAfterFinish) throw new AutoClawError('AutoClaw: 结束原因之后仍有内容增量', 'PROTOCOL_ERROR')
						usage = mergeUsage(usage, frame.usage)
						if (Array.isArray(delta.tool_calls) && delta.tool_calls.length > 0) sawToolCall = true
						const events = tr.push(delta)
						if (events.some(event => event.type.endsWith('-delta')) || mapUsage(frame.usage) !== undefined) {
							scope.progress()
							lastProgress = performance.now()
						}
						if (typeof fr === 'string' && fr !== '' && finishReason === undefined) {
							finishReason = fr
							terminated = true
							Object.assign(state, { phase: 'draining', terminalAt: Date.now(), finishReason })
							scope.stopIdle()
							finishDeadline = performance.now() + finishGraceMs
							finishTimer = setTimeout(() => drain.abort(drainReason), finishGraceMs)
						}
						for (const ev of events) {
							scope.check()
							if (ev.type.endsWith('-delta')) { state.firstDeltaAt ??= Date.now(); state.lastDeltaAt = Date.now() }
							if (ev.type === 'text-delta') state.firstTextAt ??= Date.now()
							sawOutput = true
							yield ev
						}
					}
					state.endMode ??= 'eof'
				} catch (error) {
					scope.check()
					if (!drain.signal.aborted || error !== drainReason || finishReason === undefined) throw error
					state.endMode = 'grace'
				} finally {
					clearTimeout(finishTimer)
					scope.stopIdle()
				}
				scope.check()
				if (!terminated) {
					const error = new AutoClawError('AutoClaw: SSE 在结束标记之前中断', 'TRUNCATED_RESPONSE')
					error.retryable = true
					throw error
				}
				for (const ev of tr.closeAll()) {
					scope.check()
					sawOutput = true
					yield ev
				}
				if (!sawOutput) throw new AutoClawError('AutoClaw: 上游没有返回任何内容', 'EMPTY_RESPONSE')
				const mappedUsage = mapUsage(usage)
				state.usageState = mappedUsage === undefined ? 'missing' : state.endMode === 'grace' ? 'partial' : 'reported'
				if (mappedUsage !== undefined) {
					scope.check()
					yield { type: 'usage', usage: mappedUsage }
				}
				scope.check()
				state.phase = 'complete'
				yield { type: 'finish', reason: mapFinish(finishReason, sawToolCall, tr.brokenToolCall) }
				return
			} catch (cause) {
				const error = wrap(cause)
				if (sawOutput || error.retryable !== true || attempt >= attempts) throw error
				scope.stopIdle()
				state.phase = 'backoff'
				await waitForRetry(1000 * attempt, scope.signal)
			}
		}
	} catch (cause) {
		throw wrap(cause)
	} finally {
		scope.dispose()
		try { if (typeof onDiagnostics === 'function') onDiagnostics(safeDiagnostics(diagnostics(), secrets())) } catch {}
	}
}

export { PROVIDER_ID, PROVIDER_NAME }

/** TokenUsage 必须含 inputTokens/outputTokens；输入缓存与未缓存计数互斥。 */
export function mapUsage(raw) {
	if (raw === null || typeof raw !== 'object') return undefined
	const count = (value) => Number.isFinite(value) && value >= 0 ? value : undefined
	const prompt = count(raw.prompt_tokens)
	const completion = count(raw.completion_tokens)
	const total = count(raw.total_tokens)
	const rawCached = count(raw.prompt_tokens_details?.cached_tokens)
	const reasoning = count(raw.completion_tokens_details?.reasoning_tokens)
	if ([prompt, completion, total, rawCached, reasoning].every((value) => value === undefined)) return undefined
	const cached = prompt === undefined ? rawCached ?? 0 : Math.min(prompt, rawCached ?? 0)
	return {
		inputTokens: Math.max(0, (prompt ?? 0) - cached),
		outputTokens: completion ?? 0,
		totalTokens: total ?? (prompt ?? cached) + (completion ?? 0),
		...(cached > 0 ? { cacheReadTokens: cached } : {}),
		...(reasoning === undefined ? {} : { reasoningTokens: reasoning })
	}
}
