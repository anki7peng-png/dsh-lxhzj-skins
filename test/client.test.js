import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { normalizeVisuals } from '../lib/index.js'

const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')

async function mount(themes, initial = 'default', { logoSlot = true, settingsSlot = true, existingLogo, rejectLogo = false, windows = false, hostPreference = 'system' } = {}) {
  const attrs = new Map(), effects = [], subscribers = new Set(), styles = [], components = {}, registrations = {}
  const logoName = 'conversation.hero.brand.mark', logoEntries = [], logoWaiters = new Set(), settingsWaiters = new Set(), warnings = []
  let logoDeclared = logoSlot, settingsDeclared = settingsSlot
  let plugin, preference = hostPreference, formState = { status: 'ready', writable: true, value: { selectedSkin: initial } }
  const overrides = new Map()
  const elements = [], paletteObservers = new Set()
  const body = {
    hasAttribute: key => attrs.has(key), getAttribute: key => attrs.get(key) ?? null,
    setAttribute: (key, value) => attrs.set(key, value), removeAttribute: key => attrs.delete(key),
    toggleAttribute(key, on) { if (on) attrs.set(key, ''); else attrs.delete(key) },
    style: {}, append(element) { elements.push(element) }
  }
  body.toggleAttribute('data-ds-dark-theme', preference === 'dark')
  class MutationObserver {
    constructor(fn) { this.fn = fn }
    observe() { paletteObservers.add(this.fn) }
    disconnect() { paletteObservers.delete(this.fn) }
  }
  function createElement(type) {
    return Object.assign(new EventTarget(), {
      tagName: type.toUpperCase(), className: '', style: {}, setAttribute() {}, append() {}, remove() { this.removed = true }
    })
  }
  const React = {
    useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
    useRef: value => ({ current: value }),
    useEffect: () => {},
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children })
  }
  const form = {
    getSnapshot: () => formState,
    subscribe(listener) { subscribers.add(listener); return () => subscribers.delete(listener) },
    async set(field, value) { formState = { ...formState, value: { ...formState.value, [field]: value } }; for (const listener of subscribers) listener(); return true }
  }
  const electLogo = () => {
    const winner = [...logoEntries].sort((a, b) => (a.options.priority ?? 0) - (b.options.priority ?? 0))[0]
    if (winner) components[logoName] = winner.component
    else delete components[logoName]
  }
  const slots = {
    inject(slot, fn) {
      if (slot === 'settings.section') {
        let active
        const waiter = { sync() {
          if (settingsDeclared && !active) active = fn()
          if (!settingsDeclared && active) { active(); active = undefined }
        } }
        settingsWaiters.add(waiter)
        waiter.sync()
        return () => { settingsWaiters.delete(waiter); active?.(); active = undefined }
      }
      if (slot !== logoName) return fn()
      let active
      const waiter = {
        sync() {
          if (logoDeclared && !active) active = fn()
          if (!logoDeclared && active) { active(); active = undefined }
        }
      }
      logoWaiters.add(waiter)
      waiter.sync()
      return () => { logoWaiters.delete(waiter); active?.(); active = undefined }
    },
    entries(slot) { return slot === logoName ? logoEntries : [] },
    register(options, value) {
      if (options.name === logoName) {
        if (!logoDeclared) throw new Error('logo slot is not declared')
        if (rejectLogo && value !== existingLogo) throw new Error('logo registration rejected')
        if ('id' in options || 'order' in options) throw new Error('single slot cannot use id or order')
        const priority = options.priority ?? 0
        if (logoEntries.some(entry => (entry.options.priority ?? 0) === priority)) throw new Error('duplicate priority')
        const entry = { options, component: value }
        logoEntries.push(entry)
        electLogo()
        return () => {
          const index = logoEntries.indexOf(entry)
          if (index >= 0) logoEntries.splice(index, 1)
          electLogo()
        }
      }
      components[options.name] = value
      registrations[options.name] = options
      return () => { if (components[options.name] === value) { delete components[options.name]; delete registrations[options.name] } }
    }
  }
  if (existingLogo) slots.register({ name: logoName }, existingLogo)
  const ctx = {
    slots,
    configForms: { get() { return form }, whileServed(_ids, fn) { return fn() } },
    effect(fn) { effects.push(fn()) },
    theme: {
      getTheme: () => ({ preference, active: { colorScheme: preference === 'dark' ? 'dark' : 'light' } }),
      setTheme(id) { preference = id },
      overrideTokens(source, tokens) { overrides.set(source, tokens); return () => overrides.delete(source) }
    }
  }
  const sandbox = { window: { __ModuleLoader__: { load(value) { plugin = value.factory(() => React) } } }, navigator: windows ? { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32' } : { userAgent: 'Macintosh', platform: 'MacIntel' }, document: { body, head: { append(value) { styles.push(value) } }, createElement }, MutationObserver, fetch: async () => ({ ok: true, json: async () => ({ themes }) }), AbortController, console: { ...console, warn: (...args) => warnings.push(args) } }
  vm.runInNewContext(source, sandbox)
  plugin.apply(ctx)
  await new Promise(resolve => setImmediate(resolve))
  return {
    components, registrations, attrs, styles, form, overrides, logoEntries, warnings, body, elements,
    setLogoSlot(value) {
      logoDeclared = value
      for (const waiter of [...logoWaiters]) waiter.sync()
      if (!value) { logoEntries.splice(0); electLogo() }
    },
    setSettingsSlot(value) {
      settingsDeclared = value
      for (const waiter of [...settingsWaiters]) waiter.sync()
    },
    get preference() { return preference },
    setPreference(value) {
      preference = value
      body.toggleAttribute('data-ds-dark-theme', value === 'dark')
      for (const observer of paletteObservers) observer()
    },
    dispose() { for (const effect of effects.reverse()) effect?.() }
  }
}

const forest = { id: 'forest', name: '森林', available: true, background: 'forest.png', backgroundAnimated: 'background-animated.webp', backgroundWindows: 'forest-win.png', theme: null, character: { working: 'work.png', waiting: 'wait.png', idle: 'idle.png', unknown: null }, gaze: { working: 'work-gaze.png', waiting: 'wait-gaze.png', idle: 'idle-gaze.png', unknown: null } }
const mountain = { id: 'mountain', name: '山水', available: true, background: 'mountain.png', theme: { colorScheme: 'dark', tokens: { '--dsw-alias-bg-base': 'transparent' } }, character: {} }
const future = { id: 'future', name: '待制作', available: false, background: null, theme: null, character: {} }
const forestLogo = { ...forest, heroLogo: 'forest-logo.webp' }
const mountainLogo = { ...mountain, heroLogo: 'mountain-logo.png' }
function bundleConfig(instance) {
  const page = instance.components['plugins.bundle.config']()
  return page.type(page.props)
}
const buttons = instance => bundleConfig(instance).children[5].children
const countPupils = node => Array.isArray(node)
  ? node.reduce((sum, child) => sum + countPupils(child), 0)
  : (node?.props?.className?.includes('luoxiaohei-pupil') ? 1 : 0) + (node?.children ?? []).reduce((sum, child) => sum + countPupils(child), 0)
const imageOf = node => { const walk = value => { if (!value) return null; if (value.type === 'img') return value.props; for (const child of value.children ?? []) { const found = walk(child); if (found) return found } return null }; return walk(node) }
const imagesOf = node => { const out = []; const walk = value => { if (!value) return; if (Array.isArray(value)) { for (const child of value) walk(child); return } if (value.type === 'img') out.push(value.props); for (const child of value.children ?? []) walk(child) }; walk(node); return out }

test('registers the shared skin and notification page in DSH settings', async () => {
  const instance = await mount([forest, mountain])
  const entry = instance.registrations['settings.section']
  assert.equal(entry.id, 'luoxiaohei-skins')
  assert.equal(entry.order, 25)
  assert.equal(entry.label(), '罗小黑皮肤与管理')
  assert.equal(instance.components['settings.section'], instance.components['plugins.bundle.config']().type)
  const settings = () => instance.components['settings.section']()
  assert.equal(settings().children[6].children[0].children[0], '通知管理')
  settings().children[5].children[1].props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(instance.form.getSnapshot().value.selectedSkin, 'forest')
  assert.equal(buttons(instance)[1].props['aria-checked'], true)
  instance.dispose()
  assert.equal(instance.components['settings.section'], undefined)
})

test('links to GitHub after notification settings and reuses the README badge only on the settings page', async () => {
  const instance = await mount([forest], 'forest')
  const page = instance.components['settings.section']()
  const footer = page.children.at(-1)
  assert.equal(page.children.at(-2).children[0].children[0], '通知管理')
  assert.equal(footer.type, 'footer')
  const [link, copy] = footer.children
  assert.equal(link.type, 'a')
  assert.equal(link.props.href, 'https://github.com/anki7peng-png/dsh-lxhzj-skins')
  assert.equal(link.props.target, '_blank')
  assert.equal(link.props.rel, 'noopener noreferrer')
  const badge = new URL(imageOf(link).src, 'https://example.test/dsh/')
  assert.equal(badge.pathname, '/dsh/api/plugin-manager/detail-file')
  assert.equal(badge.searchParams.get('bundle'), 'dsh-luoxiaohei-skins')
  assert.equal(badge.searchParams.get('document'), 'README.md')
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8')
  assert.ok(readme.includes(`](${badge.searchParams.get('path')})](${link.props.href})`))
  assert.ok(readme.includes(copy.children[0]))
  assert.equal(bundleConfig(instance).children.some(child => child?.type === 'footer'), false)
  instance.dispose()
})

test('shows one full-body cover in theme cards instead of four state thumbnails', async () => {
  const instance = await mount([forest], 'forest')
  const cards = buttons(instance)
  assert.equal(imagesOf(cards[0]).length, 0)
  const covers = imagesOf(cards[1])
  assert.equal(covers.length, 1)
  assert.equal(covers[0].src, '/skin-assets/luoxiaohei/forest/idle.png')
  assert.equal(covers[0].alt, '森林')
  assert.equal(covers[0].loading, 'lazy')
  assert.match(cards[1].props.style.background, /forest\.png/)
  assert.equal(cards[1].props.style.backgroundSize, 'cover')
  assert.equal(cards[1].props.style.aspectRatio, '277 / 120')
  assert.equal(cards[1].props.style.minHeight, '108px')
  assert.equal(cards[1].props.style.maxHeight, '150px')
  instance.dispose()
})

test('keeps existing controls usable until the settings slot becomes available', async () => {
  const instance = await mount([forest], 'default', { settingsSlot: false })
  assert.equal(instance.components['settings.section'], undefined)
  buttons(instance)[1].props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(instance.form.getSnapshot().value.selectedSkin, 'forest')
  instance.setSettingsSlot(true)
  assert.equal(instance.components['settings.section']().children[5].children[1].props['aria-checked'], true)
  instance.setSettingsSlot(false)
  assert.equal(instance.components['settings.section'], undefined)
  instance.dispose()
  instance.setSettingsSlot(true)
  assert.equal(instance.components['settings.section'], undefined)
})

test('selects independent skins through the DSH form and restores the default', async () => {
  const instance = await mount([forest, mountain, future])
  assert.equal(buttons(instance).length, 4)
  assert.equal(buttons(instance)[3].props.disabled, true)
  buttons(instance)[1].props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(instance.form.getSnapshot().value.selectedSkin, 'forest')
  assert.equal(instance.attrs.get('data-dsh-luoxiaohei-skin'), 'forest')
  assert.match(instance.styles[0].textContent, /luoxiaohei-wallpaper/)
  assert.match(instance.styles[0].textContent, /data-dsh-luoxiaohei-platform/)
  assert.match(instance.styles[0].textContent, /role="menu"\]\[data-menu-material="translucent"\]/)
  assert.match(instance.styles[0].textContent, /--dsw-menu-surface-fill: rgba\(9, 21, 15, 0\.96\)/)
  assert.match(instance.styles[0].textContent, /--dsw-alias-menu-icon: #dbe9dd/)
  assert.match(instance.styles[0].textContent, /li\[data-plugin-item\],/)
  assert.match(instance.styles[0].textContent, /li\[data-plugin-package\]/)
  assert.match(instance.styles[0].textContent, /data-shortcut-modal="settings"/)
  assert.match(instance.styles[0].textContent, /filter: saturate\(0\.78\) contrast\(1\.02\)/)
  assert.doesNotMatch(instance.styles[0].textContent, /--dsw-menu-surface-fill: var\(--dsw-specific-menu/)
  assert.match(instance.styles[0].textContent, /luoxiaohei-whisper/)
  assert.match(instance.styles[0].textContent, /translateY\(-1px\)/)
  buttons(instance)[2].props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(instance.styles[0].removed, true)
  assert.equal(instance.attrs.get('data-dsh-luoxiaohei-skin'), 'mountain')
  assert.equal(instance.preference, 'system')
  assert.equal(instance.attrs.has('data-ds-dark-theme'), true)
  assert.equal(instance.overrides.has('luoxiaohei-skins:mountain'), true)
  const pair = instance.overrides.get('luoxiaohei-skins:mountain')['--dsw-alias-bg-base']
  assert.equal(pair.light, 'transparent')
  assert.equal(pair.dark, 'transparent')
  buttons(instance)[0].props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(instance.attrs.has('data-dsh-luoxiaohei-skin'), false)
  assert.equal(instance.preference, 'system')
  assert.equal(instance.attrs.has('data-ds-dark-theme'), false)
  instance.dispose()
})

test('uses each selected skin logo and restores the previous occupant on switch or unload', async () => {
  const previous = () => 'existing logo'
  const instance = await mount([forestLogo, mountainLogo], 'forest', { existingLogo: previous })
  const logo = () => instance.components['conversation.hero.brand.mark']
  let image = logo()({ size: 40, className: 'host-mark' })
  assert.equal(image.type, 'img')
  assert.equal(image.props.src, '/skin-assets/luoxiaohei/forest/forest-logo.webp')
  assert.equal(image.props.width, 40)
  assert.equal(image.props.height, 40)
  assert.equal(image.props.className, 'host-mark')
  assert.equal(image.props.alt, '')
  assert.match(instance.styles[0].textContent, /\*:has\(> \* > \[data-slot="conversation\.hero\.brand\.mark"\] img\[src\*="\/skin-assets\/luoxiaohei\/"\]\)/)
  assert.match(instance.styles[0].textContent, /\*:has\(> \[data-slot="conversation\.hero\.brand\.mark"\] img\[src\*="\/skin-assets\/luoxiaohei\/"\]\)/)
  assert.doesNotMatch(instance.styles[0].textContent, /_headline|_fishHitbox/)
  assert.match(instance.styles[0].textContent, /flex-direction: column/)
  assert.match(instance.styles[0].textContent, /aspect-ratio: 5 \/ 3/)
  assert.deepEqual(instance.logoEntries.map(entry => entry.options.priority ?? 0).sort(), [-1, 0])
  buttons(instance)[2].props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  image = logo()({ size: 34 })
  assert.equal(image.props.src, '/skin-assets/luoxiaohei/mountain/mountain-logo.png')
  buttons(instance)[0].props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(logo(), previous)
  buttons(instance)[1].props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(logo()({}).props.src, '/skin-assets/luoxiaohei/forest/forest-logo.webp')
  instance.dispose()
  assert.equal(logo(), previous)
})

test('waits for the logo slot and cancels pending registration when the skin changes or unloads', async () => {
  const instance = await mount([forestLogo, mountain], 'forest', { logoSlot: false })
  const logo = () => instance.components['conversation.hero.brand.mark']
  assert.equal(logo(), undefined)
  buttons(instance)[2].props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  instance.setLogoSlot(true)
  assert.equal(logo(), undefined)
  buttons(instance)[1].props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(logo()({}).props.src, '/skin-assets/luoxiaohei/forest/forest-logo.webp')
  instance.setLogoSlot(false)
  assert.equal(logo(), undefined)
  instance.dispose()
  instance.setLogoSlot(true)
  assert.equal(logo(), undefined)
})

test('keeps the skin usable if logo registration fails', async () => {
  const instance = await mount([forestLogo], 'forest', { rejectLogo: true })
  assert.equal(instance.attrs.get('data-dsh-luoxiaohei-skin'), 'forest')
  assert.equal(instance.components['conversation.hero.brand.mark'], undefined)
  assert.equal(instance.warnings.length, 1)
  instance.dispose()
})

test('keeps the previous logo when no artwork is configured or an image fails to load', async () => {
  const previous = () => 'existing logo'
  const empty = await mount([forest], 'forest', { existingLogo: previous })
  assert.equal(empty.components['conversation.hero.brand.mark'], previous)
  assert.equal(empty.logoEntries.length, 1)
  empty.dispose()

  const broken = await mount([forestLogo], 'forest', { existingLogo: previous })
  const image = broken.components['conversation.hero.brand.mark']({})
  image.props.onError()
  assert.equal(broken.components['conversation.hero.brand.mark'], previous)
  assert.equal(broken.logoEntries.length, 1)
  assert.equal(broken.attrs.get('data-dsh-luoxiaohei-skin'), 'forest')
  broken.dispose()
})

test('does not append a version marker to the Windows character label', async () => {
  const instance = await mount([forest], 'forest', { windows: true })
  const render = instance.components['conversation.composer.dock']({ sessionId: 'one', useSessionStatus: select => select(new Map([['one', { running: false }]])) })
  assert.equal(render.props.title, '小黑 · 小憩')
  assert.equal(render.props['aria-label'], '小黑：小憩')
  instance.dispose()
})

test('maps the active session status to the selected skin character', async () => {
  const instance = await mount([forest], 'forest')
  const render = status => instance.components['conversation.composer.dock']({ sessionId: 'one', useSessionStatus: select => select(new Map([['one', status]])) })
    assert.equal(render({ running: true }).props['data-luoxiaohei-state'], 'working')
  assert.equal(imageOf(render({ running: true })).src, '/skin-assets/luoxiaohei/forest/work-gaze.png')
  assert.equal(render({ running: true, pendingInteraction: { kind: 'approval' } }).props['data-luoxiaohei-state'], 'waiting')
  assert.equal(imageOf(render({ running: true, pendingInteraction: { kind: 'approval' } })).src, '/skin-assets/luoxiaohei/forest/wait-gaze.png')
  assert.equal(imageOf(render({ running: false })).src, '/skin-assets/luoxiaohei/forest/idle-gaze.png')
  assert.equal(render(undefined), null)
  const full = render({ running: true })
  assert.equal(countPupils(full), 2)
  instance.dispose()
  assert.equal(instance.attrs.has('data-dsh-luoxiaohei-skin'), false)
  assert.equal(instance.styles[0].removed, true)
})


test('renders a hidden idle cameo image only when the active skin has a hero logo', async () => {
  const withLogo = await mount([forestLogo], 'forest')
  const renderLogo = status => withLogo.components['conversation.composer.dock']({ sessionId: 'one', useSessionStatus: select => select(new Map([['one', status]])) })
  const idle = renderLogo({ running: false })
  const cameo = idle.children.find(child => child?.props?.className === 'luoxiaohei-cameo')
  assert.ok(cameo)
  assert.equal(cameo.props.src, '/skin-assets/luoxiaohei/forest/forest-logo.webp')
  assert.equal(cameo.props.alt, '')
  assert.match(withLogo.styles[0].textContent, /data-luoxiaohei-cameo/)
  assert.match(withLogo.styles[0].textContent, /luoxiaohei-cameo/)
  withLogo.dispose()

  const plain = await mount([forest], 'forest')
  const idlePlain = plain.components['conversation.composer.dock']({ sessionId: 'one', useSessionStatus: select => select(new Map([['one', { running: false }]])) })
  assert.equal(idlePlain.children.some(child => child?.props?.className === 'luoxiaohei-cameo'), false)
  plain.dispose()
})

test('preserves the host preference across reload, host updates and returning to default', async () => {
  for (const hostPreference of ['light', 'dark', 'system']) {
    const first = await mount([mountain], 'mountain', { hostPreference })
    const savedPreference = first.preference
    first.dispose()
    const restored = await mount([mountain], 'mountain', { hostPreference: savedPreference })
    await restored.form.set('selectedSkin', 'default')
    assert.equal(restored.preference, hostPreference)
    assert.equal(restored.attrs.has('data-ds-dark-theme'), hostPreference === 'dark')
    await restored.form.set('selectedSkin', 'mountain')
    restored.setPreference('light')
    assert.equal(restored.attrs.has('data-ds-dark-theme'), true)
    restored.dispose()
    assert.equal(restored.preference, 'light')
    assert.equal(restored.attrs.has('data-ds-dark-theme'), false)
    assert.equal(restored.overrides.size, 0)
  }
})

test('applies the active skin surfaces to DSH file cards even with the host set to light', async () => {
  const { themes } = normalizeVisuals(JSON.parse(await readFile(new URL('../assets/visuals.json', import.meta.url), 'utf8')))
  const forest = themes.find(skin => skin.id === 'xiaohei-forest')
  const wuxian = themes.find(skin => skin.id === 'wuxian-landscape')
  const nezha = themes.find(skin => skin.id === 'nezha-gaming')
  const tileOverride = '#242536'
  const second = { ...nezha, theme: { ...nezha.theme, tokens: { ...nezha.theme.tokens, '--dsw-alias-card-tile-fill': tileOverride } } }
  for (const windows of [false, true]) {
    const instance = await mount([forest, wuxian, second], forest.id, { windows, hostPreference: 'light' })
    const check = (skin, tile) => {
      const overrides = instance.overrides.get(`luoxiaohei-skins:${skin.id}`)
      assert.ok(overrides)
      for (const [name, value] of [
        ['fill', skin.theme.tokens['--dsw-alias-bg-layer-1']],
        ['fill-hover', skin.theme.tokens['--dsw-alias-interactive-bg-hover-solid']],
        ['tile-fill', tile]
      ]) {
        assert.ok(value)
        assert.equal(overrides[`--dsw-alias-card-${name}`]?.light, value)
        assert.equal(overrides[`--dsw-alias-card-${name}`]?.dark, value)
      }
    }
    check(forest, forest.theme.tokens['--dsw-alias-bg-layer-3'])
    await instance.form.set('selectedSkin', wuxian.id)
    assert.equal(instance.overrides.size, 1)
    check(wuxian, wuxian.theme.tokens['--dsw-alias-bg-layer-3'])
    await instance.form.set('selectedSkin', second.id)
    assert.equal(instance.overrides.size, 1)
    check(second, tileOverride)
    await instance.form.set('selectedSkin', 'default')
    assert.equal(instance.overrides.size, 0)
    assert.equal(instance.preference, 'light')
    instance.dispose()
  }
})

test('a failed wallpaper can only remove its own image after switching skins', async () => {
  const instance = await mount([forest, { ...forest, id: 'second' }], 'forest')
  instance.body.style.backgroundImage = 'url("host.png")'
  const first = instance.elements.at(-1)
  await instance.form.set('selectedSkin', 'second')
  const second = instance.elements.at(-1)
  first.dispatchEvent(new Event('error'))
  assert.equal(second.removed, undefined)
  second.dispatchEvent(new Event('error'))
  assert.equal(second.removed, true)
  assert.match(instance.styles.at(-1).textContent, /body\[data-dsh-luoxiaohei-skin="second"\]:not\(:has\(> \.luoxiaohei-wallpaper\)\).*second\/forest\.png/)
  await instance.form.set('selectedSkin', 'forest')
  const last = instance.elements.at(-1)
  await instance.form.set('selectedSkin', 'default')
  last.dispatchEvent(new Event('error'))
  assert.equal(instance.body.style.backgroundImage, 'url("host.png")')
  instance.dispose()
})

test('keeps a draft with a cover visible and disabled even when its id was saved', async () => {
  const instance = await mount([forest, { ...future, cardCover: 'preview.webp' }], 'future')
  assert.equal(buttons(instance)[0].props['aria-checked'], true)
  const draft = buttons(instance)[2]
  assert.equal(draft.props.disabled, true)
  assert.equal(draft.props['aria-checked'], false)
  assert.match(draft.props['aria-label'], /素材待制作/)
  await instance.form.set('selectedSkin', 'forest')
  draft.props.onClick()
  assert.equal(instance.form.getSnapshot().value.selectedSkin, 'forest')
  instance.dispose()
})

test('renders a compact waiting avatar only when the composer is taken over', async () => {
  const instance = await mount([forest], 'forest')
  const compact = instance.components['conversation.session.header.actions']
  const withStatus = status => {
    const wrapper = compact({ sessionId: 'one', useSessionStatus: select => select(new Map([['one', status]])) })
    return wrapper.type(wrapper.props)
  }
  assert.equal(withStatus({ running: true }), null)
  const waiting = withStatus({ running: true, pendingInteraction: { kind: 'question' } })
  assert.match(waiting.props.className, /luoxiaohei-character--compact/)
  assert.equal(waiting.props['data-luoxiaohei-state'], 'waiting')
  const image = imageOf(waiting)
  assert.equal(image.src, '/skin-assets/luoxiaohei/forest/wait.png')
  assert.equal(countPupils(waiting), 0)
  instance.dispose()
})

test('supports per-skin persona labels, cardCover, idleCameo, per-phase gazeLayout, compactCrop, and custom chrome', async () => {
  const nezha = {
    id: 'nezha-gaming',
    name: '哪吒·电竞',
    tagline: '深夜开黑 · 豆袋与红手柄',
    accent: '#f06058',
    available: true,
    background: 'background.webp',
    backgroundAnimated: 'background-animated.webp',
    heroLogo: 'hero-logo.webp',
    idleCameo: 'idle-cameo.webp',
    cardCover: 'card-cover.webp',
    compactCrop: '50% 42%',
    theme: null,
    character: { working: 'working.webp', waiting: 'waiting.webp', idle: 'idle.webp', unknown: 'unknown.webp' },
    gaze: { working: 'working-gaze.webp', waiting: 'waiting-gaze.webp', idle: 'idle-gaze.webp', unknown: null },
    gazeLayout: {
      working: { center: [59.18, 39.38], left: [55.63, 39.35], right: [62.73, 39.41], width: 1.85, aspect: 0.92, maxRatio: 0.0055, color: '#201b1a' }
    },
    persona: { name: '哪吒', states: { working: '开黑', waiting: '等你', idle: '摸鱼', unknown: '掉线' } },
    chrome: { baseBg: '#080a11', menuSurface: 'rgba(13, 16, 25, 0.96)', cardScrim: 'rgba(8, 10, 16, 0.50)' }
  }
  const instance = await mount([forest, nezha], 'nezha-gaming')
  // Card cover uses cardCover instead of idle
  const cards = buttons(instance)
  assert.equal(imagesOf(cards[2])[0].src, '/skin-assets/luoxiaohei/nezha-gaming/card-cover.webp')
  assert.match(cards[2].props.style.background, /rgba\(8, 10, 16, 0\.50\)/)
  // Custom chrome applied in style
  assert.match(instance.styles[0].textContent, /background-color: #080a11/)
  assert.match(instance.styles[0].textContent, /--dsw-menu-surface-fill: rgba\(13, 16, 25, 0\.96\)/)
  // Working state uses custom persona label, per-phase gazeLayout coordinates, and separate idleCameo
  const dock = status => instance.components['conversation.composer.dock']({ sessionId: 's', useSessionStatus: select => select(new Map([['s', status]])) })
  const working = dock({ running: true })
  assert.equal(working.props.title, '哪吒 · 开黑')
  assert.equal(working.props['aria-label'], '哪吒：开黑')
  const face = working.children[0]
  const pupils = face.children[1]
  assert.equal(pupils[0].props.style.left, '55.63%')
  assert.equal(pupils[0].props.style.top, '39.35%')
  assert.equal(pupils[1].props.style.left, '62.73%')
  const cameo = working.children.find(child => child?.props?.className === 'luoxiaohei-cameo')
  assert.equal(cameo.props.src, '/skin-assets/luoxiaohei/nezha-gaming/idle-cameo.webp')
  // Compact waiting avatar applies compactCrop
  const compactWrapper = instance.components['conversation.session.header.actions']({ sessionId: 's', useSessionStatus: select => select(new Map([['s', { running: true, pendingInteraction: { kind: 'question' } }]])) })
  const compactWaiting = compactWrapper.type(compactWrapper.props)
  assert.equal(imageOf(compactWaiting).style.objectPosition, '50% 42%')
  assert.equal(compactWaiting.props.title, '哪吒 · 等你')
  instance.dispose()
})
