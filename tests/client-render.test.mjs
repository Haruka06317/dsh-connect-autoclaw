/**
 * Component-execution smoke for the browser half.
 *
 * The existing client-contract suite asserts the registration SHAPE. This suite
 * goes one step further and actually EXECUTES every registered component body
 * against a populated snapshot, so a crash inside JSX/hook code (missing store
 * method, bad translation key, undefined field) fails the build instead of the
 * user's settings page.
 *
 * Scope and honesty: there is no DOM and no react in this workspace, so React is
 * a hand-rolled hook runtime that implements exactly the hooks the module uses
 * (createElement, Fragment, useSyncExternalStore, useState, useRef, useEffect,
 * useId, useCallback). This proves component bodies run and produce a tree with
 * the expected markers. It is NOT a renderer and does NOT prove visual layout,
 * CSS, or real React reconciliation — those remain verified in the live app only.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')

const TIME = 1800000000000
const FRAGMENT = Symbol('react.fragment')

/**
 * Minimal React.
 *
 * Element construction plus the hook subset the module uses, and — crucially —
 * a renderer that actually INVOKES nested function components. Without that, a
 * "render" would only execute the top-level component and every child would stay
 * an unexecuted element stub, which is exactly the blind spot this suite exists
 * to close.
 *
 * Hook state is keyed by each component's position in the tree, so two rows of
 * the same component keep separate state, like real reconciliation does.
 */
function createReact() {
  const createElement = (type, props, ...children) => ({
    type,
    props: { ...(props ?? {}), children: children.length <= 1 ? children[0] : children }
  })
  const buckets = new Map()
  let currentKey = 'root'
  let changed = false
  const bucket = () => {
    if (!buckets.has(currentKey)) buckets.set(currentKey, { hooks: [], ranEffects: new Set(), index: 0 })
    return buckets.get(currentKey)
  }
  const React = {
    createElement,
    Fragment: FRAGMENT,
    useCallback: fn => fn,
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    useState: initial => {
      const store = bucket()
      const slot = store.index++
      if (!(slot in store.hooks)) store.hooks[slot] = typeof initial === 'function' ? initial() : initial
      const value = store.hooks[slot]
      const setState = next => {
        const updated = typeof next === 'function' ? next(store.hooks[slot]) : next
        if (updated !== store.hooks[slot]) { store.hooks[slot] = updated; changed = true }
      }
      return [value, setState]
    },
    useRef: initial => {
      const store = bucket()
      const slot = store.index++
      if (!(slot in store.hooks)) store.hooks[slot] = { current: initial }
      return store.hooks[slot]
    },
    useEffect: effect => {
      const store = bucket()
      const slot = store.index++
      if (!store.ranEffects.has(slot)) { store.ranEffects.add(slot); effect() }
    },
    useId: () => `smoke-${currentKey}-${bucket().index++}`
  }

  /** Resolves an element tree, invoking every function component it meets. */
  const resolve = (node, key) => {
    if (Array.isArray(node)) return node.map((child, index) => resolve(child, `${key}.${index}`))
    if (node === null || node === undefined || node === false || typeof node !== 'object') return node
    if (typeof node.type === 'function') {
      const previous = currentKey
      currentKey = key
      try { return resolve(node.type(node.props), key) } finally { currentKey = previous }
    }
    return { ...node, props: { ...node.props, children: resolve(node.props.children, `${key}/${String(node.type)}`) } }
  }

  return {
    React,
    /**
     * Renders like React does for effects-that-set-state: run bodies and new
     * effects, then render again while a state write actually changed a value.
     * Bounded, so a self-scheduling component fails loudly instead of looping.
     */
    render(component) {
      let tree
      for (let pass = 0; pass < 8; pass++) {
        changed = false
        for (const store of buckets.values()) store.index = 0
        currentKey = 'root'
        tree = resolve(component(), 'root')
        if (!changed) break
      }
      return tree
    }
  }
}

/** Every element in a rendered tree, depth-first. */
function walk(node, visit) {
  if (node === null || node === undefined || node === false) return
  if (Array.isArray(node)) { for (const child of node) walk(child, visit); return }
  if (typeof node !== 'object') return
  visit(node)
  if (node.props) walk(node.props.children, visit)
}

