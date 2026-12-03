import test from 'node:test'
import assert from 'node:assert/strict'
import { AutoClawRuntime } from '../src/runtime.js'

// All dependencies are synthetic. No local account discovery, credentials or network.
const account = (key = 'a', extra = {}) => ({ accountKey: key, token: `fixture-token-${key}`, hasCredential: true, active: key === 'a', ...extra })
const models = id => [{ id, name: id, supportsImage: false }]
const gate = () => Promise.withResolvers()
const flush = async () => { for (let index = 0; index < 16; index++) await Promise.resolve() }
function fixture(options = {}) {
  return new AutoClawRuntime({
    now: () => 100000,
    scanner: async () => [account()],
    localCatalog: () => models('fixture-local'),
    fetchCatalog: async () => models('fixture-remote'),
    fetchWallet: async token => ({ total: token.endsWith('b') ? 2 : 1, visible: [], wallets: [] }),
    persist: async () => {}, ...options,
  })
}

for (const outcome of ['success', 'failure']) {
  test(`latest wins: manual refresh survives older background ${outcome}`, async t => {
    const started = gate()
    const older = gate()
    let calls = 0
    let notices = 0
    const runtime = fixture({
      onModelsChanged: () => notices++,
      fetchCatalog: async () => {
        if (++calls === 1) { started.resolve(); return older.promise }
        return models('newer-manual')
      },
    })
    t.after(() => { older.resolve(models('cleanup')); runtime.dispose() })
    const background = runtime.modelEntries()
    await started.promise
    const manual = await runtime.refresh()
    assert.equal(manual.models[0].id, 'newer-manual')
    const settledNotices = notices
    if (outcome === 'success') older.resolve(models('older-background'))
    else older.reject(new Error('fixture obsolete background failure'))
    const entries = await background
    assert.equal(runtime.catalogFor().models[0].id, 'newer-manual')
    assert.equal(runtime.catalogFor().error, undefined)
    assert.equal(entries[0].id, 'newer-manual')
    assert.equal(notices, settledNotices)
    assert.equal(calls, 2)
  })
}

test('manual priority: modelEntries joins an active refresh instead of starting a newer background fetch', async t => {
  const started = gate()
  const manualGate = gate()
  let calls = 0
  const runtime = fixture({ fetchCatalog: async () => { calls++; started.resolve(); return manualGate.promise } })
  t.after(() => { manualGate.resolve(models('cleanup')); runtime.dispose() })
  const manual = runtime.refresh()
  await started.promise
  const background = runtime.modelEntries()
  await flush()
  assert.equal(calls, 1)
  manualGate.resolve(models('manual-only'))
  await manual
  assert.equal((await background)[0].id, 'manual-only')
})

for (const mode of ['background', 'manual']) {
  for (const outcome of ['success', 'failure']) {
    test(`lifecycle: pending ${mode} ${outcome} never recreates catalog after dispose`, async () => {
      const started = gate()
      const pending = gate()
      let notices = 0
      const runtime = fixture({ fetchCatalog: async () => { started.resolve(); return pending.promise }, onModelsChanged: () => notices++ })
      const run = (mode === 'background' ? runtime.modelEntries() : runtime.refresh()).then(value => ({ value }), error => ({ error }))
      await started.promise
      runtime.dispose()
      const disposedNotices = notices
      if (outcome === 'success') pending.resolve(models('late-after-dispose'))
      else pending.reject(new Error('fixture late disposed failure'))
      await run
      assert.equal(runtime.catalogs.size, 0)
      assert.equal(runtime.catalogTasks.size, 0)
      assert.equal(runtime.refreshTasks.size, 0)
      assert.equal(runtime.refreshedAt.size, 0)
      assert.equal(notices, disposedNotices)
    })
  }
}

for (const mode of ['background', 'manual']) {
  for (const outcome of ['success', 'failure']) {
    test(`lifecycle: removed account ignores pending ${mode} ${outcome}`, async () => {
      let rows = [account()]
      const started = gate()
      const pending = gate()
      const runtime = fixture({ scanner: async () => rows, fetchCatalog: async () => { started.resolve(); return pending.promise } })
      try {
        const run = mode === 'background' ? runtime.modelEntries() : runtime.refresh()
        await started.promise
        rows = []
        await runtime.scan(true)
        if (outcome === 'success') pending.resolve(models('late-after-remove'))
        else pending.reject(new Error('fixture late removed failure'))
        const result = await run
        assert.equal(runtime.catalogs.has('a'), false)
        assert.equal(runtime.refreshedAt.has('a'), false)
        if (mode === 'background') assert.deepEqual(result, [])
        else assert.equal(result.account, undefined)
      } finally { pending.resolve(models('cleanup')); runtime.dispose() }
    })
  }
}

