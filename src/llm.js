/**
 * DSH request attribution.
 *
 * The provider contract requires every outbound request to carry
 * `attributionHeaders()`, which today is a single `user-agent` field:
 * `deepseek-harness/<version> (+repo) [DSH_USER_AGENT_SUFFIX]`.
 *
 * AutoClaw is not an OpenAI-dialect endpoint, and its WAF rejects requests whose
 * User-Agent is not the desktop client's, so the harness identity cannot simply
 * replace that header. RFC 9110 §10.1.5 defines a User-Agent as a list of
 * product tokens, so the honest composition is: keep the client UA first (what
 * upstream fingerprints) and append the harness token (what attribution wants).
 * Nothing is suppressed; both identities are on the wire.
 *
 * The peer is resolved through the running installation rather than assumed to
 * sit beside this package: `@deepseek-ai/dsh-llm` is an optional peer, and a
 * profile install keeps it in the DSH installation's node_modules.
 */
import { dshLlm } from './dsh-peer.js'

/** The harness product token, e.g. `deepseek-harness/0.2.2-rc.5 (+repo)`. */
export function dshUserAgentToken() {
  return dshLlm().userAgent()
}

/** Merge the harness token into a client User-Agent without dropping either. */
export function withAttribution(clientUserAgent) {
  const base = typeof clientUserAgent === 'string' ? clientUserAgent.trim() : ''
  let token
  try { token = dshUserAgentToken() } catch { return base }
  if (typeof token !== 'string' || token === '') return base
  // A leading space would make the whole value an invalid header field.
  return base === '' ? token : `${base} ${token}`
}
