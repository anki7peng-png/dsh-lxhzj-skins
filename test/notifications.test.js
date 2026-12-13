import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import vm from 'node:vm'
import { createMacNotificationHandler } from '../lib/notification-mac.js'
import { createWindowsFocusHandler, WINDOWS_FOCUS_ROUTE } from '../lib/notification-windows.js'

const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')

function store(initial) {
  let snapshot = initial
  const listeners = new Set()
  return {
    getSnapshot: () => snapshot,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    set(value) { snapshot = value; for (const fn of [...listeners]) fn() },
    count: () => listeners.size
  }
}

async function boot({ macDesktop = false, windowsDesktop = false, macHelper = false, macPostError = null, rejectPageFocus = false, splitStatus = false } = {}) {
  let plugin, config = { selectedSkin: 'xiaohei-forest', notificationsEnabled: false }
  const effects = [], components = {}, notices = [], macRequests = [], timers = new Map(), intervals = new Map(), formListeners = new Set()
  const focusRequests = []
  let pageFocuses = 0
  let nextTimer = 1
  const schedule = (fn, ms) => { const id = nextTimer++; timers.set(id, { fn, ms }); return id }
  const sessionStatus = store(new Map())
  const list = store({ byId: { s1: { running: false, retainedBy: { mainView: 1 } } } })
  const face = store({ sessionId: 's1', running: false, pending: [] })
  const services = {
    sessions: { list, binding: () => ({ session: face }) },
    uiSession: splitStatus ? {
      get sessionStatus() { throw new Error('cannot get property "uiSession.sessionStatus" without inject') }
    } : { sessionStatus }
  }
  const form = {
    getSnapshot: () => ({ status: 'ready', writable: true, value: config }),
    subscribe(fn) { formListeners.add(fn); return () => formListeners.delete(fn) },
    async set(field, value) { config = { ...config, [field]: value }; for (const fn of formListeners) fn(); return true }
  }
  const React = {
    useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children })
  }
  class Notification {
    static permission = 'default'
    static async requestPermission() { Notification.permission = 'granted'; return 'granted' }
    constructor(title, options) { this.title = title; this.options = options; notices.push(this) }
    close() { this.closed = true }
  }
  const body = { hasAttribute: () => false, getAttribute: () => null, setAttribute() {}, removeAttribute() {}, append() {}, style: {} }
  const ctx = {
    get: name => services[name],
    slots: { inject(_name, fn) { return fn() }, register(options, component) { components[options.name] = component; return () => { delete components[options.name] } } },
    configForms: { get: () => form, whileServed: (_ids, fn) => fn() },
    theme: { getTheme: () => ({ preference: 'system' }), setTheme() {}, overrideTokens: () => () => {} },
    effect(fn) { effects.push(fn()) }
  }
  const window = {
    location: new URL(macDesktop || windowsDesktop ? 'dsh-app://app/' : 'http://127.0.0.1:3080/'),
    __ModuleLoader__: { load(value) { plugin = value.factory(() => React) } },
    setInterval(fn) { const id = nextTimer++; intervals.set(id, fn); return id },
    clearInterval(id) { intervals.delete(id) },
    focus() { pageFocuses++; if (rejectPageFocus) throw new Error('DOM focus unavailable') }
  }
  const sandbox = {
    window, Notification, URL, AbortController, console, navigator: { userAgent: macDesktop ? 'Macintosh; Intel Mac OS X' : 'Windows' },
    setTimeout: schedule, clearTimeout: id => timers.delete(id),
    document: { body, head: { append() {} }, createElement: () => ({ setAttribute() {}, addEventListener() {}, remove() {} }), querySelectorAll: () => [] },
    fetch: async (url, options = {}) => {
      if (url === WINDOWS_FOCUS_ROUTE) {
        focusRequests.push(options)
        return { ok: true }
      }
      if (url === '/__luoxiaohei-skins/notification') {
        macRequests.push({ method: options.method || 'GET', body: options.body })
        if (options.method === 'POST') return { ok: !macPostError, json: async () => macPostError ? { ok: false, reason: macPostError } : { ok: true } }
        return { ok: true, json: async () => ({ ok: true, available: macHelper }) }
      }
      return { ok: true, json: async () => ({ themes: [
        { id: 'xiaohei-forest', name: '森林', available: true, character: {}, notificationIcon: 'notification-heixiu.png' },
        { id: 'nezha-gaming', name: '哪吒', available: true, character: {}, notificationIcon: 'legacy.png', persona: { notifications: { approval: ['旧标题', '旧正文'] } } }
      ] }) }
    }
  }
  vm.runInNewContext(source, sandbox)
  plugin.apply(ctx)
  await new Promise(resolve => setImmediate(resolve))
  const controls = () => components['settings.section']().children[6]
  const flush = () => { for (const [id, timer] of [...timers]) { timers.delete(id); timer.fn() } }
  const attachSplitStatus = () => {
    services['uiSession.sessionStatus'] = sessionStatus
    for (const retry of intervals.values()) retry()
  }
  return { notices, macRequests, focusRequests, pageFocuses: () => pageFocuses, Notification, form, controls, view: () => components['settings.section'](), sessionStatus, list, face, flush, timers, intervals, attachSplitStatus, config: () => config, dispose: () => effects.reverse().forEach(fn => fn?.()) }
}

