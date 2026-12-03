import * as messages from './messages.js'
import { PROVIDER_ID, PROVIDER_NAME } from './product.js'
import { AutoClawError } from './failure.js'
import { asLlmError } from './llm-error.js'

const MAX_DEFAULT_OUTPUT = 32768
const COMPACTION_HEADROOM = 65536

function modelInfo(entry, provider) {
  return {
    provider,
    id: entry.id,
    name: entry.name,
    description: entry.tooltip,
    inputModalities: entry.imageEnabled ? ['text', 'image'] : ['text'],
    ...(Number.isFinite(entry.creditCostFactor)
      ? { badge: { text: `×${entry.creditCostFactor}`, tone: 'neutral' } }
      : {})
  }
}

function resolvedModelInfo(entry, provider) {
  const info = modelInfo(entry, provider)
  const upstreamWindow = Number.isSafeInteger(entry.contextWindow) && entry.contextWindow > 0 ? entry.contextWindow : undefined
  const override = Number.isSafeInteger(entry.contextOverride) && entry.contextOverride > 0 ? entry.contextOverride : undefined
  const contextWindow = upstreamWindow === undefined ? override : override === undefined ? upstreamWindow : Math.min(upstreamWindow, override)
  if (contextWindow !== undefined) info.context = { contextWindow }

  const advertisedOutput = Number.isSafeInteger(entry.maxTokens) && entry.maxTokens > 0 ? entry.maxTokens : undefined
  if (advertisedOutput !== undefined) {
    const headroomCap = contextWindow === undefined ? Number.POSITIVE_INFINITY : contextWindow - COMPACTION_HEADROOM
    const capped = Math.min(advertisedOutput, MAX_DEFAULT_OUTPUT, headroomCap)
    if (capped > 0) info.defaultMaxTokens = capped
  }
  return info
}

export function createHttpAdapter(runtime, { getAttachments, fileRequestText } = {}) {
  const adapter = {
    providerInfo(provider) {
      return { id: provider, name: PROVIDER_NAME }
    },
    providerRetryPolicy() {
      return Object.freeze({ mode: 'normal', maxRetries: 0, retryableCodes: Object.freeze(['TRANSPORT', 'TIMEOUT']), initialDelayMs: 500, maxDelayMs: 4000, jitterRatio: 0.2 })
    },
    imageRequestPricing() {
      return undefined
    },
    imageRequestTarget(_provider, _model, image) {
      if (!image) return undefined
      return { width: image.width, height: image.height, maxBytes: image.bytes }
    },
    async listModels(provider) {
      return (await runtime.modelEntries()).filter(model => model.enabled).map(model => modelInfo(model, provider))
    },
    async resolveModel(provider, model, signal) {
      const entries = await runtime.modelEntries(signal)
      const entry = entries.find(item => item.id === model)
      if (entry && !entry.enabled || !entry && runtime.settings.disabledModels.includes(model)) {
        throw asLlmError(new AutoClawError('此模型已在 AutoClaw 连接卡中关闭。', 'UNKNOWN_MODEL'))
      }
      return resolvedModelInfo(entry ?? {id:model, name:model, imageEnabled:false}, provider)
    },
    async prepareCall(provider, model, signal) {
      let snapshot
      try {
        snapshot = await runtime.captureCall(model, signal)
      } catch (error) {
        throw asLlmError(error)
      }
      return {
        model: resolvedModelInfo(snapshot.entry, provider),
        stream: options => adapter.streamWithSnapshot(options, snapshot)
      }
    },
    async *streamWithSnapshot(request, snapshot) {
      try {
        request.signal?.throwIfAborted()
        const hasImage = (request.messages ?? []).some(message => (Array.isArray(message.content) ? message.content : []).some(block => block?.type === 'image' && !block.offloaded))
        if (hasImage && !snapshot.entry.imageEnabled) throw new AutoClawError('所选模型未启用图片输入，请在 AutoClaw 连接卡开启或选择支持图片的模型。', 'UNSUPPORTED_CONTENT')
        const translated = await messages.prepareChatMessages(request, {
          attachments: getAttachments?.(),
          fileRequestText,
          imageRequestTarget: image => adapter.imageRequestTarget(PROVIDER_ID, request.model, image),
          signal: request.signal
        })
        yield* runtime.streamPrepared(request, translated, snapshot)
      } catch (error) {
        throw asLlmError(error)
      }
    },
    async *stream(request) {
      let snapshot
      try {
        snapshot = await runtime.captureCall(request.model, request.signal)
      } catch (error) {
        throw asLlmError(error)
      }
      yield* adapter.streamWithSnapshot(request, snapshot)
    }
  }
  return adapter
}

export { modelInfo, resolvedModelInfo }
