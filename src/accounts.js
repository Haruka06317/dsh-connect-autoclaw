import { createHash } from 'node:crypto'
import { listLocalAccounts, readTokenCache, decodeJwtExpMs } from './credential.js'

function jwtIdentity(token) {
  try {
    const raw = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'))
    const values = [raw.sub, raw.uid, raw.userId, raw.user_id, raw.accountId].filter(x => typeof x === 'string' || typeof x === 'number').map(String)
    return new Set(values)
  } catch { return new Set() }
}

/** A global inference cache belongs only to a proven matching identity, never to every local account. */
export function mergeLocalAccounts(accounts, cache) {
  const result = accounts.map(account => ({...account, businessToken: account.token, inferenceToken: account.token}))
  if (!cache?.token) return result
  const cacheIds = jwtIdentity(cache.token)
  const matches = result.filter(account => {
    if (account.token === cache.token) return true
    const ids = jwtIdentity(account.token)
    if (account.accountId !== undefined) ids.add(String(account.accountId))
    return [...cacheIds].some(id => ids.has(id))
  })
  if (matches.length === 1) {
    const account = matches[0]
    account.inferenceToken = cache.token
    account.expiresAt = cache.expiresAt ?? decodeJwtExpMs(cache.token)
    account.hasCredential = true
  } else if (matches.length === 0) {
    const seed = [...cacheIds].sort().join('|') || 'autoclaw-token-cache'
    result.push({
      accountKey: `cache-${createHash('sha256').update(seed).digest('hex').slice(0, 24)}`,
      token: cache.token, businessToken: cache.token, inferenceToken: cache.token,
      hasCredential: true, active: true, source: 'token-cache',
      label: 'AutoClaw token cache', expiresAt: cache.expiresAt ?? decodeJwtExpMs(cache.token)
    })
  }
  return result
}

export async function discoverAccounts(options = {}) {
  const [local, cache] = await Promise.all([listLocalAccounts(options), readTokenCache(options)])
  return mergeLocalAccounts(local, cache)
}

export function usableAccount(account, now = Date.now()) {
  return Boolean(account?.hasCredential && (account.inferenceToken || account.token) && (!account.expiresAt || account.expiresAt > now + 60000))
}