const status = (running, pendingInteraction = null, completionUnread = false) => ({ running, pendingInteraction, completionUnread })
const next = () => new Promise(resolve => setImmediate(resolve))

test('skin settings load before a split session status service is available', async () => {
  const h = await boot({ splitStatus: true })
  assert.equal(h.view().type, 'section')
  h.controls().children[2].props.onClick()
  await next()
  assert.equal(h.config().notificationsEnabled, true)
  h.notices.length = 0

  h.attachSplitStatus()
  h.sessionStatus.set(new Map([['s1', status(true, { kind: 'question', key: 'split-q1' })]]))
  assert.deepEqual(h.notices.map(n => n.title), ['小黑 · 有问题需要回答'])
  h.dispose()
  assert.equal(h.sessionStatus.count(), 0)
})

test('only a click on the Windows Desktop notification requests native window focus', async () => {
  const h = await boot({ windowsDesktop: true, rejectPageFocus: true })
  h.controls().children[2].props.onClick()
  await next()
  h.sessionStatus.set(new Map([['s1', status(true, { kind: 'question', key: 'windows-question' })]]))
  assert.equal(h.notices.length, 2)
  assert.equal(h.focusRequests.length, 0)
  const notice = h.notices.at(-1)
  await notice.onclick()
  assert.equal(notice.closed, true)
  assert.equal(h.pageFocuses(), 1)
  assert.equal(h.focusRequests.length, 1)
  const request = h.focusRequests[0]
  assert.equal(request.method, 'POST')
  assert.equal(request.credentials, 'same-origin')
  assert.equal(request.headers['x-luoxiaohei-focus'], 'focus')
  assert.equal(request.body, undefined)
  h.dispose()
  await h.notices[0].onclick()
  assert.equal(h.focusRequests.length, 1)
})

test('browser and macOS fallback notifications focus their page without the Windows request', async () => {
  for (const macDesktop of [false, true]) {
    const h = await boot({ macDesktop })
    h.controls().children[2].props.onClick()
    await next()
    await h.notices[0].onclick()
    assert.equal(h.notices[0].closed, true)
    assert.equal(h.pageFocuses(), 1)
    assert.equal(h.focusRequests.length, 0)
    h.dispose()
  }
})

