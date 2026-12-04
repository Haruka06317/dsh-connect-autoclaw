import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import vm from 'node:vm'
import { createApiHandler } from '../index.js'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
const en = JSON.parse(await readFile(new URL('../locale/en.json', import.meta.url), 'utf8'))
const zh = JSON.parse(await readFile(new URL('../locale/zh.json', import.meta.url), 'utf8'))
const icon = await readFile(new URL('../icon.svg', import.meta.url), 'utf8')

// Evaluate the real lazy factory. React is an import sentinel: no component is
// rendered, and no DOM or screenshot is simulated by this contract test.
function loadClient(overrides = {}) {
  let registration
  const imports = []
  const context = vm.createContext({
    window: { __ModuleLoader__: { load(value) { registration = value } } },
    AbortController, setTimeout, clearTimeout, console,
    fetch: () => { throw new Error('Unexpected fetch before a view subscribes') },
    ...overrides,
  })
  vm.runInContext(source, context, { filename: 'client.js' })
  assert.equal(registration.id, 'dsh-connect-autoclaw')
  assert.equal(typeof registration.factory, 'function')
  const client = registration.factory(name => {
    imports.push(name)
    assert.equal(name, 'react')
    return Object.freeze({ createElement: () => { throw new Error('A contract test must not render React') } })
  })
  return { client, imports }
}
const { client } = loadClient()
const plain = value => JSON.parse(JSON.stringify(value))

function clock() {
  let next = 0
  const timers = new Map()
  return {
    timers,
    setTimeout(callback, delay) { const id = ++next; timers.set(id, { callback, delay }); return id },
    clearTimeout(id) { timers.delete(id) },
    delays() { return [...timers.values()].map(timer => timer.delay) },
    fire(delay) {
      const entry = [...timers].find(([, timer]) => timer.delay === delay)
      assert.ok(entry, 'Missing scheduled delay ' + delay)
      timers.delete(entry[0])
      entry[1].callback()
    },
  }
}
const TIME = 1800000000000
function snapshot(overrides = {}) {
  return {
    signedIn: true, refreshing: false, scannedAt: TIME, updatedAt: TIME,
    accounts: [{ accountKey: 'fixture-account-a', label: 'Account A', active: true, selected: true, hasCredential: true, expired: false, available: true, expiresAt: TIME + 3600000 }],
    account: { accountKey: 'fixture-account-a', label: 'Account A', expiresAt: TIME + 3600000 },
    wallet: { total: 1234, visible: [{ type: 'fixture', name: 'Fixture credits', balance: 1234, display: '1,234' }], wallets: [], hasSubscription: false },
    walletStale: false,
    catalog: { source: 'remote', updatedAt: TIME },
    models: [
      { id: 'fixture-model-a', name: 'Fixture A', enabled: true, imageEnabled: true, supportsImage: true, contextWindow: 131072, creditCostFactor: 1 },
      { id: 'fixture-model-b', name: 'Fixture B', enabled: false, imageEnabled: false, supportsImage: false, creditCostFactor: 2 },
    ],
    settings: { selectedAccountKey: 'fixture-account-a', autoFailover: true, showComposerCredits: true, creditsPosition: 'input', refreshIntervalSeconds: 60, disabledModels: ['fixture-model-b'], imageDisabledModels: [], contextOverrides: {} },
    canSave: true,
    ...overrides,
  }
}
function json(value, ok = true, status = ok ? 200 : 500) {
  return { ok, status, json: async () => value }
}
function deferFetch(ignoreAbort = false) {
  const requests = []
  return {
    requests,
    fetch(url, options) {
      return new Promise((resolve, reject) => {
        const record = { url, options, resolve: value => resolve(json(value)), reject }
        requests.push(record)
        if (!ignoreAbort) options.signal.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })), { once: true })
      })
    },
  }
}
function storeFixture(fetcher, extra = {}) {
  const scheduler = clock()
  const store = client.createStatusStore({ fetch: fetcher, now: () => TIME, setTimeout: scheduler.setTimeout, clearTimeout: scheduler.clearTimeout, ...extra })
  return { store, scheduler }
}