function textOf(node) {
  let text = ''
  walk(node, element => {
    if (typeof element.props?.children === 'string' || typeof element.props?.children === 'number') text += String(element.props.children)
  })
  return text
}
const classesOf = node => {
  const found = new Set()
  walk(node, element => {
    if (typeof element.props?.className === 'string') {
      for (const name of element.props.className.split(/\s+/)) if (name) found.add(name)
    }
  })
  return found
}
const countOf = (node, predicate) => {
  let count = 0
  walk(node, element => { if (predicate(element)) count++ })
  return count
}

function snapshot(overrides = {}) {
  return {
    signedIn: true, refreshing: false, scannedAt: TIME, updatedAt: TIME,
    accounts: [
      { accountKey: 'acct-a', label: 'Account A', active: true, selected: true, hasCredential: true, expired: false, available: true, expiresAt: TIME + 3600000 },
      { accountKey: 'acct-b', label: 'Account B', active: false, selected: false, hasCredential: false, expired: false, available: false }
    ],
    account: { accountKey: 'acct-a', label: 'Account A', expiresAt: TIME + 3600000 },
    wallet: { total: 1234, visible: [{ type: 'reward', name: 'Reward credits', balance: 1234, view: '1,234', display: true }], wallets: [], hasSubscription: false },
    walletStale: false,
    catalog: { source: 'remote', updatedAt: TIME },
    models: [
      { id: 'model-a', name: 'Model A', enabled: true, imageEnabled: true, supportsImage: true, contextWindow: 131072, maxTokens: 8192, creditCostFactor: 1 },
      { id: 'model-b', name: 'Model B', enabled: false, imageEnabled: false, supportsImage: false, contextWindow: 65536, maxTokens: 4096, creditCostFactor: 2 }
    ],
    settings: {
      selectedAccountKey: 'acct-a', autoFailover: true, showComposerCredits: true, creditsPosition: 'input',
      refreshIntervalSeconds: 60, disabledModels: ['model-b'], imageDisabledModels: [], contextOverrides: {}
    },
    canSave: true,
    lastFailure: { model: 'model-a', message: 'fixture upstream failure' },
    ...overrides
  }
}

/**
 * A deterministic timer stand-in. The store schedules polling and cadence timers
 * after a load; with the real setTimeout those would keep the test process alive.
 * Captured timers are inspected, never fired implicitly.
 */
function fakeTimers() {
  let next = 0
  const timers = new Map()
  return {
    setTimeout(callback, delay) { const id = ++next; timers.set(id, { callback, delay }); return id },
    clearTimeout(id) { timers.delete(id) },
    pending() { return [...timers.values()].map(timer => timer.delay) }
  }
}

/**
 * Loads the real browser bundle into the documented module-loader shell, applies
 * it against a fake host context, and returns everything registered.
 */
async function mountClient({ statusSnapshot = snapshot(), iconRegisterThrows = false } = {}) {
  let registration
  const timers = fakeTimers()
  const context = vm.createContext({
    window: { __ModuleLoader__: { load(value) { registration = value } } },
    AbortController, console,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    fetch: async url => ({ ok: true, status: 200, json: async () => (String(url).includes('status') ? statusSnapshot : { ok: true }) })
  })
  vm.runInContext(source, context, { filename: 'client.js' })
  assert.equal(registration.id, 'dsh-connect-autoclaw')
  assert.equal(typeof registration.factory, 'function')

  const harness = createReact()
  const client = registration.factory(name => {
    assert.equal(name, 'react', 'the browser half may only import react')
    return harness.React
  })

  const registrations = []
  const injectedSlots = []
  const effects = []
  const ctx = {
    effect: setup => { const disposer = setup(); if (typeof disposer === 'function') effects.push(disposer); return disposer },
    locale: {
      register: () => () => {},
      bind: () => (key, values) => (values ? `${key}(${Object.values(values).join(',')})` : key),
      getSnapshot: () => ({ active: 'en', locales: [] }),
      subscribe: () => () => {}
    },
    slots: {
      inject(slot, callback) {
        injectedSlots.push(slot)
        const disposer = callback()
        return typeof disposer === 'function' ? disposer : () => {}
      },
      register(options, component) {
        if (iconRegisterThrows && options.name === 'settings.section.icon') throw new Error('simulated icon registration failure')
        registrations.push({ options, component })
        return () => {}
      }
    }
  }
  client.apply(ctx)
  // The components close over THIS harness's hooks, so the render loop must be
  // the same instance. Returning it keeps the two from drifting apart.
  return { client, registrations, injectedSlots, effects, timers, harness }
}

