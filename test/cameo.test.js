import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

test('idle animation waits for a slow image, responds to activity, and cleans up', async () => {
  const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
  const tasks = new Map(), effects = [], components = {}, attributes = new Map()
  let plugin, nextTimer = 1, figure, cameo
  const eventHub = () => ({
    events: new Map(),
    addEventListener(type, fn) { const list = this.events.get(type) ?? []; list.push(fn); this.events.set(type, list) },
    removeEventListener(type, fn) { this.events.set(type, (this.events.get(type) ?? []).filter(item => item !== fn)) },
    fire(type) { for (const fn of [...(this.events.get(type) ?? [])]) fn({ type }) }
  })
  const win = eventHub(), doc = eventHub()
  win.matchMedia = () => ({ matches: false })
  const makeNode = () => ({
    attrs: new Map(), style: {},
    setAttribute(key, value) { this.attrs.set(key, value) },
    removeAttribute(key) { this.attrs.delete(key) },
    hasAttribute(key) { return this.attrs.has(key) },
    addEventListener() {}, remove() {}, append() {}
  })
  const body = makeNode()
  body.hasAttribute = key => attributes.has(key)
  body.getAttribute = key => attributes.get(key) ?? null
  body.setAttribute = (key, value) => attributes.set(key, value)
  body.removeAttribute = key => attributes.delete(key)
  doc.body = body
  doc.visibilityState = 'visible'
  doc.hasFocus = () => true
  doc.head = { append() {} }
  doc.createElement = () => makeNode()
  doc.querySelectorAll = () => []
  const React = {
    useSyncExternalStore(_subscribe, snapshot) { return snapshot() },
    useRef(value) { return { current: value } },
    useEffect(fn) { effects.push(fn) },
    createElement(type, props, ...children) {
      if (props?.ref) {
        const node = makeNode()
        if (props.className === 'luoxiaohei-cameo') { node.complete = false; node.naturalWidth = 0; cameo = node }
        if (type === 'figure') figure = node
        props.ref.current = node
      }
      return { type, props: props ?? {}, children }
    }
  }
  win.__ModuleLoader__ = { load(value) { plugin = value.factory(() => React) } }
  const form = { getSnapshot: () => ({ status: 'ready', writable: true, value: { selectedSkin: 'forest' } }), subscribe: () => () => {} }
  const ctx = {
    slots: { inject(_name, fn) { return fn() }, entries() { return [] }, register(options, fn) { components[options.name] = fn; return () => { delete components[options.name] } } },
    configForms: { get() { return form }, whileServed(_ids, fn) { return fn() } },
    effect(fn) { return fn() },
    theme: { getTheme() { return { preference: 'system' } }, setTheme() {}, overrideTokens() { return () => {} } }
  }
  const skin = { id: 'forest', name: '森林', available: true, heroLogo: 'logo.webp', background: null, theme: null, character: { idle: 'idle.webp' }, gaze: {} }
  const sandbox = {
    window: win, document: doc, AbortController, console,
    fetch: async () => ({ ok: true, json: async () => ({ themes: [skin] }) }),
    setTimeout(fn, delay) { const id = nextTimer++; tasks.set(id, { fn, delay }); return id },
    clearTimeout(id) { tasks.delete(id) }
  }
  vm.runInNewContext(source, sandbox)
  plugin.apply(ctx)
  await new Promise(resolve => setImmediate(resolve))
  components['conversation.composer.dock']({ sessionId: 's', useSessionStatus: select => select(new Map([['s', { running: false }]])) })
  assert.ok(figure && cameo)
  const cleanups = effects.map(effect => effect()).filter(Boolean)
  const runTimer = () => { const [id, task] = tasks.entries().next().value; tasks.delete(id); task.fn() }
  assert.equal(tasks.size, 1)
  assert.equal([...tasks.values()][0].delay, 10_000)
  runTimer()
  assert.equal(figure.hasAttribute('data-luoxiaohei-cameo'), false)
  assert.equal(tasks.size, 1)
  cameo.complete = true
  cameo.naturalWidth = 600
  runTimer()
  assert.equal(figure.hasAttribute('data-luoxiaohei-cameo'), true)
  win.fire('pointermove')
  assert.equal(figure.hasAttribute('data-luoxiaohei-cameo'), false)
  assert.equal(tasks.size, 1)
  doc.visibilityState = 'hidden'
  doc.fire('visibilitychange')
  assert.equal(tasks.size, 0)
  doc.visibilityState = 'visible'
  doc.fire('visibilitychange')
  assert.equal(tasks.size, 1)
  for (const cleanup of cleanups.reverse()) cleanup()
  assert.equal(tasks.size, 0)
  assert.equal((win.events.get('pointermove') ?? []).length, 0)
  assert.equal((doc.events.get('visibilitychange') ?? []).length, 0)
})

