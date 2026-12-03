/**
 * Upstream endpoint resolution.
 *
 * AutoClaw's production host is a fixed, signed endpoint — the app identity
 * headers only authenticate against it, so the address is not a user-facing
 * setting. Verification still needs to point the plugin at a local fake upstream
 * (level-2 acceptance), so a single opt-in environment variable is honoured:
 *
 *   AUTOCLAW_API_BASE=http://127.0.0.1:<port>
 *
 * The override is restricted to loopback on purpose. Without that restriction the
 * variable would become a way to send a real account token to an arbitrary
 * server, which is a credential-exfiltration footgun rather than a test hook.
 */

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', '[::1]', 'localhost'])

/** Parse and validate an override; returns undefined when unset or not loopback. */
export function resolveBaseOverride(raw = process.env.AUTOCLAW_API_BASE) {
  if (typeof raw !== 'string' || raw.trim() === '') return undefined
  let url
  try { url = new URL(raw.trim()) } catch { return undefined }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  if (!LOOPBACK_HOSTS.has(url.hostname)) return undefined
  if (url.username !== '' || url.password !== '') return undefined
  return url.origin + url.pathname.replace(/\/+$/, '')
}

/** The base every outbound AutoClaw request uses. */
export function apiBase(productionBase) {
  return resolveBaseOverride() ?? productionBase
}