const propsFor = (registration, extra = {}) => ({ ...(registration.options.inject?.() ?? {}), ...extra })

/** Loads the store behind one seat so components render a populated snapshot. */
async function hydrate(registration) {
  const props = propsFor(registration)
  props.store.subscribe(() => {})
  await props.store.load()
  return props
}

// ────────────────────────────── registration ────────────────────────────────

test('every slot the module injects is one it also registers against', async () => {
  const { registrations, injectedSlots } = await mountClient()
  assert.deepEqual(injectedSlots.sort(), ['conversation.composer.dock', 'conversation.input.left', 'settings.section', 'settings.section.icon'])
  const names = registrations.map(item => item.options.name).sort()
  assert.deepEqual(names, ['conversation.composer.dock', 'conversation.input.left', 'settings.section', 'settings.section.icon'])
})

test('settings.section and settings.section.icon share one id, other slots use their own', async () => {
  const { registrations } = await mountClient()
  const section = registrations.find(item => item.options.name === 'settings.section')
  const icon = registrations.find(item => item.options.name === 'settings.section.icon')
  assert.equal(section.options.id, 'dsh-connect-autoclaw')
  assert.equal(icon.options.id, section.options.id, 'icon id must equal its section id or the icon never renders')
  assert.equal(section.options.order, 32)
  const credits = registrations.filter(item => item.options.name === 'conversation.input.left').map(item => item.options.id)
  assert.deepEqual(credits, ['autoclaw-credits'], 'the input-bar credits seat keeps its documented id')
  const dock = registrations.filter(item => item.options.name === 'conversation.composer.dock').map(item => item.options.id)
  assert.deepEqual(dock, ['autoclaw-credits-below'])
})

test('an icon registration failure does not take the settings section with it', async () => {
  const { registrations } = await mountClient({ iconRegisterThrows: true })
  assert.ok(registrations.some(item => item.options.name === 'settings.section'), 'settings.section must still register')
  assert.ok(!registrations.some(item => item.options.name === 'settings.section.icon'), 'the icon is the part that failed')
})

// ──────────────────────────── component execution ───────────────────────────

test('the settings section body executes and renders accounts, models and preferences', async () => {
  const { registrations, harness } = await mountClient()
  const section = registrations.find(item => item.options.name === 'settings.section')
  const props = await hydrate(section)

  const element = harness.render(() => section.component(props))
  assert.ok(element, 'the settings section rendered nothing for a populated snapshot')

  const classes = classesOf(element)
  assert.ok(classes.has('ac-stack'), 'expected the stacked layout container')
  assert.ok(classes.has('ac-field'), 'expected form fields')

  const text = textOf(element)
  assert.ok(!/undefined|NaN|\[object Object\]/.test(text), `rendered text leaked placeholder values: ${text.slice(0, 200)}`)
  assert.ok(!text.includes('acct-a,acct-b'), 'account ids were concatenated into one label')
})