test('working intermittent cameo skips idle, alternates static and animated with randomized 15-30s intervals, ignores activity, and cleans up', async () => {
  const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
  const tasks = new Map(), effects = [], components = {}, attributes = new Map()
  let plugin, nextTimer = 1, figure, cameo
  const eventHub = () => ({
    events: new Map(),
    addEventListener(type, fn) { const list = this.events.get(type) ?? []; list.push(fn); this.events.set(type, list) },
    removeEventListener(type, fn) { this.events.set(type, (this.events.get(type) ?? []).filter(item => item !== fn)) },
    fire(type) { for (const fn of [...(this.events.get(type) ?? [])]) fn({ type }) }
  })
  const win = eventHub(), doc = eventHub()
  win.matchMedia = () => ({ matches: false })
  const makeNode = () => ({
    attrs: new Map(), style: {},
    setAttribute(key, value) { this.attrs.set(key, value) },
    removeAttribute(key) { this.attrs.delete(key) },
    hasAttribute(key) { return this.attrs.has(key) },
    addEventListener() {}, remove() {}, append() {}
  })
  const body = makeNode()
  body.hasAttribute = key => attributes.has(key)
  body.getAttribute = key => attributes.get(key) ?? null
  body.setAttribute = (key, value) => attributes.set(key, value)
  body.removeAttribute = key => attributes.delete(key)
  doc.body = body
  doc.visibilityState = 'visible'
  doc.hasFocus = () => true
  doc.head = { append() {} }
  doc.createElement = () => makeNode()
  doc.querySelectorAll = () => []
  const React = {
    useSyncExternalStore(_subscribe, snapshot) { return snapshot() },
    useRef(value) { return { current: value } },
    useEffect(fn) { effects.push(fn) },
    createElement(type, props, ...children) {
      if (props?.ref) {
        const node = makeNode()
        if (props.className === 'luoxiaohei-cameo') { node.complete = false; node.naturalWidth = 0; cameo = node }
        if (type === 'figure') figure = node
        props.ref.current = node
      }
      return { type, props: props ?? {}, children }
    }
  }
  win.__ModuleLoader__ = { load(value) { plugin = value.factory(() => React) } }
  const form = { getSnapshot: () => ({ status: 'ready', writable: true, value: { selectedSkin: 'nezha-gaming' } }), subscribe: () => () => {} }
  const ctx = {
    slots: { inject(_name, fn) { return fn() }, entries() { return [] }, register(options, fn) { components[options.name] = fn; return () => { delete components[options.name] } } },
    configForms: { get() { return form }, whileServed(_ids, fn) { return fn() } },
    effect(fn) { return fn() },
    theme: { getTheme() { return { preference: 'system' } }, setTheme() {}, overrideTokens() { return () => {} } }
  }
  const skin = {
    id: 'nezha-gaming', name: '哪吒·电竞', available: true,
    idleCameo: 'idle-cameo.webp',
    cameo: { phase: 'working', mode: 'intermittent', minIntervalMs: 15000, maxIntervalMs: 30000, minDurationMs: 4200, maxDurationMs: 7600 },
    background: null, theme: null,
    character: { working: 'working.webp', idle: 'idle.webp' }, gaze: {}
  }
  const rolls = [0.1, 0.25, 0.85, 0.6, 0.4]
  let rollIndex = 0
  const MathMock = Object.create(Math)
  MathMock.random = () => rolls[rollIndex++ % rolls.length]
  const sandbox = {
    window: win, document: doc, AbortController, console, Math: MathMock,
    fetch: async () => ({ ok: true, json: async () => ({ themes: [skin] }) }),
    setTimeout(fn, delay) { const id = nextTimer++; tasks.set(id, { fn, delay }); return id },
    clearTimeout(id) { tasks.delete(id) }
  }
  vm.runInNewContext(source, sandbox)
  plugin.apply(ctx)
  await new Promise(resolve => setImmediate(resolve))

  // 1. In idle phase: intermittent working cameo must NOT schedule or show!
  components['conversation.composer.dock']({ sessionId: 's', useSessionStatus: select => select(new Map([['s', { running: false }]])) })
  let cleanups = effects.splice(0).map(effect => effect()).filter(Boolean)
  assert.equal(tasks.size, 0)
  assert.equal(figure.hasAttribute('data-luoxiaohei-cameo'), false)
  for (const cleanup of cleanups.reverse()) cleanup()

  // 2. In working phase: alternates static (random 15-30s) <-> dynamic burst (random 4.2-7.6s)!
  components['conversation.composer.dock']({ sessionId: 's', useSessionStatus: select => select(new Map([['s', { running: true }]])) })
  cleanups = effects.splice(0).map(effect => effect()).filter(Boolean)
  const nextDelay = () => [...tasks.values()][0]?.delay
  const runTimer = () => { const [id, task] = tasks.entries().next().value; tasks.delete(id); task.fn() }

  assert.equal(tasks.size, 1)
  const firstWait = nextDelay()
  assert.ok(firstWait >= 15_000 && firstWait <= 30_000, `firstWait=${firstWait}`)
  assert.equal(figure.hasAttribute('data-luoxiaohei-cameo'), false)

  // User pointer/keyboard activity during working must NOT bind or reset the timer
  assert.equal((win.events.get('pointermove') ?? []).length, 0)
  assert.equal((doc.events.get('keydown') ?? []).length, 0)

  // Slow image retry (1s) before loaded
  runTimer()
  assert.equal(figure.hasAttribute('data-luoxiaohei-cameo'), false)
  assert.equal(nextDelay(), 1_000)

  // Image loaded -> burst plays for random duration within [4200, 7600]
  cameo.complete = true
  cameo.naturalWidth = 600
  runTimer()
  assert.equal(figure.hasAttribute('data-luoxiaohei-cameo'), true)
  const burstDuration = nextDelay()
  assert.ok(burstDuration >= 4_200 && burstDuration <= 7_600, `burstDuration=${burstDuration}`)

  // Burst ends -> back to static working, schedules a DIFFERENT randomized 15-30s interval!
  runTimer()
  assert.equal(figure.hasAttribute('data-luoxiaohei-cameo'), false)
  const secondWait = nextDelay()
  assert.ok(secondWait >= 15_000 && secondWait <= 30_000, `secondWait=${secondWait}`)
  assert.notEqual(secondWait, firstWait)

  // Tab hidden pauses timer; tab visible resumes with fresh random interval
  doc.visibilityState = 'hidden'
  doc.fire('visibilitychange')
  assert.equal(tasks.size, 0)
  doc.visibilityState = 'visible'
  doc.fire('visibilitychange')
  assert.equal(tasks.size, 1)
  const thirdWait = nextDelay()
  assert.ok(thirdWait >= 15_000 && thirdWait <= 30_000, `thirdWait=${thirdWait}`)

  for (const cleanup of cleanups.reverse()) cleanup()
  assert.equal(tasks.size, 0)
  assert.equal((doc.events.get('visibilitychange') ?? []).length, 0)
})