test('macOS desktop works through the DSH notification channel when no helper is built', async () => {
  const h = await boot({ macDesktop: true })
  assert.doesNotMatch(JSON.stringify(h.view()), /需要先编译/)
  h.controls().children[2].props.onClick()
  await next()
  assert.equal(h.config().notificationsEnabled, true)
  assert.equal(h.notices[0].title, '小黑 · 通知测试')
  assert.equal(h.notices[0].options.icon, 'dsh-app://app/skin-assets/luoxiaohei/xiaohei-forest/notification-heixiu.png')
  assert.equal(h.macRequests.filter(request => request.method === 'POST').length, 0)
  h.sessionStatus.set(new Map([['s1', status(true, { kind: 'question', key: 'mac-q1' })]]))
  await next()
  assert.equal(h.notices[1].title, '小黑 · 有问题需要回答')
  h.dispose()
})

test('macOS desktop keeps using the optional native helper when it is available', async () => {
  const h = await boot({ macDesktop: true, macHelper: true })
  await h.form.set('selectedSkin', 'nezha-gaming')
  h.controls().children[2].props.onClick()
  await next()
  assert.equal(h.config().notificationsEnabled, true)
  assert.equal(h.notices.length, 0)
  assert.deepEqual(h.macRequests.filter(request => request.method === 'POST').map(request => JSON.parse(request.body).kind), ['test'])
  h.sessionStatus.set(new Map([['s1', status(true, { kind: 'approval', key: 'mac-a1' })]]))
  await next()
  assert.deepEqual(h.macRequests.filter(request => request.method === 'POST').map(request => JSON.parse(request.body)), [{ kind: 'test' }, { kind: 'approval' }])
  h.dispose()
})

test('macOS desktop falls back if the helper disappears after it was detected', async () => {
  const h = await boot({ macDesktop: true, macHelper: true, macPostError: 'helper-unavailable' })
  h.controls().children[2].props.onClick()
  await next()
  assert.equal(h.config().notificationsEnabled, true)
  assert.equal(h.notices[0].title, '小黑 · 通知测试')
  h.dispose()
})

test('macOS notification permission is requested during the enable gesture', async () => {
  const h = await boot({ macDesktop: true })
  let requests = 0
  h.Notification.requestPermission = () => { requests += 1; h.Notification.permission = 'granted'; return Promise.resolve('granted') }
  h.controls().children[2].props.onClick()
  assert.equal(requests, 1)
  await next()
  assert.equal(h.config().notificationsEnabled, true)
  h.dispose()
})

test('macOS native authorization failure is shown instead of falsely enabling notifications', async () => {
  const h = await boot({ macDesktop: true, macHelper: true, macPostError: 'not-authorized' })
  h.controls().children[2].props.onClick()
  await next()
  assert.equal(h.config().notificationsEnabled, false)
  assert.match(h.view().children[4].children[0], /未获授权/)
  assert.equal(h.notices.length, 0)
  h.dispose()
})

test('local notifications require opt-in and cover three kinds with deduplication, controls and cleanup', async () => {
  const h = await boot()
  h.sessionStatus.set(new Map([['s1', status(true, { kind: 'approval', key: 'old' })]]))
  assert.equal(h.notices.length, 0)
  assert.equal(h.config().notificationsEnabled, false)
  h.controls().children[2].props.onClick()
  await next()
  assert.equal(h.config().notificationsEnabled, true)
  assert.equal(h.notices.length, 1) // opt-in test, after permission
  assert.equal(h.notices[0].options.icon, 'http://127.0.0.1:3080/skin-assets/luoxiaohei/xiaohei-forest/notification-heixiu.png')
  h.notices.length = 0
  h.sessionStatus.set(new Map([['s1', status(true, { kind: 'approval', key: 'new' })]]))
  h.sessionStatus.set(new Map([['s1', status(true, { kind: 'approval', key: 'new' })]]))
  h.sessionStatus.set(new Map([['s1', status(true, { kind: 'question', key: 'q1' })]]))
  assert.deepEqual(h.notices.map(n => n.title), ['小黑 · 需要审批', '小黑 · 有问题需要回答'])
  h.notices.length = 0
  h.sessionStatus.set(new Map([['s1', status(false)]])) // a resolved wait is not completion
  h.flush()
  assert.equal(h.notices.length, 0)
  h.sessionStatus.set(new Map([['s1', status(true)]]))
  h.face.set({ running: true, pending: [] })
  h.face.set({ running: false, pending: [] })
  h.sessionStatus.set(new Map([['s1', status(false)]]))
  h.flush()
  assert.deepEqual(h.notices.map(n => n.title), ['小黑 · 本轮结束'])
  h.notices.length = 0
  const approvalCheckbox = h.controls().children[4]
  approvalCheckbox.children[0].props.onChange({ target: { checked: false } })
  await next()
  h.sessionStatus.set(new Map([['s1', status(true, { kind: 'approval', key: 'disabled' })]]))
  assert.equal(h.notices.length, 0)
  h.dispose()
  assert.equal(h.sessionStatus.count(), 0)
  assert.equal(h.list.count(), 0)
  assert.equal(h.face.count(), 0)
  assert.equal(h.intervals.size, 0)
  assert.equal(h.timers.size, 0)
})

