/**
 * Level-2 acceptance probe: real DSH host service, no network, no credentials.
 *
 * Loads the REAL @deepseek-ai/dsh-llm LlmRuntime from the running installation,
 * applies this plugin against it, and asserts the three registrations are:
 *   - accepted by the live service,
 *   - visible through the public query API with truthful metadata,
 *   - duplicate-detected with the host's own error codes,
 *   - fully released on dispose.
 *
 * The plugin is configured with empty temporary data directories so account
 * discovery finds nothing: the probe never reads the user's AutoClaw login,
 * never opens a socket, and never spends upstream credits.
 *
 * Run: node scripts/probe-host.mjs
 */
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const installDir = process.env.DSH_INSTALL_DIR
const requirePeer = installDir
  ? createRequire(join(installDir, 'package.json'))
  : createRequire(join(root, 'package.json'))
const resolvePeer = specifier => pathToFileURL(requirePeer.resolve(specifier)).href

const { Context } = await import(resolvePeer('@deepseek-ai/cordis'))
const llm = await import(resolvePeer('@deepseek-ai/dsh-llm'))
const plugin = await import(pathToFileURL(join(root, 'index.js')).href)

const checks = []
const check = (name, fn) => {
  try { checks.push({ name, ok: true, detail: fn() }) }
  catch (error) { checks.push({ name, ok: false, detail: error?.message ?? String(error) }) }
}
const checkAsync = async (name, fn) => {
  try { checks.push({ name, ok: true, detail: await fn() }) }
  catch (error) { checks.push({ name, ok: false, detail: error?.message ?? String(error) }) }
}
const assert = (condition, message) => { if (!condition) throw new Error(message) }

// ── Real host: Cordis Context + real LlmRuntime ─────────────────────────────
const ctx = new Context()
const runtime = new llm.LlmRuntime(ctx)
Object.defineProperty(ctx, 'llm', { value: runtime, configurable: true })
ctx.logger = { info() {}, warn() {}, debug() {}, error() {} }

// A bare Cordis Context has no registry plugin, so `ctx.effect` is absent while
// LlmRuntime and this plugin both register through it. Supply the same contract
// the host gives: setup runs immediately; a generator setup's yielded function
// is its disposer, and a returned function is the disposer.
const ownedDisposers = []
ctx.effect = (setup) => {
  const produced = setup()
  if (produced && typeof produced.next === 'function') {
    const step = produced.next()
    const disposer = step.value
    if (typeof disposer === 'function') {
      let spent = false
      const once = () => { if (spent) return undefined; spent = true; return disposer() }
      ownedDisposers.push(once)
      return once
    }
    return () => {}
  }
  if (typeof produced === 'function') { ownedDisposers.push(produced); return produced }
  return () => {}
}

// ── Isolated empty data dirs: discovery finds no account at all ─────────────
const sandbox = mkdtempSync(join(tmpdir(), 'autoclaw-probe-'))

check('apply() registers against the live llm service', () => {
  plugin.apply(ctx, { userDataDir: join(sandbox, 'ud'), tokenCacheDataDir: join(sandbox, 'tc') })
  return `applied (isolated root: ${sandbox})`
})

check('provider route is visible through listProviders()', () => {
  const providers = runtime.listProviders()
  const entry = providers.find(item => item.id === 'autoclaw')
  assert(entry, `autoclaw missing from [${providers.map(p => p.id).join(', ')}]`)
  assert(entry.name === 'AutoClaw', `unexpected display name ${entry.name}`)
  return `${entry.id} / ${entry.name}`
})

check('directory entry is visible through listConfigurableProviders()', () => {
  const entry = runtime.listConfigurableProviders().find(item => item.provider === 'autoclaw')
  assert(entry, 'autoclaw directory entry missing')
  assert(entry.settingsNs === 'connect-autoclaw', `settingsNs=${entry.settingsNs}`)
  assert(entry.displayName === 'AutoClaw', `displayName=${entry.displayName}`)
  assert(Array.isArray(entry.settingsPath), 'settingsPath missing')
  return `provider=${entry.provider} settingsNs=${entry.settingsNs} displayName=${entry.displayName}`
})

