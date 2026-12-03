/** Harness 消息块 → AutoClaw 使用的 OpenAI Chat 消息。 */

function blocksOf(content) {
	if (Array.isArray(content)) return content
	if (typeof content === 'string') return [{ type: 'text', text: content }]
	return []
}

function textOf(blocks) {
	return blocks.filter((block) => block?.type === 'text' && typeof block.text === 'string').map((block) => block.text).join('')
}

/** 保留合法 Unicode 和换行，清除控制字符与孤立代理对。 */
export function sanitizeText(text) {
	if (typeof text !== 'string' || text === '') return text
	return text
		.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g, '')
		.replace(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
		.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFEFF\uFFFE\uFFFF]/g, '')
}

function preparationError(message) {
	const error = new Error(message)
	error.name = 'AutoClawMessageError'
	error.code = 'UNSUPPORTED_CONTENT'
	error.failure = { message, code: error.code }
	return error
}

/** 同步入口只接受旧的内联图片；引用图片由 prepareChatMessages 解析。 */
function imageDataUrl(block) {
	if (block?.attachment !== undefined) throw preparationError('AutoClaw: 图片引用需要通过 prepareChatMessages 解析')
	const media = typeof block?.mediaType === 'string' ? block.mediaType : 'image/png'
	if (typeof block?.data === 'string' && block.data !== '') {
		return block.data.startsWith('data:') ? block.data : `data:${media};base64,${block.data}`
	}
	throw preparationError('AutoClaw: 图片缺少有效的附件引用或内联数据')
}

function toolResultsOf(message) {
	const results = blocksOf(message?.content)
		.filter((block) => block?.type === 'tool-result')
		.map((block) => ({ callId: String(block.callId ?? block.toolCallId ?? ''), content: blocksOf(block.content) }))
	// DSH 0.2.2 的原生工具结果；同时兼容旧 tool-result 包装块。
	if (message?.role === 'tool' && results.length === 0) {
		results.push({
			callId: String(message.toolCallId ?? message.source?.callId ?? message.tool_call_id ?? ''),
			content: blocksOf(message.content)
		})
	}
	return results
}

/** DSH 工具定义 → OpenAI tools。 */
export function toToolDefs(tools) {
	if (!Array.isArray(tools) || tools.length === 0) return undefined
	const out = []
	for (const tool of tools) {
		const name = String(tool?.name ?? '')
		if (name === '') continue
		out.push({
			type: 'function',
			function: {
				name,
				description: sanitizeText(String(tool?.description ?? '')),
				parameters: tool?.parameters !== null && typeof tool?.parameters === 'object'
					? tool.parameters : { type: 'object', properties: {} }
			}
		})
	}
	return out.length > 0 ? out : undefined
}

function userParts(blocks) {
	const parts = []
	for (const block of blocks) {
		if (block?.type === 'text' && typeof block.text === 'string' && block.text !== '') {
			parts.push({ type: 'text', text: sanitizeText(block.text) })
		} else if (block?.type === 'image') {
			parts.push({ type: 'image_url', image_url: { url: imageDataUrl(block) } })
		} else if (block?.type === 'file') {
			throw preparationError('AutoClaw: 文件引用需要通过 prepareChatMessages 和 fileRequestText 解析')
		}
	}
	return parts
}

/**
 * 同步兼容接口。引用附件请用异步 prepareChatMessages。
 * 工具结果保持 role:tool；工具图片集中放在相邻工具结果之后的 user 轮。
 * @param {ReadonlyArray<any>} messages
 * @param {string} [system]
 * @param {(reason: string) => void} [warn]
 */
