/**
 * A local fake AutoClaw upstream.
 *
 * Speaks just enough of the real wire protocol to exercise the plugin end to end:
 * the model-config endpoint, the wallet endpoint, and a streaming chat completion
 * whose tool call is split across SSE frames on purpose.
 *
 * It deliberately keeps the upstream's awkward parts so the plugin is tested
 * against reality rather than a convenient shape:
 *   - the request body must NOT contain `max_tokens` (upstream answers 406);
 *   - `messages[0]` must be the AutoClaw system persona;
 *   - the business surface authenticates with `Authorization`, the inference
 *     surface with `X-Authorization` — sending the wrong one is a 401;
 *   - `arguments` for a tool call arrive as several partial frames.
 *
 * Run standalone with `node scripts/fake-upstream.mjs [port]` for manual probing;
 * tests import `startFakeUpstream()` instead.
 */
import { createServer } from 'node:http'

export const FIXTURE_MODELS = [
  { id: 'fixture-auto', name: 'Fixture Auto', contextWindow: 131072, maxTokens: 65536, creditCostFactor: 0.4, input: ['text', 'image'] },
  { id: 'fixture-flash', name: 'Fixture Flash', contextWindow: 65536, maxTokens: 8192, creditCostFactor: 1, input: ['text'] }
]

const sse = (value) => `data: ${JSON.stringify(value)}\n\n`
const chunk = (delta, finish = null) => ({ choices: [{ delta, finish_reason: finish }] })

/** Bodies the fake upstream rejected, for negative assertions in tests. */
export function createFakeUpstream({ token = 'fixture-upstream-token', personaPrefix = 'You are AutoClaw', acceptAnyToken = false, toolOnce = true } = {}) {
  const seen = { inference: 0, catalog: 0, wallet: 0, rejected: [] }
  const accepts = (value) => acceptAnyToken
    ? typeof value === 'string' && value.startsWith('Bearer ') && value.length > 8
    : value === `Bearer ${token}`

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const chunks = []
    for await (const part of req) chunks.push(part)
    const raw = Buffer.concat(chunks).toString('utf8')

    // ── model catalog (business auth) ──────────────────────────────────────
    if (url.pathname.endsWith('/autoclaw-model-config')) {
      seen.catalog++
      if (!accepts(req.headers.authorization)) {
        seen.rejected.push('catalog:authorization')
        res.writeHead(401, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({ code: 401001, message: 'Invalid token' }))
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ code: 0, data: { models: FIXTURE_MODELS } }))
    }

    // ── wallet (business auth) ─────────────────────────────────────────────
    if (url.pathname.endsWith('/wallets')) {
      seen.wallet++
      if (!accepts(req.headers.authorization)) {
        seen.rejected.push('wallet:authorization')
        res.writeHead(401, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({ code: 401001, message: 'Invalid token' }))
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({
        code: 0,
        data: {
          schema_version: 'wallets.v2',
          total_balance: 1234,
          wallets: [{ public_wallet_type: 'reward', display_name: '奖励积分', balance: 1234, balance_view: '1,234', display: true, priority: 10 }]
        }
      }))
    }

    // ── streaming chat completion (inference auth) ─────────────────────────
    if (url.pathname.endsWith('/chat/completions')) {
      seen.inference++
      if (!accepts(req.headers['x-authorization'])) {
        seen.rejected.push('inference:x-authorization')
        res.writeHead(401, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({ code: 401001, message: 'Invalid token' }))
      }

      let body
      try { body = JSON.parse(raw) } catch {
        seen.rejected.push('inference:not-json')
        res.writeHead(400, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({ code: 400, message: 'bad body' }))
      }

      // The two upstream rules that produce a 406 in production.
      if (Object.hasOwn(body, 'max_tokens')) {
        seen.rejected.push('inference:max_tokens')
        res.writeHead(406, { 'content-type': 'text/html' })
        return res.end('<html>blocked</html>')
      }
      const first = Array.isArray(body.messages) ? body.messages[0] : undefined
      if (!first || first.role !== 'system' || !String(first.content ?? '').startsWith(personaPrefix)) {
        seen.rejected.push('inference:persona')
        res.writeHead(406, { 'content-type': 'text/html' })
        return res.end('<html>blocked</html>')
      }

      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
        'set-cookie': 'acw_tc=fixture-waf-cookie; Path=/'
      })

      // A tool-call turn is answered with a tool call; every later turn (which
      // necessarily carries a tool result) is answered with plain text so the
      // agent loop terminates. Repeating the tool call forever would make the
      // host keep requesting another round.
      const carriesToolResult = (body.messages ?? []).some(message => message.role === 'tool')
      if (carriesToolResult || toolOnce === false) {
        res.write(sse(chunk({ content: 'ok' })))
        res.write(sse(chunk({}, 'stop')))
        res.write(sse({ usage: { prompt_tokens: 60, completion_tokens: 2, total_tokens: 62 } }))
        res.write('data: [DONE]\n\n')
        return res.end()
      }

      // Tool call arguments split across frames — the real upstream does this.
      res.write(sse(chunk({ reasoning_content: 'thinking about it' })))
      res.write(sse(chunk({ content: 'Reading the file' })))
      res.write(sse(chunk({ tool_calls: [{ index: 0, id: 'call_fixture', function: { name: 'read', arguments: '{"pa' } }] })))
      res.write(sse(chunk({ tool_calls: [{ index: 0, function: { arguments: 'th":"token.txt"}' } }] })))
      res.write(sse(chunk({}, 'tool_calls')))
      res.write(sse({ usage: { prompt_tokens: 120, completion_tokens: 24, total_tokens: 144, prompt_tokens_details: { cached_tokens: 100 }, completion_tokens_details: { reasoning_tokens: 6 } } }))
      res.write('data: [DONE]\n\n')
      return res.end()
    }

    res.writeHead(404, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ code: 404, message: 'not found' }))
  })

  return {
    server,
    seen,
    listen() {
      return new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`))
      })
    },
    close() {
      return new Promise(resolve => server.close(resolve))
    }
  }
}

// Standalone mode for manual probing and for the isolated-profile run.
// Windows path comparison is unreliable here (drive letters, separators), so the
// entry point is selected by an explicit flag instead of comparing import.meta.url.
if (process.argv.includes('--serve')) {
  const portArg = process.argv.find(value => /^\d+$/.test(value))
  const port = portArg === undefined ? 0 : Number(portArg)
  const fake = createFakeUpstream({ acceptAnyToken: process.argv.includes('--any-token') })
  await new Promise((resolve, reject) => {
    fake.server.once('error', reject)
    fake.server.listen(port, '127.0.0.1', resolve)
  })
  const base = `http://127.0.0.1:${fake.server.address().port}`
  console.log(`fake AutoClaw upstream listening on ${base}`)
  console.log(`AUTOCLAW_API_BASE=${base}`)
  process.on('SIGINT', () => { fake.server.close(() => process.exit(0)) })
}