test('both skins and the default interface deliver the same Heyxiu notification', async () => {
  const h = await boot()
  h.controls().children[2].props.onClick()
  await next()
  for (const id of ['xiaohei-forest', 'nezha-gaming', 'default']) {
    await h.form.set('selectedSkin', id)
    h.sessionStatus.set(new Map([['s1', status(true, { kind: 'approval', key: id })]]))
  }
  assert.equal(h.notices.length, 4)
  for (const { title, options } of h.notices.slice(1)) {
    assert.equal(title, '小黑 · 需要审批')
    assert.equal(options.body, '请回到 DSH 查看审批请求。')
    assert.equal(options.icon, 'http://127.0.0.1:3080/skin-assets/luoxiaohei/xiaohei-forest/notification-heixiu.png')
  }
  h.dispose()
})

test('a late approval cancels a queued completion and unsupported interactions do not notify', async () => {
  const h = await boot()
  h.controls().children[2].props.onClick(); await next(); h.notices.length = 0
  h.sessionStatus.set(new Map([['s1', status(true)]]))
  h.face.set({ running: true, pending: [] })
  h.face.set({ running: false, pending: [] })
  h.sessionStatus.set(new Map([['s1', status(false, { kind: 'approval', key: 'late' })]]))
  h.flush()
  assert.deepEqual(h.notices.map(n => n.title), ['小黑 · 需要审批'])
  h.sessionStatus.set(new Map([['s1', status(false, { kind: 'plan-review', key: 'plan' })]]))
  assert.equal(h.notices.length, 1)
  h.dispose()
})

test('denied permission leaves notifications disabled and shows the reason', async () => {
  const h = await boot()
  h.Notification.requestPermission = async () => 'denied'
  h.controls().children[2].props.onClick()
  await next()
  assert.equal(h.config().notificationsEnabled, false)
  assert.equal(h.notices.length, 0)
  assert.match(h.view().children[4].children[0], /未获授权/)
  h.dispose()
})

test('background sessions notify while background subagent steps stay quiet', async () => {
  const h = await boot()
  h.controls().children[2].props.onClick(); await next(); h.notices.length = 0
  h.list.set({ byId: {
    s1: { running: false, retainedBy: { mainView: 1 } },
    s2: { running: true, retainedBy: {} },
    child: { running: true, retainedBy: {}, origin: 'subagent' }
  } })
  h.sessionStatus.set(new Map([
    ['s2', status(true, { kind: 'question', key: 'bg' })],
    ['child', status(true, { kind: 'approval', key: 'child' })]
  ]))
  assert.deepEqual(h.notices.map(n => n.title), ['小黑 · 有问题需要回答'])
  h.dispose()
})

