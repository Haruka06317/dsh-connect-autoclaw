import { createHash } from 'node:crypto'
export const credentialKey = token => createHash('sha256').update(String(token)).digest('hex')

/** Per-identity TTL, error backoff and generation-safe single flight. No raw token retained as a key. */
export function createKeyedCache(fetcher, {ttlMs = 60000, errorTtlMs = 15000, now = Date.now} = {}) {
  const entries = new Map()
  const entryFor = token => {
    const key = credentialKey(token)
    if (!entries.has(key)) {
      if (entries.size >= 100) entries.delete(entries.keys().next().value)
      entries.set(key, {at: 0, failedAt: 0, generation: 0})
    }
    return entries.get(key)
  }
  return {
    async get(token, options = {}) {
      const entry = entryFor(token)
      options.signal?.throwIfAborted()
      if (entry.error && now() - entry.failedAt < errorTtlMs && !options.force) throw entry.error
      if (entry.value !== undefined && now() - entry.at < ttlMs && !options.force) return entry.value
      if (entry.inflight) return entry.inflight
      const generation = entry.generation
      const pending = Promise.resolve().then(() => fetcher(token, options)).then(value => {
        if (generation === entry.generation) { entry.value = value; entry.at = now(); entry.error = undefined }
        return value
      }, error => {
        if (generation === entry.generation) {entry.error = error; entry.failedAt = now()}
        throw error
      }).finally(() => {if (entry.inflight === pending) entry.inflight = undefined})
      entry.inflight = pending
      return pending
    },
    invalidate(token) {
      const targets = token === undefined ? entries.values() : [entryFor(token)]
      for (const entry of targets) {entry.at = -Infinity; entry.failedAt = 0; entry.error = undefined; entry.generation++; entry.inflight = undefined}
    },
    peek(token) {return token === undefined ? undefined : entryFor(token).value},
    metadata(token) {const e = entryFor(token); return {updatedAt: e.at || undefined, stale: Boolean(e.error) || now() - e.at >= ttlMs}},
    clear() {entries.clear()}
  }
}
