/** Bounded, credential-free diagnostics shared by the stream and runtime boundaries. */
const bases = new WeakMap()

// Read only data properties: SDK getters/proxies must not replace the primary failure.
export function errorField(value, key) {
  try {
    for (let depth = 0; value !== null && (typeof value === 'object' || typeof value === 'function') && depth < 3; depth++) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if (descriptor) return 'value' in descriptor ? descriptor.value : undefined
      value = Object.getPrototypeOf(value)
    }
  } catch {}
}

export function redactFailureText(value, secrets = [], limit = 600) {
  let text = typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''
  for (const secret of secrets) if (typeof secret === 'string' && secret !== '') text = text.split(secret).join('[redacted]')
  text = text.replace(/\b(Bearer|Basic)\s+[^\s"'<>;,]+/gi, '$1 [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/\b((?:set-cookie|cookie)\s*[:=]\s*)[^\r\n]+/gi, '$1[redacted]')
    .replace(/\b((?:access[_-]?token|refresh[_-]?token|api[_-]?key|token|authorization|x-authorization|cookie|set-cookie)\s*[=:]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;}]+)/gi, '$1[redacted]')
    .replace(/https?:\/\/[^\s"'<>]+/gi, value => {
      try { const url = new URL(value); return `${url.protocol}//${url.host}/[redacted-path]` } catch { return '[redacted-url]' }
    })
  return text.replace(/[\r\n\t]/g, ' ').slice(0, limit)
}

const diagnosticNumbers = ['startedAt', 'headersAt', 'firstByteAt', 'lastByteAt', 'firstDeltaAt', 'firstTextAt', 'lastDeltaAt', 'terminalAt', 'elapsedMs', 'idleMs', 'timeoutMs', 'idleTimeoutMs', 'finishGraceMs', 'attempt', 'responseBytes']
const diagnosticStrings = ['phase', 'timeoutKind', 'finishReason', 'endMode', 'usageState']

export function safeDiagnostics(value, secrets = []) {
  const result = {}
  for (const key of diagnosticNumbers) {
    const field = errorField(value, key)
    if (Number.isFinite(field) && field >= 0) result[key] = field
  }
  for (const key of diagnosticStrings) {
    const field = errorField(value, key)
    if (typeof field === 'string') result[key] = redactFailureText(field, secrets, 64)
  }
  const received = errorField(value, 'headersReceived')
  if (typeof received === 'boolean') result.headersReceived = received
  return result
}

/** Never walk request/header/stack objects. Bound both depth and AggregateError width. */
function safeCause(value, secrets) {
  const seen = new WeakSet()
  let remaining = 8
  const visit = (current, depth) => {
    if (current === null || current === undefined || remaining <= 0 || depth > 4) return undefined
    remaining--
    if (typeof current !== 'object' && typeof current !== 'function') return { message: redactFailureText(current, secrets, 192) }
    if (seen.has(current)) return { message: '[circular cause]' }
    seen.add(current)
    const result = {}
    for (const [key, limit] of [['name', 48], ['message', 192], ['code', 64], ['syscall', 48], ['address', 128]]) {
      const field = errorField(current, key)
      if (typeof field === 'string') result[key] = redactFailureText(field, secrets, limit)
    }
    const port = errorField(current, 'port')
    if (Number.isInteger(port) && port >= 0 && port <= 65535) result.port = port
    const nested = visit(errorField(current, 'cause'), depth + 1)
    if (nested !== undefined) result.cause = nested
    const errors = errorField(current, 'errors')
    let isArray = false
    try { isArray = Array.isArray(errors) } catch {}
    if (isArray) {
      result.errors = []
      const length = errorField(errors, 'length')
      for (let index = 0; index < Math.min(Number.isSafeInteger(length) ? length : 0, 3); index++) {
        const member = visit(errorField(errors, String(index)), depth + 1)
        if (member !== undefined) result.errors.push(member)
      }
    }
    return result
  }
  return visit(value, 0)
}

function primaryCause(cause) {
  if (!cause || cause.message === '[circular cause]') return undefined
  return primaryCause(cause.cause) ?? cause.errors?.map(primaryCause).find(Boolean) ?? (cause.code || cause.message || cause.address ? cause : undefined)
}