test('the settings section renders a hero with a pill tab strip over four panels', async () => {
  const { registrations, harness } = await mountClient()
  const section = registrations.find(item => item.options.name === 'settings.section')
  const props = await hydrate(section)
  const element = harness.render(() => section.component(props))

  const classes = classesOf(element)
  assert.ok(classes.has('ac-hero'), 'expected the hero panel')
  assert.ok(classes.has('ac-link-map'), 'expected the account→gateway→models map')
  assert.ok(classes.has('ac-tabs'), 'expected the pill tab strip')
  assert.ok(classes.has('ac-slide-indicator'), 'expected the sliding indicator')

  const tabs = []
  walk(element, node => { if (node.props?.role === 'tab') tabs.push(node) })
  assert.equal(tabs.length, 4, `expected 4 tabs, got ${tabs.length}`)
  assert.equal(tabs.filter(tab => tab.props['aria-selected'] === true).length, 1, 'exactly one tab is selected')
  assert.equal(tabs[0].props['aria-selected'], true, 'the account tab is the default')

  const panels = []
  walk(element, node => { if (node.props?.role === 'tabpanel') panels.push(node) })
  assert.equal(panels.length, 4, `expected 4 panels, got ${panels.length}`)
  assert.equal(panels.filter(panel => panel.props.hidden === false).length, 1, 'exactly one panel is visible')
  // Panels stay mounted so a half-typed draft survives a tab switch.
  assert.ok(panels.every(panel => panel.props.hidden !== undefined), 'inactive panels are hidden, not unmounted')
})

test('the usage panel reports credits, wallets and staleness from the snapshot', async () => {
  const { registrations, harness } = await mountClient()
  const section = registrations.find(item => item.options.name === 'settings.section')
  const props = await hydrate(section)
  const element = harness.render(() => section.component(props))

  const panels = []
  walk(element, node => { if (node.props?.role === 'tabpanel') panels.push(node) })
  const usage = panels[1]
  assert.ok(usage, 'the usage panel exists')
  const text = textOf(usage)
  assert.ok(!/undefined|NaN|\[object Object\]/.test(text), `usage panel leaked a placeholder: ${text.slice(0, 160)}`)
  // The fixture wallet has total 1234 and one visible reward wallet.
  assert.ok(text.includes('1,234') || text.includes('1234'), 'the credit total is not shown')
  assert.ok(countOf(usage, node => node.type === 'dl') === 1, 'the per-wallet breakdown is missing')
})

test('the usage panel hides a stale balance instead of presenting it as current', async () => {
  const stale = snapshot({ walletStale: true })
  const { registrations, harness } = await mountClient({ statusSnapshot: stale })
  const section = registrations.find(item => item.options.name === 'settings.section')
  const props = await hydrate(section)
  const element = harness.render(() => section.component(props))
  const panels = []
  walk(element, node => { if (node.props?.role === 'tabpanel') panels.push(node) })
  const text = textOf(panels[1])
  // A stale wallet must not read as a live number.
  assert.ok(!/1,234/.test(text), 'a stale wallet was shown as a current balance')
})

test('the account tab lists accounts flat, with no disclosure widget', async () => {
  const { registrations, harness } = await mountClient()
  const section = registrations.find(item => item.options.name === 'settings.section')
  const props = await hydrate(section)
  const element = harness.render(() => section.component(props))

  // The design bans details/summary here: the account list is always open.
  assert.equal(countOf(element, node => node.type === 'details'), 0, 'no details disclosure may appear')
  assert.equal(countOf(element, node => node.type === 'summary'), 0, 'no summary disclosure may appear')

  const panels = []
  walk(element, node => { if (node.props?.role === 'tabpanel') panels.push(node) })
  const accountPanel = panels[0]
  const cards = []
  walk(accountPanel, node => { if (String(node.props?.className || '').includes('ac-account-card')) cards.push(node) })
  assert.equal(cards.length, 2, `expected one card per fixture account, got ${cards.length}`)
  // The active account is marked so the current identity reads at a glance.
  assert.equal(cards.filter(card => card.props['data-active'] === true).length, 1, 'exactly one card is the active account')
  // Each card carries an avatar, a name and a state badge.
  const avatar = countOf(cards[0], node => String(node.props?.className || '').includes('ac-account-avatar'))
  const badge = countOf(cards[0], node => String(node.props?.className || '').includes('ac-badge'))
  assert.ok(avatar >= 1, 'the account card is missing its avatar')
  assert.ok(badge >= 1, 'the account card is missing its state badge')
})

test('the account tab offers in-panel sign-in', async () => {
  const { registrations, harness } = await mountClient()
  const section = registrations.find(item => item.options.name === 'settings.section')
  const props = await hydrate(section)
  const element = harness.render(() => section.component(props))
  const text = textOf(element)
  assert.ok(/login\.open/.test(text), 'the sign-in entry is missing from the account tab')
})