async function hostFixture(t, options = {}) {
  const calls = []
  let value = snapshot()
  const runtime = {
    safe(error) { return error.message },
    async action(action, body, signal) {
      signal.throwIfAborted()
      calls.push({ action, body })
      if (options.fail === action) throw Object.assign(new Error('Fixture ' + action + ' failure'), { code: 'FIXTURE_FAILURE' })
      if (action === 'select') value = { ...value, settings: { ...value.settings, selectedAccountKey: body.accountKey } }
      if (action === 'settings') value = { ...value, settings: { ...value.settings, ...body.settings } }
      if (action === 'test') return { ok: true, model: body.model, reply: 'Fixture response', testedAt: TIME, latencyMs: 3 }
      return value
    },
  }
  const server = createServer(createApiHandler(runtime, { requestRejection() { return undefined } }))
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const base = 'http://127.0.0.1:' + server.address().port
  const result = storeFixture((url, init) => fetch(base + url, init))
  t.after(async () => {
    result.store.dispose()
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  })
  return { ...result, calls }
}

test('factory is lazy, imports only React and registers native version-correct surfaces', () => {
  let reads = 0
  const loaded = loadClient({ fetch() { reads++; throw new Error('No startup requests') } })
  assert.deepEqual(loaded.imports, ['react'])
  const registrations = []
  const effects = []
  const dictionaries = []
  const t = key => key
  loaded.client.apply({
    effect(effect) { const dispose = effect(); if (typeof dispose === 'function') effects.push(dispose) },
    locale: { register(ns, copy) { dictionaries.push({ ns, copy }); return () => {} }, bind() { return t } },
    slots: {
      inject(name, callback) { const dispose = callback(); if (typeof dispose === 'function') effects.push(dispose) },
      register(options, component) { registrations.push({ options, component }); return () => {} },
    },
  })
  assert.deepEqual(registrations.map(row => row.options.name), ['settings.section', 'settings.section.icon', 'conversation.input.left', 'conversation.composer.dock'])
  assert.equal(registrations[0].options.id, 'dsh-connect-autoclaw')
  assert.equal(registrations[1].options.id, 'dsh-connect-autoclaw')
  assert.equal(registrations[2].options.id, 'autoclaw-credits')
  assert.equal(registrations[3].options.id, 'autoclaw-credits-below')
  assert.equal(registrations[0].options.locale, 'autoclaw')
  assert.equal(registrations[1].options.locale, 'autoclaw')
  assert.equal(registrations[0].options.label(), 'section.label')
  assert.equal(typeof registrations[1].component, 'function')
  assert.equal(registrations[0].options.inject().store, registrations[2].options.inject().store)
  assert.equal(registrations[2].options.inject().store, registrations[3].options.inject().store)
  assert.equal(dictionaries.length, 1)
  assert.equal(reads, 0)
  for (const dispose of effects.reverse()) dispose()
})

test('every apply owns a separate state store, disposed with its own context', () => {
  const stores = []
  const cleanups = []
  for (let index = 0; index < 2; index++) {
    client.apply({
      effect(effect) { const dispose = effect(); if (typeof dispose === 'function') cleanups.push(dispose) },
      locale: { register() { return () => {} }, bind() { return key => key } },
      slots: { inject(_name, callback) { callback() }, register(options) { if (typeof options.inject === 'function') stores.push(options.inject().store); return () => {} } },
    })
  }
  assert.equal(stores[0], stores[1])
  assert.notEqual(stores[0], stores[3])
  for (const cleanup of cleanups.reverse()) cleanup()
})