/** Own code + failure preserve the DSH cross-package failure snapshot contract. */
export class AutoClawError extends Error {
  constructor(message, code = 'SERVER', detail, options = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'AutoClawError'
    this.code = code
    this.detail = detail
    this.failure = { message, code }
    if (options.diagnostics !== undefined) this.diagnostics = options.diagnostics
  }
}

/** Preserve useful facts through both wrapping boundaries without exposing the original Error. */
export function normalizeFailure(original, { secrets = [], context = {}, code } = {}) {
  const carried = errorField(original, 'failure')
  const selectedCode = code ?? errorField(original, 'code') ?? errorField(carried, 'code')
  const failureCode = typeof selectedCode === 'string' && selectedCode !== '' ? redactFailureText(selectedCode, secrets, 64) : 'SERVER'
  const diagnostics = { ...safeDiagnostics(errorField(original, 'diagnostics'), secrets), ...safeDiagnostics(context, secrets) }
  const timeoutKind = errorField(original, 'timeoutKind')
  if (typeof timeoutKind === 'string') diagnostics.timeoutKind = redactFailureText(timeoutKind, secrets, 64)
  const isWrapped = errorField(original, 'name') === 'AutoClawError'
  const sourceCause = isWrapped ? errorField(original, 'cause') : errorField(original, 'cause') ?? original
  const cause = safeCause(sourceCause, secrets)
  const leaf = primaryCause(cause)
  const nativeCode = leaf?.code
  const base = redactFailureText(bases.get(original) ?? errorField(original, 'message') ?? 'AutoClaw: 请求失败', secrets, 600)
  const facts = []
  if (nativeCode && nativeCode !== failureCode) facts.push(`cause=${nativeCode}`)
  if (leaf?.address) facts.push(`address=${leaf.address}`)
  if (leaf?.port !== undefined) facts.push(`port=${leaf.port}`)
  if (leaf?.message && !base.includes(leaf.message)) facts.push(`reason=${leaf.message}`)
  if (diagnostics.phase) facts.push(`phase=${diagnostics.phase}`)
  if (diagnostics.timeoutKind) facts.push(`timeout=${diagnostics.timeoutKind}`)
  if (diagnostics.headersReceived !== undefined) facts.push(`headers=${diagnostics.headersReceived}`)
  if (diagnostics.elapsedMs !== undefined) facts.push(`elapsed=${diagnostics.elapsedMs}ms`)
  if (diagnostics.idleMs !== undefined) facts.push(`idle=${diagnostics.idleMs}ms`)
  if (diagnostics.firstDeltaAt !== undefined) facts.push(`firstDelta=${diagnostics.firstDeltaAt}`)
  if (diagnostics.lastDeltaAt !== undefined) facts.push(`lastDelta=${diagnostics.lastDeltaAt}`)
  const prefix = facts.length ? `[${facts.join(';')}] ` : ''
  const message = redactFailureText(prefix + base, secrets, 600)
  const error = new AutoClawError(message, failureCode, JSON.stringify({ diagnostics, ...(cause ? { cause } : {}) }), { cause, diagnostics })
  bases.set(error, base)
  for (const key of ['status', 'providerRetryAfterMs', 'requestId', 'offloadImages']) {
    const field = errorField(original, key) ?? errorField(carried, key) ?? errorField(context, key)
    if (key === 'status' && Number.isInteger(field) && field >= 100 && field <= 599 || key === 'providerRetryAfterMs' && Number.isFinite(field) && field > 0 || key === 'offloadImages' && Number.isSafeInteger(field) && field > 0) {
      error[key] = field
      error.failure[key] = field
    } else if (key === 'requestId' && typeof field === 'string' && field !== '') {
      error.requestId = redactFailureText(field, secrets, 128)
      error.failure.requestId = error.requestId
    }
  }
  const retryable = errorField(original, 'retryable')
  if (typeof retryable === 'boolean') error.retryable = retryable
  const kind = errorField(original, 'kind')
  if (typeof kind === 'string') error.kind = redactFailureText(kind, secrets, 48)
  return error
}