test('generation survives remove/re-add of the same key; old finally preserves the new task', async t => {
  let rows = [account()]
  let calls = 0
  const first = gate()
  const second = gate()
  const started = gate()
  const runtime = fixture({ scanner: async () => rows, fetchCatalog: async () => {
    calls++
    if (calls === 1) { started.resolve(); return first.promise }
    return second.promise
  } })
  t.after(() => { first.resolve(models('cleanup')); second.resolve(models('cleanup')); runtime.dispose() })
  const obsolete = runtime.modelEntries()
  await started.promise
  rows = []; await runtime.scan(true)
  rows = [account()]; await runtime.scan(true)
  const current = runtime.modelEntries()
  await flush()
  assert.equal(calls, 2)
  const currentTask = runtime.catalogTasks.get('a')
  first.resolve(models('removed-generation'))
  await obsolete
  assert.equal(runtime.catalogs.has('a'), false)
  assert.equal(runtime.catalogTasks.get('a'), currentTask)
  second.resolve(models('current-generation'))
  assert.equal((await current)[0].id, 'current-generation')
  assert.equal(runtime.catalogFor().models[0].id, 'current-generation')
})

test('scan notifications: initial usable account appears once, identical or label-only scans stay quiet', async t => {
  let rows = [account()]
  let notices = 0
  const runtime = fixture({ scanner: async () => rows, onModelsChanged: () => notices++ })
  t.after(() => runtime.dispose())
  await runtime.scan()
  assert.equal(notices, 1)
  await runtime.scan(true)
  rows = [account('a', { label: 'fixture renamed' })]
  await runtime.scan(true)
  assert.equal(notices, 1)
})

test('scan notifications: account removal, addition, and active-account changes each invalidate selectors', async t => {
  let rows = [account('a'), account('b')]
  let notices = 0
  const runtime = fixture({ scanner: async () => rows, onModelsChanged: () => notices++ })
  t.after(() => runtime.dispose())
  await runtime.scan()
  let before = notices
  rows = [account('b')]; await runtime.scan(true)
  assert.equal(notices, ++before)
  rows = [account('a'), account('b')]; await runtime.scan(true)
  assert.equal(notices, ++before)
  rows = [account('a', { active: false }), account('b', { active: true })]; await runtime.scan(true)
  assert.equal(notices, ++before)
})

for (const [label, unavailable] of [
  ['credential absent', account('a', { hasCredential: false })],
  ['token absent', account('a', { token: '' })],
  ['expired', account('a', { expiresAt: 1 })],
]) {
  test(`scan notifications: ${label} then recovery updates serviceability and selector output`, async t => {
    let rows = [account()]
    let notices = 0
    let fetches = 0
    const runtime = fixture({ scanner: async () => rows, onModelsChanged: () => notices++, fetchCatalog: async () => { fetches++; return models('current') } })
    t.after(() => runtime.dispose())
    await runtime.scan()
    const before = notices
    rows = [unavailable]; await runtime.scan(true)
    assert.equal(notices, before + 1)
    assert.deepEqual(await runtime.modelEntries(), [])
    assert.equal(fetches, 0)
    rows = [account()]; await runtime.scan(true)
    assert.equal(notices, before + 2)
  })
}

test('scan notifications: expiry crossing between scans is compared to previously published state', async t => {
  let now = 100000
  let notices = 0
  const runtime = fixture({ now: () => now, scanner: async () => [account('a', { expiresAt: 160001 })], onModelsChanged: () => notices++ })
  t.after(() => runtime.dispose())
  await runtime.scan()
  const before = notices
  now += 2
  await runtime.scan(true)
  assert.equal(notices, before + 1)
  assert.deepEqual(await runtime.modelEntries(), [])
})

test('scan failure removes served accounts, notifies once and clears obsolete metadata', async t => {
  let fail = false
  let notices = 0
  const runtime = fixture({ scanner: async () => { if (fail) throw new Error('fixture scan failed'); return [account()] }, onModelsChanged: () => notices++ })
  t.after(() => runtime.dispose())
  await runtime.refresh()
  const before = notices
  fail = true
  await runtime.scan(true)
  assert.equal(notices, before + 1)
  assert.equal(runtime.catalogs.size, 0)
  assert.equal(runtime.refreshedAt.size, 0)
  assert.deepEqual(await runtime.modelEntries(), [])
  await runtime.scan(true)
  assert.equal(notices, before + 1)
})

test('empty scans do not emit unnecessary model notifications', async t => {
  let notices = 0
  const runtime = fixture({ scanner: async () => [], onModelsChanged: () => notices++ })
  t.after(() => runtime.dispose())
  await runtime.scan(); await runtime.scan(true)
  assert.equal(notices, 0)
})

test('selectAccount: ConfigEditor disposal returns refreshing state without the previous account wallet', async () => {
  const runtime = fixture({ scanner: async () => [account('a'), account('b')] })
  await runtime.refresh()
  assert.equal(runtime.snapshot().wallet.total, 1)
  runtime.persist = async () => runtime.dispose()
  const selected = await runtime.selectAccount('b')
  assert.equal(selected.refreshing, true)
  assert.equal(selected.settings.selectedAccountKey, 'b')
  assert.equal(selected.account.accountKey, 'b')
  assert.deepEqual(selected.accounts.filter(row => row.selected).map(row => row.accountKey), ['b'])
  assert.equal(selected.wallet, undefined)
  assert.equal(selected.walletUpdatedAt, undefined)
  assert.equal(selected.updatedAt, undefined)
  assert.deepEqual(selected.models, [])
  assert.equal(selected.catalog.updatedAt, undefined)
})