test('the models tab renders flat, without a disclosure', async () => {
  const { registrations, harness } = await mountClient()
  const section = registrations.find(item => item.options.name === 'settings.section')
  const props = await hydrate(section)
  const element = harness.render(() => section.component(props))
  const panels = []
  walk(element, node => { if (node.props?.role === 'tabpanel') panels.push(node) })
  const modelsPanel = panels[2]
  assert.equal(countOf(modelsPanel, node => node.type === 'details'), 0, 'the model section must not collapse')
  assert.ok(countOf(modelsPanel, node => node.type === 'table') === 1, 'the catalog table is missing')
})

test('the model tab renders a switch per model capability', async () => {
  const { registrations, harness } = await mountClient()
  const section = registrations.find(item => item.options.name === 'settings.section')
  const props = await hydrate(section)
  const element = harness.render(() => section.component(props))
  // Switches are 38×22 pills with role="switch", not native checkboxes.
  const switches = countOf(element, item => item.props?.role === 'switch')
  assert.ok(switches >= 4, `expected at least 4 switches for 2 models, got ${switches}`)
  // Each one exposes its state to assistive tech.
  let withAria = 0
  walk(element, node => { if (node.props?.role === 'switch' && typeof node.props['aria-checked'] === 'boolean') withAria++ })
  assert.equal(withAria, switches, 'every switch must report aria-checked')
})

test('the composer badge renders only in the input position', async () => {
  const inputCase = await mountClient()
  const inputSeat = inputCase.registrations.find(item => item.options.name === 'conversation.input.left')
  const inputProps = await hydrate(inputSeat)
  const inputElement = inputCase.harness.render(() => inputSeat.component({ ...inputProps, useProjection: () => ({ next: { provider: 'autoclaw', model: 'model-a' } }) }))
  assert.ok(inputElement, 'the input badge must render for a usable AutoClaw selection')
  assert.equal(countOf(inputElement, item => item.props?.['data-autoclaw-credits'] === true), 1)

  const dockCase = await mountClient()
  const dockSeat = dockCase.registrations.find(item => item.options.name === 'conversation.composer.dock')
  const dockProps = await hydrate(dockSeat)
  const dockElement = dockCase.harness.render(() => dockSeat.component({ ...dockProps, useProjection: () => ({ next: { provider: 'autoclaw', model: 'model-a' } }) }))
  assert.equal(dockElement, null, 'the below-dock pill must stay hidden when creditsPosition is input')
})

test('the composer badge stays hidden for a different provider', async () => {
  const { registrations, harness } = await mountClient()
  const seat = registrations.find(item => item.options.name === 'conversation.input.left')
  const props = await hydrate(seat)
  const element = harness.render(() => seat.component({ ...props, useProjection: () => ({ next: { provider: 'deepseek', model: 'x' } }) }))
  assert.equal(element, null, 'credits must not show for another provider')
})

test('the settings icon renders an svg at the requested size', async () => {
  const { registrations, harness } = await mountClient()
  const icon = registrations.find(item => item.options.name === 'settings.section.icon')
  const element = harness.render(() => icon.component({ size: 20, active: false }))
  assert.equal(element.type, 'svg')
  assert.equal(element.props.width, 20)
  assert.equal(element.props['aria-hidden'], true)
})

test('every component survives execution with a sparse snapshot', async () => {
  // No snapshot at all: components must return null or a degraded tree, never throw.
  const { registrations, harness } = await mountClient({ statusSnapshot: undefined })
  for (const registration of registrations) {
    const element = harness.render(() => registration.component(propsFor(registration, { size: 16, active: true, useProjection: () => undefined })))
    assert.ok(element === null || typeof element === 'object', `${registration.options.name} returned ${typeof element}`)
  }
})

test('disposing every effect collected from apply does not throw', async () => {
  const { effects } = await mountClient()
  assert.ok(effects.length > 0, 'apply registered no effects at all')
  for (const dispose of effects.reverse()) dispose()
})