export function toChatMessages(messages, system, warn) {
	const out = []
	const followUp = []
	const flush = () => {
		if (followUp.length > 0) out.push({ role: 'user', content: followUp.splice(0) })
	}
	const notes = []
	if (typeof system === 'string' && system.trim() !== '') notes.push(sanitizeText(system.trim()))

	for (const message of messages ?? []) {
		const results = toolResultsOf(message)
		if (results.length === 0) flush()
		for (const result of results) {
			if (result.callId === '') throw preparationError('AutoClaw: 工具结果缺少 toolCallId')
			const parts = userParts(result.content)
			const images = parts.filter((part) => part.type === 'image_url')
			const text = textOf(parts)
			out.push({
				role: 'tool',
				tool_call_id: result.callId,
				content: text !== '' ? text : images.length > 0 ? '(见附图)' : '(无输出)'
			})
			if (images.length > 0) {
				followUp.push({ type: 'text', text: `工具 ${result.callId} 返回了 ${images.length} 张图，附在下面。` }, ...images)
			}
		}
		if (message?.role === 'tool') continue
		const blocks = blocksOf(message?.content).filter((block) => block?.type !== 'tool-result')
		if (blocks.length === 0 && results.length > 0) continue

		switch (message?.role) {
			case 'system':
			case 'developer': {
				if (blocks.some((block) => block?.type === 'image' || block?.type === 'file')) {
					throw preparationError('AutoClaw: system/developer 消息中包含未投影的附件')
				}
				const text = textOf(blocks)
				if (text.trim() !== '') notes.push(sanitizeText(text.trim()))
				break
			}
			case 'assistant': {
				if (blocks.some((block) => block?.type === 'image' || block?.type === 'file')) {
					throw preparationError('AutoClaw: assistant 历史中包含未投影的附件')
				}
				const text = textOf(blocks)
				const calls = blocks.filter((block) => block?.type === 'tool-call').map((block) => ({
					id: String(block.id ?? ''),
					type: 'function',
					function: {
						name: String(block.name ?? ''),
						arguments: typeof block.arguments === 'string' ? sanitizeText(block.arguments) : '{}'
					}
				}))
				// 推理块保持旧行为：不向上游重放。
				if (text.trim() === '' && calls.length === 0) break
				out.push({ role: 'assistant', content: sanitizeText(text), ...(calls.length > 0 ? { tool_calls: calls } : {}) })
				break
			}
			default: {
				const parts = userParts(blocks)
				if (parts.length === 0) break
				if (results.length > 0) followUp.push(...parts)
				else out.push({ role: 'user', content: parts.length === 1 && parts[0].type === 'text' ? parts[0].text : parts })
			}
		}
	}
	flush()

	// 保留固定 persona；调用方指令放到首条 user 的 system-note。
	if (notes.length > 0) {
		const prefix = `[system-note]\n${notes.join('\n\n')}\n[/system-note]`
		const index = out.findIndex((message) => message.role === 'user')
		if (index === -1) out.unshift({ role: 'user', content: prefix })
		else if (typeof out[index].content === 'string') {
			out[index] = { role: 'user', content: `${prefix}\n\n${out[index].content}` }
		} else {
			out[index] = { role: 'user', content: [{ type: 'text', text: prefix }, ...out[index].content] }
		}
	}
	return out
}

/**
 * DSH 0.2.2 引用附件的异步入口。不修改传入的（可能深冻结的）请求。
 *
 * attachments: ctx.attachments（必须保留对象接收者）
 * fileRequestText: ref => ctx.llm.fileRequestText(ref)
 * imageRequestTarget?: ref => adapter.imageRequestTarget(provider, model, ref)
 * 默认 target 与 LlmAdapter 相同：保留 normalized 图片的尺寸和字节目标。
 * 解析失败直接抛出；不把丢图当成成功请求。
 */
export async function prepareChatMessages(request, {
	attachments, fileRequestText, imageRequestTarget, warn, signal = request?.signal
} = {}) {
	signal?.throwIfAborted()
	const resolveContent = async (content) => {
		const out = []
		for (const block of blocksOf(content)) {
			signal?.throwIfAborted()
			if (block?.type === 'image' && block.attachment !== undefined) {
				if (typeof attachments?.readImageRequest !== 'function') {
					throw preparationError('AutoClaw: 图片引用解析需要 attachments.readImageRequest')
				}
				const ref = block.attachment
				if (ref === null || typeof ref !== 'object') throw preparationError('AutoClaw: 图片附件引用无效')
				const target = typeof imageRequestTarget === 'function'
					? imageRequestTarget(ref) : { width: ref.width, height: ref.height, maxBytes: ref.bytes }
				const image = await attachments.readImageRequest(ref, target, signal)
				signal?.throwIfAborted()
				if (!(image?.data instanceof Uint8Array) || image.data.byteLength === 0 || typeof image.mediaType !== 'string' || !image.mediaType.startsWith('image/')) {
					throw preparationError('AutoClaw: 图片引用解析没有返回有效的图像字节')
				}
				out.push({ type: 'image', data: Buffer.from(image.data).toString('base64'), mediaType: image.mediaType })
			} else if (block?.type === 'file') {
				if (typeof fileRequestText !== 'function' || block.attachment === undefined) {
					throw preparationError('AutoClaw: 文件引用解析需要 fileRequestText')
				}
				const text = await fileRequestText(block.attachment)
				signal?.throwIfAborted()
				if (typeof text !== 'string' || text === '') throw preparationError('AutoClaw: 文件引用未生成有效的请求文本')
				out.push({ type: 'text', text })
			} else if (block?.type === 'tool-result') {
				out.push({ ...block, content: await resolveContent(block.content) })
			} else {
				out.push(block)
			}
		}
		return out
	}
	const messages = []
	for (const message of request?.messages ?? []) {
		messages.push({ ...message, content: await resolveContent(message?.content) })
	}
	signal?.throwIfAborted()
	return toChatMessages(messages, request?.system, warn)
}