test('zh/en resources, embedded copy and translation placeholders stay aligned', () => {
  assert.deepEqual(Object.keys(en.ui).sort(), Object.keys(zh.ui).sort())
  assert.deepEqual(plain(client.locales), { en: en.ui, zh: zh.ui })
  for (const [key, value] of Object.entries(en.ui)) {
    assert.equal(typeof value, 'string')
    assert.equal(typeof zh.ui[key], 'string')
    const placeholders = text => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()
    assert.deepEqual(placeholders(value), placeholders(zh.ui[key]), key)
  }
  for (const match of source.matchAll(/\bt\('([^']+)'\s*[,)]/g)) assert.ok(match[1] in en.ui, 'Missing UI key ' + match[1])
  assert.ok(en.meta.title && en.meta.description && zh.meta.title && zh.meta.description)
})

test('credits seats: input badge and below-dock pill are position-exclusive', () => {
  assert.equal(client.selectedProvider(undefined), undefined)
  assert.equal(client.selectedProvider({ lastUsed: { provider: 'autoclaw' } }), 'autoclaw')
  assert.equal(client.selectedProvider({ next: { provider: 'other' }, lastUsed: { provider: 'autoclaw' } }), 'other')
  assert.equal(client.selectedProvider({ next: null, lastUsed: { provider: 'autoclaw' } }), 'autoclaw')
  assert.equal(client.formatNumber(undefined), '—')
  assert.equal(client.formatNumber(null), '—')
  assert.equal(client.formatNumber(NaN), '—')
  assert.equal(client.formatNumber(0, 'en'), '0')
  assert.equal((source.match(/register\('conversation\.input\./g) || []).length, 1)
  assert.equal((source.match(/register\('conversation\.composer\.dock'/g) || []).length, 1)
  assert.ok(source.includes("props.useProjection('modelSelection')"))
  assert.ok(source.includes("id: 'autoclaw-credits'"))
  assert.ok(source.includes("id: 'autoclaw-credits-below'"))
  // Position helpers: default input; below only when explicitly saved; hide switch wins.
  assert.equal(client.creditsPositionOf(undefined), 'input')
  assert.equal(client.creditsPositionOf({ settings: {} }), 'input')
  assert.equal(client.creditsPositionOf({ settings: { creditsPosition: 'below' } }), 'below')
  assert.equal(client.creditsPositionOf({ settings: { creditsPosition: 'bogus' } }), 'input')
  assert.equal(client.creditsShown({ settings: { showComposerCredits: false } }), false)
  assert.equal(client.creditsShown({ settings: {} }), true)
  assert.equal(client.creditsShown(undefined), true)
  assert.ok(source.includes("creditsPositionOf(snapshot) === 'input'"))
  assert.ok(source.includes("creditsPositionOf(snapshot) === 'below'"))
})

test('per-model speed tests are explicit, confirmed and mutually exclusive', () => {
  // Each model row owns a speed-test button; the paid send only happens from the confirm dialog.
  assert.ok(source.includes("['name', 'enabled', 'images', 'context', 'test']"))
  assert.ok(source.includes("t('test.confirmTitle', { model: model.name || model.id })"))
  assert.ok(source.includes("t('test.costNote', { model: model.name || model.id, factor: model.creditCostFactor })"))
  assert.ok(source.includes("t('test.costUnknown')"))
  assert.ok(source.includes("t('test.busy')"))
  assert.ok(source.includes('dialog.showModal()'))
  // The old standalone test picker is gone; receipts render in the dialog and latency in the row.
  assert.ok(!source.includes('function TestSection'))
  assert.ok(source.includes("t('test.latency', { latency: formatNumber(rowResult.latencyMs, language) })"))
})

test('add-account entry rescans local sign-ins and offers in-panel sign-in', () => {
  assert.ok(source.includes("t(busy ? 'account.adding' : 'account.add')"))
  assert.ok(source.includes("t('account.addHint')"))
  assert.ok(!source.includes("'/check-in'"))
  // Sign-in is a real, verified surface now: SMS code and WeChat, both gated by
  // the upstream captcha. It must not invent a check-in or a token export.
  assert.ok(source.includes("'/login/send-code'"), 'the SMS step must call its own endpoint')
  assert.ok(source.includes("'/login/code'"), 'the code exchange must call its own endpoint')
  assert.ok(source.includes("'/login/oauth-url'"), 'the WeChat path must request a real OAuth URL')
  assert.ok(!/check-?in/i.test(source), 'no check-in flow may appear')
  assert.ok(!/exportToken|downloadToken|copyToken/i.test(source), 'the panel must never offer token export')
})

test('state reads coalesce; a failed initial read ends loading and schedules retry', async () => {
  const pending = deferFetch()
  const { store, scheduler } = storeFixture(pending.fetch)
  const offA = store.subscribe(() => {})
  const first = store.load()
  const offB = store.subscribe(() => {})
  assert.equal(first, store.load())
  assert.equal(pending.requests.length, 1)
  pending.requests[0].reject(new Error('Fixture offline'))
  await first
  assert.equal(store.getSnapshot().loading, false)
  assert.equal(store.getSnapshot().snapshot, null)
  assert.match(store.getSnapshot().error.message, /Fixture offline/)
  assert.deepEqual(scheduler.delays(), [5000])
  offA()
  assert.equal(scheduler.timers.size, 1)
  offB()
  assert.equal(scheduler.timers.size, 0)
  store.dispose()
})

test('last unmount aborts pending fetch and every timer; remount starts a fresh request', async () => {
  const pending = deferFetch()
  const { store, scheduler } = storeFixture(pending.fetch)
  const off = store.subscribe(() => {})
  const first = store.load()
  assert.equal(scheduler.timers.size, 1)
  off()
  assert.equal(pending.requests[0].options.signal.aborted, true)
  assert.equal(scheduler.timers.size, 0)
  const offAgain = store.subscribe(() => {})
  const second = store.load()
  assert.equal(pending.requests.length, 2)
  pending.requests[1].resolve(snapshot())
  await Promise.all([first, second])
  assert.equal(store.getSnapshot().snapshot.account.label, 'Account A')
  offAgain()
  store.dispose()
  assert.equal(scheduler.timers.size, 0)
})

test('status timeout is visible, clears loading and keeps no current balance', async () => {
  const pending = deferFetch()
  const { store, scheduler } = storeFixture(pending.fetch)
  const off = store.subscribe(() => {})
  const request = store.load()
  scheduler.fire(25000)
  await request
  assert.equal(store.getSnapshot().loading, false)
  assert.equal(store.getSnapshot().error.code, 'timeout')
  assert.equal(client.balanceUsable(store.getSnapshot(), TIME), false)
  off()
  store.dispose()
})

test('host refresh flag uses a single 1s poll; saved cadence resumes when complete', async () => {
  let value = snapshot({ refreshing: true })
  const { store, scheduler } = storeFixture(async () => json(value))
  const off = store.subscribe(() => {})
  await store.load()
  assert.deepEqual(scheduler.delays(), [1000])
  value = snapshot({ settings: { ...snapshot().settings, refreshIntervalSeconds: 45 } })
  scheduler.fire(1000)
  await store.load()
  assert.deepEqual(scheduler.delays(), [45000])
  off()
  assert.equal(scheduler.timers.size, 0)
  store.dispose()
})

test('account selection aborts the earlier status; late snapshots never overwrite selection', async () => {
  const pending = deferFetch(true)
  const { store, scheduler } = storeFixture(pending.fetch)
  const off = store.subscribe(() => {})
  const old = store.load()
  const action = store.selectAccount('fixture-account-b')
  assert.equal(pending.requests[0].options.signal.aborted, true)
  assert.equal(pending.requests.length, 2)
  assert.deepEqual(JSON.parse(pending.requests[1].options.body), { accountKey: 'fixture-account-b' })
  const selected = snapshot({ account: { accountKey: 'fixture-account-b', label: 'Account B', expiresAt: TIME + 100000 } })
  pending.requests[1].resolve(selected)
  await action
  pending.requests[0].resolve(snapshot())
  await old
  assert.equal(store.getSnapshot().snapshot.account.label, 'Account B')
  assert.equal(store.getSnapshot().notice, 'accountChanged')
  off()
  store.dispose()
  assert.equal(scheduler.timers.size, 0)
})

test('credits are hidden for errors, expired login, stale wallets and aged snapshots', () => {
  const base = { snapshot: snapshot(), receivedAt: TIME, error: null, action: null }
  assert.equal(client.balanceUsable(base, TIME), true)
  assert.equal(client.balanceUsable({ ...base, error: { message: 'offline' } }, TIME), false)
  assert.equal(client.balanceUsable({ ...base, action: 'select' }, TIME), false)
  assert.equal(client.balanceUsable({ ...base, snapshot: snapshot({ walletStale: true }) }, TIME), false)
  assert.equal(client.balanceUsable({ ...base, snapshot: snapshot({ walletError: 'fixture credit failure' }) }, TIME), false)
  assert.equal(client.balanceUsable({ ...base, snapshot: snapshot({ signedIn: false }) }, TIME), false)
  assert.equal(client.balanceUsable({ ...base, snapshot: snapshot({ account: { accountKey: 'fixture-account-a', expiresAt: TIME - 1 } }) }, TIME), false)
  assert.equal(client.balanceUsable(base, TIME + 120001), false)
})

test('context and interval edits validate before persistence; blank removes overrides', () => {
  const base = client.copySettings(snapshot().settings)
  const draft = plain(base)
  draft.disabledModels = ['fixture-model-a', 'fixture-model-b']
  draft.contextOverrides = { 'fixture-model-a': '65536' }
  assert.deepEqual(plain(client.draftPatch(draft, base)), { disabledModels: ['fixture-model-a', 'fixture-model-b'], contextOverrides: { 'fixture-model-a': 65536 } })
  assert.deepEqual(plain(client.draftPatch({ ...draft, contextOverrides: { 'fixture-model-a': '' } }, base)), { disabledModels: ['fixture-model-a', 'fixture-model-b'] })
  assert.throws(() => client.draftPatch({ ...draft, refreshIntervalSeconds: '0' }, base), { code: 'interval' })
  assert.throws(() => client.draftPatch({ ...draft, refreshIntervalSeconds: '' }, base), { code: 'interval' })
  assert.throws(() => client.draftPatch({ ...draft, contextOverrides: { 'fixture-model-a': '8191' } }, base), { code: 'context' })
  assert.throws(() => client.draftPatch({ ...draft, contextOverrides: { 'fixture-model-a': '9000.5' } }, base), { code: 'context' })
  assert.deepEqual(plain(client.toggleId(['a', 'b'], 'a', true)), ['b'])
  assert.deepEqual(plain(client.toggleId(['a'], 'a', false)), ['a'])
})

test('credits position drafts normalize to input/below and only save real changes', () => {
  const base = client.copySettings(snapshot().settings)
  assert.equal(base.creditsPosition, 'input')
  assert.deepEqual(plain(client.draftPatch({ ...base, creditsPosition: 'below' }, base)), { creditsPosition: 'below' })
  assert.deepEqual(plain(client.draftPatch({ ...base, creditsPosition: 'input' }, base)), {})
  const legacy = client.copySettings({ ...snapshot().settings, creditsPosition: undefined })
  assert.equal(legacy.creditsPosition, 'input')
  const below = client.copySettings({ ...snapshot().settings, creditsPosition: 'below' })
  assert.equal(below.creditsPosition, 'below')
  assert.deepEqual(plain(client.draftPatch({ ...below, creditsPosition: 'input' }, below)), { creditsPosition: 'input' })
})

test('real index API receives exact account/settings/test payloads; tests never run implicitly', { timeout: 10000 }, async t => {
  const { store, calls } = await hostFixture(t)
  const offA = store.subscribe(() => {})
  const offB = store.subscribe(() => {})
  await store.load()
  assert.deepEqual(calls.map(call => call.action), ['status'])
  await store.refresh()
  assert.equal(store.getSnapshot().notice, 'refreshed')
  await store.selectAccount('')
  assert.equal(store.getSnapshot().snapshot.settings.selectedAccountKey, '')
  await store.saveSettings({ imageDisabledModels: ['fixture-model-a'], contextOverrides: { 'fixture-model-a': 65536 }, refreshIntervalSeconds: 30 })
  assert.equal(store.getSnapshot().notice, 'saved')
  assert.equal(store.getSnapshot().snapshot.settings.refreshIntervalSeconds, 30)
  await store.testModel('')
  await store.testModel('fixture-model-b')
  assert.equal(calls.filter(call => call.action === 'test').length, 0)
  await store.testModel('fixture-model-a')
  const tests = calls.filter(call => call.action === 'test')
  assert.equal(tests.length, 1)
  assert.deepEqual(tests[0].body, { model: 'fixture-model-a' })
  assert.equal(store.getSnapshot().testResult.model, 'fixture-model-a')
  assert.equal(store.getSnapshot().testResult.ok, true)
  const settings = calls.find(call => call.action === 'settings')
  assert.deepEqual(settings.body, { settings: { imageDisabledModels: ['fixture-model-a'], contextOverrides: { 'fixture-model-a': 65536 }, refreshIntervalSeconds: 30 } })
  offA()
  offB()
})

test('host save failures preserve the draft baseline and expose failure feedback', { timeout: 10000 }, async t => {
  const { store } = await hostFixture(t, { fail: 'settings' })
  const off = store.subscribe(() => {})
  await store.load()
  const before = store.getSnapshot().snapshot.settings
  const result = await store.saveSettings({ showComposerCredits: false })
  assert.equal(result, null)
  assert.deepEqual(store.getSnapshot().snapshot.settings, before)
  assert.equal(store.getSnapshot().notice, null)
  assert.equal(store.getSnapshot().action, null)
  assert.equal(store.getSnapshot().actionError.action, 'save')
  assert.equal(store.getSnapshot().actionError.code, 'FIXTURE_FAILURE')
  off()
})

test('refresh failure invalidates old balance instead of presenting it as current', { timeout: 10000 }, async t => {
  const { store } = await hostFixture(t, { fail: 'refresh' })
  const off = store.subscribe(() => {})
  await store.load()
  assert.equal(client.balanceUsable(store.getSnapshot(), TIME), true)
  await store.refresh()
  assert.equal(store.getSnapshot().action, null)
  assert.equal(store.getSnapshot().actionError.action, 'refresh')
  assert.equal(client.balanceUsable(store.getSnapshot(), TIME), false)
  off()
})

test('a refreshed account change clears a previous account test receipt', async () => {
  let value = snapshot()
  const { store } = storeFixture(async (url, options) => json(url.endsWith('/test')
    ? { ok: true, model: JSON.parse(options.body).model, reply: 'Fixture', testedAt: TIME }
    : value))
  const off = store.subscribe(() => {})
  await store.load()
  await store.testModel('fixture-model-a')
  assert.ok(store.getSnapshot().testResult)
  value = snapshot({ account: { accountKey: 'fixture-account-b', label: 'Account B', expiresAt: TIME + 3600000 } })
  await store.load()
  assert.equal(store.getSnapshot().testResult, null)
  off()
  store.dispose()
})

test('styles, accessible dialog and artwork have structural safeguards', () => {
  const css = source.match(/const CSS = `([\s\S]*?)`/)[1]
  // Every colour must come from a theme token. Radius/elevation tokens are not
  // `--dsw-alias-*` but are still theme-provided, so the prefix check is scoped
  // to colour-bearing declarations rather than every var() use.
  const colourVars = [...css.matchAll(/var\((--[^),]+)/g)]
    .map(match => match[1])
    .filter(name => /(?:color|bg|background|stroke|fill|border|state|label|shadow|scrim)/i.test(name))
  assert.ok(colourVars.length > 0, 'the stylesheet should use theme colour tokens')
  assert.ok(colourVars.every(name => name.startsWith('--dsw-')), `non-theme colour token: ${colourVars.find(n => !n.startsWith('--dsw-'))}`)
  assert.ok([...css.matchAll(/var\((--[^),]+)/g)].every(match => /^--(?:dsw|dsh|ds)-/.test(match[1])),
    'every custom property must come from the host theme')
  assert.ok(!/(?:#[0-9a-f]{3,8}\b|rgba?\(|hsla?\()/i.test(css))
  // The design bans disclosure widgets in this page: everything a tab shows is
  // visible at once. A `details` here would silently reintroduce the collapse.
  assert.ok(!/h\('details'/.test(source), 'the page must not use a details disclosure')
  assert.ok(!/h\('summary'/.test(source), 'the page must not use a summary disclosure')
  // The host owns the page root. The captcha SDK mounts into this plugin's own
  // card, so no code may append to document.body (a comment may still mention it).
  const codeOnly = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  assert.ok(!/document\.body/.test(codeOnly), 'no code may append a node to document.body')
  assert.ok(source.includes('dialog.showModal()'))
  assert.ok(source.includes('onCancel: event => { event.preventDefault(); close() }'))
  assert.ok(source.includes('previous.focus()'))
  assert.ok(source.includes("role: 'switch'"))
  assert.ok(source.includes("'aria-describedby': receipt ? undefined : noticeId"))
  assert.ok(!source.includes('setInterval('))
  assert.ok(!source.includes("'/check-in'"))
  assert.match(icon, /width="36" height="36" viewBox="0 0 36 36"/)
  assert.ok(!/<(?:script|style|image|foreignObject|text|animate|rect)\b|\bon\w+\s*=/i.test(icon))
  assert.ok(Buffer.byteLength(icon) < 256 * 1024)
})
