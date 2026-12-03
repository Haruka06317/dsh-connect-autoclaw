/** 有界、可取消的传输工具；不拥有上游 URL、凭据或业务协议。 */

export function requestScope(callerSignal, timeoutMs = 300000, { idleTimeoutMs = 0 } = {}) {
	for (const [name, value, allowZero] of [['timeoutMs', timeoutMs, false], ['idleTimeoutMs', idleTimeoutMs, true]]) {
		if (!Number.isFinite(value) || value < 0 || !allowZero && value === 0 || value > 2147483647) throw new RangeError(`${name} must be finite and between 0 and 2147483647 milliseconds`)
	}
	const controller = new AbortController()
	const deadline = performance.now() + timeoutMs
	let idleDeadline
	let idleTimer
	const forward = () => controller.abort(callerSignal.reason)
	if (callerSignal?.aborted) forward()
	else callerSignal?.addEventListener('abort', forward, { once: true })
	const expire = kind => {
		if (controller.signal.aborted) return
		const error = new Error(kind === 'idle' ? `AutoClaw: 对话有效进展空闲超过 ${idleTimeoutMs}ms` : `AutoClaw: 对话总耗时超过 ${timeoutMs}ms`)
		error.name = 'TimeoutError'
		error.code = 'TIMEOUT'
		error.timeoutKind = kind
		error.failure = { message: error.message, code: error.code }
		controller.abort(error)
	}
	const timer = setTimeout(() => expire('total'), timeoutMs)
	const check = () => {
		const now = performance.now()
		if (now >= deadline) expire('total')
		else if (idleDeadline !== undefined && now >= idleDeadline) expire('idle')
		controller.signal.throwIfAborted()
	}
	const stopIdle = () => { clearTimeout(idleTimer); idleTimer = undefined; idleDeadline = undefined }
	const startIdle = () => {
		check()
		if (!idleTimeoutMs) return
		clearTimeout(idleTimer)
		idleDeadline = performance.now() + idleTimeoutMs
		idleTimer = setTimeout(() => { if (performance.now() >= deadline) expire('total'); else expire('idle') }, idleTimeoutMs)
	}
	return {
		signal: controller.signal,
		check,
		startIdle,
		progress() { if (idleDeadline !== undefined) startIdle(); else check() },
		stopIdle,
		dispose() {
			clearTimeout(timer)
			stopIdle()
			callerSignal?.removeEventListener('abort', forward)
		}
	}
}

/** 即使注入的 mock/SDK 没有主动响应取消，也及时结束等待。 */
export function withSignal(value, signal) {
	return new Promise((resolve, reject) => {
		const cleanup = () => signal?.removeEventListener('abort', abort)
		const abort = () => { cleanup(); reject(signal.reason) }
		Promise.resolve(value).then(
			(result) => { cleanup(); resolve(result) },
			(error) => { cleanup(); reject(error) }
		)
		if (signal?.aborted) abort()
		else signal?.addEventListener('abort', abort, { once: true })
	})
}

export function waitForRetry(ms, signal) {
	signal?.throwIfAborted()
	return new Promise((resolve, reject) => {
		const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort) }
		const abort = () => { cleanup(); reject(signal.reason) }
		const timer = setTimeout(() => { cleanup(); resolve() }, ms)
		if (signal?.aborted) abort()
		else signal?.addEventListener('abort', abort, { once: true })
	})
}

/** 完整 SSE 行/事件解码：CRLF、单独 CR/LF、多行 data、注释与 EOF 尾帧。 */
export class SseDecoder {
	constructor() {
		this.buffer = ''
		this.data = []
		this.event = ''
		this.initial = true
	}

	push(text, final = false) {
		if (this.initial && text !== '') {
			this.initial = false
			text = text.replace(/^\uFEFF/, '')
		}
		this.buffer += text
		const out = []
		for (;;) {
			const match = /[\r\n]/.exec(this.buffer)
			if (match === null) break
			const i = match.index
			if (!final && this.buffer[i] === '\r' && i === this.buffer.length - 1) break
			const width = this.buffer[i] === '\r' && this.buffer[i + 1] === '\n' ? 2 : 1
			this.line(this.buffer.slice(0, i), out)
			this.buffer = this.buffer.slice(i + width)
		}
		if (final) {
			if (this.buffer !== '') this.line(this.buffer, out)
			this.buffer = ''
			this.dispatch(out)
		}
		return out
	}

	line(line, out) {
		if (line === '') { this.dispatch(out); return }
		if (line.startsWith(':')) return
		const colon = line.indexOf(':')
		const field = colon === -1 ? line : line.slice(0, colon)
		let value = colon === -1 ? '' : line.slice(colon + 1)
		if (value.startsWith(' ')) value = value.slice(1)
		if (field === 'data') this.data.push(value)
		else if (field === 'event') this.event = value
	}

	dispatch(out) {
		// 即使服务端忘了 data 行，也不要吞掉显式 error 事件。
		if (this.data.length > 0 || this.event === 'error') {
			out.push({ event: this.event, data: this.data.join('\n') })
		}
		this.data = []
		this.event = ''
	}
}

async function* readChunks(body, signal, onChunk) {
	const reader = body.getReader()
	let ended = false
	let cancelled = false
	const cancel = () => {
		if (cancelled || ended) return
		cancelled = true
		// 不等待损坏或不响应取消的底层流，避免清理阶段再次挂起。
		try { Promise.resolve(reader.cancel(signal?.reason)).catch(() => {}) } catch {}
	}
	signal?.addEventListener('abort', cancel, { once: true })
	try {
		for (;;) {
			signal?.throwIfAborted()
			const { done, value } = await withSignal(reader.read(), signal)
			signal?.throwIfAborted()
			if (done) { ended = true; return }
			onChunk?.(value)
			yield value
		}
	} finally {
		signal?.removeEventListener('abort', cancel)
		cancel()
		try { reader.releaseLock() } catch {}
	}
}

export async function* readSse(body, signal, onChunk) {
	const decoder = new TextDecoder('utf-8', { fatal: true })
	const sse = new SseDecoder()
	for await (const chunk of readChunks(body, signal, onChunk)) {
		for (const event of sse.push(decoder.decode(chunk, { stream: true }))) {
			signal?.throwIfAborted()
			yield event
		}
	}
	for (const event of sse.push(decoder.decode(), true)) {
		signal?.throwIfAborted()
		yield event
	}
}

/** HTTP 错误体也走同一可取消读取，避免 text() 在注入的 fetcher 中悬挂。 */
export async function readText(body, signal, onChunk) {
	if (!body) return ''
	const decoder = new TextDecoder()
	let text = ''
	for await (const chunk of readChunks(body, signal, onChunk)) text += decoder.decode(chunk, { stream: true })
	return text + decoder.decode()
}

/** 取消等待后，晚到的响应仍需关闭，防止 SDK 忽略 signal 时遗留连接。 */
export async function fetchWithSignal(fetcher, url, init) {
	const pending = Promise.resolve().then(() => {
		init.signal?.throwIfAborted()
		return fetcher(url, init)
	})
	try {
		return await withSignal(pending, init.signal)
	} catch (error) {
		if (init.signal?.aborted) {
			pending.then((res) => {
				try { Promise.resolve(res?.body?.cancel(init.signal.reason)).catch(() => {}) } catch {}
			}, () => {})
		}
		throw error
	}
}
