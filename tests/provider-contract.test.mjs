/**
 * Provider contract regression tests.
 *
 * Covers spec-driven behaviors that the per-module unit tests do not reach:
 *   - discoverDraftModels: credential guard, provider/baseURL guard, model mapping, maxTokens cap
 *   - apply: three-registration rollback on failure
 *   - resolvedModelInfo: defaultMaxTokens capped at 32768 and (contextWindow – 65536)
 *   - captureCall snapshot: settings frozen between prepareCall and dispatch
 *   - updateConfig: volatile settings change triggers models-updated; path change resets catalog
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, discoverDraftModels } from '../index.js'
import { AutoClawRuntime } from '../src/runtime.js'
import { resolvedModelInfo } from '../src/provider.js'
import { normalizeSettings } from '../src/settings.js'

// ──────────────────────────── discoverDraftModels ────────────────────────────

test('discovery: missing apiKey throws MISSING_CREDENTIAL', async () => {
  await assert.rejects(
    () => discoverDraftModels({ apiKey: '' }, undefined),
    error => error.code === 'MISSING_CREDENTIAL'
  )
  await assert.rejects(
    () => discoverDraftModels({}, undefined),
    error => error.code === 'MISSING_CREDENTIAL'
  )
})

test('discovery: wrong provider throws DISCOVERY_UNSUPPORTED', async () => {
  await assert.rejects(
    () => discoverDraftModels({ provider: 'pi-ai', apiKey: 'fixture-key' }, undefined),
    error => error.code === 'DISCOVERY_UNSUPPORTED'
  )
})

test('discovery: wrong baseURL origin throws DISCOVERY_UNSUPPORTED', async () => {
  await assert.rejects(
    () => discoverDraftModels({ baseURL: 'https://api.openai.com', apiKey: 'fixture-key' }, undefined),
    error => error.code === 'DISCOVERY_UNSUPPORTED'
  )
})

test('discovery: maps models and caps maxTokens at 32768', async () => {
  const models = [
    { id: 'zai_auto', name: 'Auto', contextWindow: 1048576, maxTokens: 393216, creditCostFactor: 0.4, input: ['text'] },
    { id: 'zai_glm-5.3-flash', name: 'Flash', contextWindow: 204800, maxTokens: 131072, supportsImage: true, input: ['text'] }
  ]
  const fetcher = async () => ({
    ok: true,
    json: async () => ({ models })
  })
  const result = await discoverDraftModels({ apiKey: 'fixture-key' }, undefined, { fetcher })
  assert.equal(result.length, 2)
  assert.equal(result[0].id, 'zai_auto')
  assert.ok(result[0].maxTokens === undefined || result[0].maxTokens <= 32768)
  assert.ok(result[1].maxTokens === undefined || result[1].maxTokens <= 32768)
})

test('discovery: upstream error produces DISCOVERY_FAILED', async () => {
  const fetcher = async () => ({ ok: false, status: 503 })
  await assert.rejects(
    () => discoverDraftModels({ apiKey: 'fixture-key' }, undefined, { fetcher }),
    error => error.code === 'DISCOVERY_FAILED'
  )
})

// ──────────────────────────── apply rollback ─────────────────────────────────

test('apply: rolls back all registrations when third registration throws', () => {
  let registered = 0
  let released = 0
  const ctx = {
    llm: {
      registerAdapter: () => { registered++; return () => { released++ } },
      registerConfigurableProviders: () => { registered++; return () => { released++ } },
      registerModelDiscovery: () => { throw new Error('simulated registerModelDiscovery failure') }
    },
    effect: () => {},
    inject: () => {},
    logger: { info: () => {}, warn: () => {} }
  }
  assert.throws(() => apply(ctx, {}), /simulated registerModelDiscovery failure/)
  assert.equal(registered, 2, 'adapter and directory were registered')
  assert.equal(released, 2, 'both handles released in rollback')
})

// ────────────────────────── resolvedModelInfo capping ────────────────────────

test('resolvedModelInfo: defaultMaxTokens capped at 32768 regardless of advertised maxTokens', () => {
  const entry = { id: 'x', name: 'X', maxTokens: 393216, contextWindow: 1048576 }
  const info = resolvedModelInfo(entry, 'autoclaw')
  assert.ok(info.defaultMaxTokens !== undefined, 'defaultMaxTokens present')
  assert.ok(info.defaultMaxTokens <= 32768, `expected ≤32768, got ${info.defaultMaxTokens}`)
  assert.equal(info.context.contextWindow, 1048576)
})

test('resolvedModelInfo: defaultMaxTokens capped at (contextWindow - 65536) when that is lower', () => {
  // contextWindow 100000 → headroom cap = 100000 - 65536 = 34464; still below 32768 wins
  // Let's pick contextWindow = 32000 → headroom cap = 32000 - 65536 = -33536 → capped to 0, no defaultMaxTokens
  const entry = { id: 'y', name: 'Y', maxTokens: 32000, contextWindow: 32000 }
  const info = resolvedModelInfo(entry, 'autoclaw')
  assert.equal(info.defaultMaxTokens, undefined, 'headroomCap ≤ 0 means no defaultMaxTokens')
})

test('resolvedModelInfo: contextOverride shrinks advertised contextWindow', () => {
  const entry = { id: 'z', name: 'Z', maxTokens: 1024, contextWindow: 131072, contextOverride: 65536 }
  const info = resolvedModelInfo(entry, 'autoclaw')
  assert.equal(info.context.contextWindow, 65536, 'contextOverride wins')
})

// ─────────────────────── captureCall snapshot isolation ──────────────────────

test('captureCall: settings frozen at capture time; later change does not affect returned pool', async () => {
  const MODEL = { id: 'fixture-model', name: 'F', enabled: true, imageEnabled: false, supportsImage: false }
  const runtime = new AutoClawRuntime({
    scanner: async () => [{ accountKey: 'a', token: 'token-a', hasCredential: true, active: true }],
    localCatalog: () => [MODEL], fetchCatalog: async () => [MODEL], fetchWallet: async () => ({})
  })
  await runtime.scan()
  const snap = await runtime.captureCall('fixture-model', undefined)
  // Mutate settings after capture
  runtime.settings = normalizeSettings({ ...runtime.settings, selectedAccountKey: 'different' })
  // Snapshot should still reference original account pool
  assert.equal(snap.accounts.length, 1)
  assert.equal(snap.accounts[0].accountKey, 'a')
  assert.equal(snap.settings.selectedAccountKey, '')
  runtime.dispose()
})

// ─────────────────────── updateConfig volatile behavior ──────────────────────

test('updateConfig: settings-only change fires onModelsChanged once', () => {
  let notifications = 0
  const runtime = new AutoClawRuntime({ onModelsChanged: () => { notifications++ } })
  runtime.updateConfig({ autoFailover: false })
  assert.equal(notifications, 1)
  // Calling again with same value should not fire (no change)
  runtime.updateConfig({ autoFailover: false })
  assert.equal(notifications, 1)
  runtime.dispose()
})

test('updateConfig: path change resets scannedAt and accounts', () => {
  const runtime = new AutoClawRuntime({})
  runtime.scannedAt = Date.now()
  runtime.accounts = [{ accountKey: 'stale', token: 't', hasCredential: true, active: true }]
  runtime.updateConfig({ tokenCacheDataDir: '/tmp/test-override' })
  assert.equal(runtime.scannedAt, undefined)
  assert.equal(runtime.accounts.length, 0)
  runtime.dispose()
})