function request(method, { host = '127.0.0.1:3080', origin = 'dsh-app://app', remote = '127.0.0.1', marker = 'notify', body = '{"kind":"approval"}' } = {}) {
  const req = Readable.from(method === 'POST' ? [Buffer.from(body)] : [])
  req.method = method; req.headers = { host, origin, 'x-luoxiaohei-notify': marker }; req.socket = { remoteAddress: remote }
  return req
}
async function call(handler, req) {
  const res = { writeHead(status) { this.status = status; return this }, end(body) { this.body = body && JSON.parse(body); return this } }
  await handler(req, res)
  return res
}

test('Windows focus is limited to authenticated local posts and coalesces simultaneous clicks', async () => {
  const post = (options = {}) => {
    const req = request('POST', options)
    req.headers['x-luoxiaohei-focus'] = options.marker ?? 'focus'
    return req
  }
  let focusCalls = 0
  let resolveFocus
  const handler = createWindowsFocusHandler({
    connection: { requestRejection: req => req.headers.cookie ? undefined : 401 },
    focusWindow: () => { focusCalls++; return new Promise(resolve => { resolveFocus = resolve }) }
  })
  assert.equal((await call(handler, request('GET'))).status, 405)
  assert.equal((await call(handler, post())).status, 403)
  assert.equal((await call(createWindowsFocusHandler(), post())).status, 403)
  for (const options of [
    { host: 'untrusted.example' }, { remote: '192.168.1.3' }, { origin: 'https://untrusted.example' }, { marker: '' }
  ]) {
    const req = post(options)
    req.headers.cookie = 'test-session=valid'
    assert.equal((await call(handler, req)).status, 403)
  }
  assert.equal(focusCalls, 0)
  const authenticatedPost = () => {
    const req = post()
    delete req.headers.origin // Desktop inserts the host cookie and forwards without Origin.
    req.headers.cookie = 'test-session=valid'
    return req
  }
  const first = call(handler, authenticatedPost())
  const second = call(handler, authenticatedPost())
  await next()
  assert.equal(focusCalls, 1)
  resolveFocus(true)
  for (const res of await Promise.all([first, second])) {
    assert.equal(res.status, 200)
    assert.deepEqual(res.body, { focused: true })
  }
  const deniedByWindows = call(handler, authenticatedPost())
  await next()
  assert.equal(focusCalls, 2)
  resolveFocus(false)
  const res = await deniedByWindows
  assert.equal(res.status, 503)
  assert.deepEqual(res.body, { focused: false })
})

test('macOS bridge accepts only local authenticated requests and fixed notification types', async () => {
  const calls = []
  const spawnFn = (path, args) => {
    calls.push({ path, args })
    const child = new EventEmitter(); child.stdout = new EventEmitter(); child.kill = () => {}
    process.nextTick(() => child.emit('close', 0))
    return child
  }
  const handler = createMacNotificationHandler({ helper: '/test/Helper.app/Contents/MacOS/bin', available: () => true, spawnFn, registerFn: async () => true })
  assert.equal((await call(handler, request('GET'))).body.available, true)
  assert.equal((await call(handler, request('POST'))).status, 200)
  assert.deepEqual(calls[0].args, ['--title', '小黑 · 需要审批', '--body', '请回到 DSH 查看审批请求。'])
  for (const options of [
    { host: 'evil.example:3080' }, { origin: 'https://evil.example' }, { remote: '192.168.1.3' }, { marker: '' }, { body: '{"kind":"__proto__"}' }
  ]) assert.notEqual((await call(handler, request('POST', options))).status, 200)
  assert.equal(calls.length, 1)
  const locked = createMacNotificationHandler({ connection: () => ({ requestRejection: () => 401 }), available: () => true })
  assert.equal((await call(locked, request('GET'))).status, 403)
  const missing = createMacNotificationHandler({ available: () => false })
  assert.equal((await call(missing, request('POST'))).body.reason, 'helper-unavailable')

  assert.equal((await call(handler, request('POST', { body: '{"kind":"completion","skin":"nezha-gaming"}' }))).status, 200)
  assert.deepEqual(calls.at(-1).args, ['--title', '小黑 · 本轮结束', '--body', '请回到 DSH 查看结果。'])
})
