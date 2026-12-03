import { tryDshLlm } from './dsh-peer.js'

const llm = tryDshLlm()
const LlmError = llm?.LlmError
const BUILTIN_CODES = new Set(Object.keys(llm?.LLM_FAILURE_CODES ?? {}))

/** Convert plugin failures to the live DSH taxonomy without changing their facts. */
export function asLlmError(error, fallbackCode = 'SERVER') {
  if (!LlmError || error?.name === 'LlmError') return error
  const failure = error?.failure && typeof error.failure === 'object' ? error.failure : {}
  const message = String(failure.message ?? error?.message ?? 'AutoClaw 请求失败')
  const code = String(failure.code ?? error?.code ?? fallbackCode)
  const rawStatus = failure.status ?? error?.status
  const status = Number.isInteger(rawStatus) && rawStatus >= 100 && rawStatus <= 599 ? rawStatus : undefined
  const requestId = typeof (failure.requestId ?? error?.requestId) === 'string' ? (failure.requestId ?? error.requestId) : undefined
  const rawRetryAfter = failure.providerRetryAfterMs ?? error?.providerRetryAfterMs
  const providerRetryAfterMs = Number.isFinite(rawRetryAfter) && rawRetryAfter > 0 ? rawRetryAfter : undefined
  const facts = {
    message,
    code,
    ...(status === undefined ? {} : { status }),
    ...(requestId ? { requestId } : {}),
    ...(providerRetryAfterMs === undefined ? {} : { providerRetryAfterMs })
  }
  if (BUILTIN_CODES.has(code)) return new LlmError(message, code, { ...facts, cause: error })
  return LlmError.fromFailure(facts, { cause: error })
}

export { BUILTIN_CODES }