check('adapter metadata is truthful through the live service', () => {
  const listed = runtime.listProviders().find(item => item.id === 'autoclaw')
  assert(listed.name === 'AutoClaw', 'providerInfo name not surfaced')
  return JSON.stringify(listed)
})

check('retry policy resolves to zero retries with only transport codes', () => {
  const policy = runtime.providerRetryPolicy('autoclaw')
  assert(policy, 'no policy resolved')
  assert(policy.maxRetries === 0, `maxRetries=${policy.maxRetries}`)
  assert(Array.isArray(policy.retryableCodes), 'retryableCodes not an array')
  assert(policy.retryableCodes.length === 2, `retryableCodes=${policy.retryableCodes.join('+')}`)
  return `maxRetries=${policy.maxRetries} retryable=${policy.retryableCodes.join('+')}`
})

check('a second adapter registration is refused as DUPLICATE_ADAPTER', () => {
  // The host base class yields truthful metadata, so the refusal is the duplicate,
  // not a metadata complaint.
  try {
    runtime.registerAdapter(['autoclaw'], new llm.LlmAdapter())
    throw new Error('duplicate registration was accepted')
  } catch (error) {
    assert(error.code === 'DUPLICATE_ADAPTER', `unexpected code ${error.code}`)
    return error.code
  }
})

check('a second model discovery is refused as DUPLICATE_DISCOVERY', () => {
  try {
    runtime.registerModelDiscovery('connect-autoclaw', async () => [])
    throw new Error('duplicate discovery was accepted')
  } catch (error) {
    assert(error.code === 'DUPLICATE_DISCOVERY', `unexpected code ${error.code}`)
    return error.code
  }
})

await checkAsync('discoverModels() reaches this plugin and rejects a non-AutoClaw endpoint', async () => {
  let failure
  try {
    await runtime.discoverModels('connect-autoclaw', { provider: 'other', apiKey: 'fixture-key' })
  } catch (error) { failure = error }
  assert(failure, 'a foreign provider was accepted by our discovery')
  return `code=${failure.code}`
})

await checkAsync('a call with no local session reaches the host as a structured AUTH failure', async () => {
  // The host delivers a pre-first-byte failure as a terminal `finish` chunk with
  // reason.kind === 'error' rather than throwing. Reaching it proves the plugin's
  // LlmError conversion survives the host's own error path.
  const chunks = []
  for await (const chunk of runtime.stream({ provider: 'autoclaw', model: 'zai_auto', messages: [] })) chunks.push(chunk)
  assert(chunks.length > 0, 'no chunks at all')
  const terminal = chunks.at(-1)
  assert(terminal.type === 'finish', `last chunk was ${terminal.type}`)
  assert(terminal.reason?.kind === 'error', `finish kind was ${terminal.reason?.kind}`)
  const failure = terminal.reason.failure
  assert(failure, 'no structured failure on the terminal chunk')
  assert(failure.code === 'AUTH', `failure code was ${failure.code}`)
  assert(!/secret|fixture-key|Bearer|token=/i.test(failure.message), 'credential material leaked into the failure message')
  return `chunks=${chunks.length} kind=${terminal.reason.kind} code=${failure.code}`
})

// ── Dispose and prove every route came back out ─────────────────────────────
check('disposing the plugin releases every registration', () => {
  for (const dispose of ownedDisposers.reverse()) dispose()
  const remaining = runtime.listProviders().filter(item => item.id === 'autoclaw')
  const directory = runtime.listConfigurableProviders().filter(item => item.provider === 'autoclaw')
  assert(remaining.length === 0, `provider route survived disposal (${remaining.length})`)
  assert(directory.length === 0, `directory entry survived disposal (${directory.length})`)
  return `providers=${remaining.length} directory=${directory.length}`
})

rmSync(sandbox, { recursive: true, force: true })

// ── Report ─────────────────────────────────────────────────────────────────
const failed = checks.filter(item => !item.ok)
for (const item of checks) console.log(`${item.ok ? 'PASS' : 'FAIL'}  ${item.name}\n      ${item.detail}`)
console.log(`\n${checks.length - failed.length} passed / ${failed.length} failed`)
process.exit(failed.length === 0 ? 0 : 1)