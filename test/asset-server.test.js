import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createAssetHandler, normalizeVisuals } from '../lib/index.js'

function response() {
  return { status: null, headers: null, body: undefined, writeHead(status, headers = {}) { this.status = status; this.headers = headers; return this }, end(body) { this.body = body; return this } }
}

test('validates theme ids, configured image names and semantic colors', () => {
  const normalized = normalizeVisuals({ themes: [
    { id: 'forest', name: '森林', tagline: ' 月下巡林 ', accent: '#93E7B3', theme: { colorScheme: 'dark', tokens: { '--dsw-alias-bg-base': '#123', '--other': 'red' } }, background: '../secret.png', backgroundAnimated: 'anim.webp', backgroundWindows: 'win.png', heroLogo: '../secret.png', notificationIcon: '../secret.png', character: { working: 'working.png', idle: 'https://elsewhere/x.png' }, gaze: { working: 'gaze.png', unknown: '../bad.png' } },
    { id: '../bad', name: 'bad' }, { id: 'forest', name: 'duplicate' }
  ] })
  assert.equal(normalized.themes.length, 1)
  const skin = normalized.themes[0]
  assert.equal(skin.background, null)
  assert.equal(skin.backgroundWindows, 'win.png')
  assert.equal(skin.backgroundAnimated, 'anim.webp')
  assert.equal(skin.heroLogo, null)
  assert.equal(skin.notificationIcon, null)
  assert.equal(skin.character.working, 'working.png')
  assert.equal(skin.character.idle, null)
  assert.deepEqual(skin.theme.tokens, { '--dsw-alias-bg-base': '#123' })
  assert.equal(skin.tagline, '月下巡林')
  assert.equal(skin.accent, '#93E7B3')
  assert.equal(skin.gaze.working, 'gaze.png')
  assert.equal(skin.gaze.unknown, null)
  assert.equal(normalizeVisuals({ themes: [{ id: 'x', name: 'x', accent: 'red; background:url(x)' }] }).themes[0].accent, null)
  const sanitized = normalizeVisuals({ themes: [{
    id: 'safe-check', name: 'Check',
    idleCameo: '../evil.webp', cardCover: 'cover.webp', compactCrop: '50% 42%',
    cameo: { phase: 'working', mode: 'intermittent', minIntervalMs: 15000, maxIntervalMs: 30000, minDurationMs: 4200, maxDurationMs: 7600 },
    chrome: { baseBg: '#080a11', menuSurface: 'rgba(13, 16, 25, 0.96)', frameBorder: 'red; background:url(x)' },
    gazeLayout: { working: { center: [50, 40], left: [45, 40], right: [55, 40], width: 2, aspect: 1, maxRatio: 0.01, color: '#111' }, idle: { center: [999, 0], left: [1, 1], right: [2, 2] } }
  }, {
    id: 'bad-cameo', name: 'BadCameo',
    cameo: { phase: 'unknown', mode: 'bogus', minIntervalMs: 30000, maxIntervalMs: 15000 }
  }] }).themes
  const checkSkin = sanitized[0]
  assert.equal(checkSkin.idleCameo, null)
  assert.equal(checkSkin.cardCover, 'cover.webp')
  assert.equal(checkSkin.compactCrop, '50% 42%')
  assert.deepEqual(checkSkin.cameo, { phase: 'working', mode: 'intermittent', minIntervalMs: 15000, maxIntervalMs: 30000, minDurationMs: 4200, maxDurationMs: 7600 })
  assert.equal(sanitized[1].cameo, null)
  assert.equal(checkSkin.chrome.baseBg, '#080a11')
  assert.equal(checkSkin.chrome.menuSurface, 'rgba(13, 16, 25, 0.96)')
  assert.equal(checkSkin.chrome.frameBorder, undefined)
  assert.ok(checkSkin.gazeLayout.working)
  assert.equal(checkSkin.gazeLayout.idle, undefined)
  const logoOnly = normalizeVisuals({ themes: [{ id: 'logo-only', name: 'Logo', heroLogo: 'logo.webp' }] }).themes[0]
  assert.equal(logoOnly.heroLogo, 'logo.webp')
  assert.equal(logoOnly.available, true)
  const draft = normalizeVisuals({ themes: [{ id: 'draft', name: 'Draft', available: false, cardCover: 'cover.webp' }] }).themes[0]
  assert.equal(draft.cardCover, 'cover.webp')
  assert.equal(draft.available, false)
})

test('ships and serves the complete 小黑·森林 visual set', async () => {
  const visuals = normalizeVisuals(JSON.parse(await readFile(new URL('../assets/visuals.json', import.meta.url), 'utf8')))
  assert.equal(visuals.themes.length, 6)
  const forest = visuals.themes.find(theme => theme.id === 'xiaohei-forest')
  assert.equal(forest.available, true)
  assert.equal(forest.heroLogo, 'hero-logo.webp')
  assert.equal(forest.notificationIcon, 'notification-heixiu.png')
  assert.equal(forest.theme.colorScheme, 'dark')
  assert.ok(Object.keys(forest.theme.tokens).length >= 30)
  assert.equal(forest.character.working, 'working.webp')
  assert.equal(forest.character.waiting, 'waiting.webp')
  assert.equal(forest.character.idle, 'idle.webp')
  assert.equal(forest.character.unknown, 'unknown.webp')
  assert.equal(forest.gaze.working, 'working-gaze.webp')
  assert.equal(forest.gaze.waiting, 'waiting-gaze.webp')
  assert.equal(forest.gaze.idle, 'idle-gaze.webp')
  assert.equal(forest.gaze.unknown, null)
  assert.ok((await stat(new URL('../assets/xiaohei-forest/background.webp', import.meta.url))).size > 100_000)
  assert.ok((await stat(new URL('../assets/xiaohei-forest/background-win.webp', import.meta.url))).size > 100_000)
  assert.ok((await stat(new URL('../assets/xiaohei-forest/background-animated.webp', import.meta.url))).size > 100_000)
  assert.ok((await stat(new URL('../assets/xiaohei-forest/hero-logo.webp', import.meta.url))).size > 100_000)
  assert.ok((await stat(new URL('../assets/xiaohei-forest/notification-heixiu.png', import.meta.url))).size > 10_000)
  for (const state of ['working', 'waiting', 'idle', 'unknown']) {
    assert.ok((await stat(new URL(`../assets/xiaohei-forest/${state}.webp`, import.meta.url))).size > 10_000)
  }
  for (const state of ['working', 'waiting', 'idle']) {
    assert.ok((await stat(new URL(`../assets/xiaohei-forest/${state}-gaze.webp`, import.meta.url))).size > 10_000)
  }
  assert.equal(visuals.themes.filter(theme => theme.available).length, 3)
  const handler = createAssetHandler()
  const res = response()
  await handler({ method: 'GET', url: '/skin-assets/luoxiaohei/xiaohei-forest/background.webp' }, res)
  assert.equal(res.status, 200)
  assert.equal(res.headers['Content-Type'], 'image/webp')
  const hero = response()
  await handler({ method: 'GET', url: '/skin-assets/luoxiaohei/xiaohei-forest/hero-logo.webp' }, hero)
  assert.equal(hero.status, 200)
  assert.equal(hero.headers['Content-Type'], 'image/webp')
  const win = response()
  await handler({ method: 'GET', url: '/skin-assets/luoxiaohei/xiaohei-forest/background-win.webp' }, win)
  assert.equal(win.status, 200)
  assert.equal(win.headers['Content-Type'], 'image/webp')
  const anim = response()
  await handler({ method: 'GET', url: '/skin-assets/luoxiaohei/xiaohei-forest/background-animated.webp' }, anim)
  assert.equal(anim.status, 200)
  assert.equal(anim.headers['Content-Type'], 'image/webp')
  const notice = response()
  await handler({ method: 'GET', url: '/skin-assets/luoxiaohei/xiaohei-forest/notification-heixiu.png' }, notice)
  assert.equal(notice.status, 200)
  assert.equal(notice.headers['Content-Type'], 'image/png')
  const iconBytes = await readFile(new URL('../assets/xiaohei-forest/notification-heixiu.png', import.meta.url))
  assert.equal(iconBytes.readUInt32BE(16), 512)
  assert.equal(iconBytes.readUInt32BE(20), 512)
  assert.equal(iconBytes[25], 6) // RGBA PNG colour type
  const gaze = response()
  await handler({ method: 'GET', url: '/skin-assets/luoxiaohei/xiaohei-forest/working-gaze.webp' }, gaze)
  assert.equal(gaze.status, 200)
  assert.equal(gaze.headers['Content-Type'], 'image/webp')
})

test('ships and serves the complete 无限·山水 visual set', async () => {
  const visuals = normalizeVisuals(JSON.parse(await readFile(new URL('../assets/visuals.json', import.meta.url), 'utf8')))
  const wuxian = visuals.themes.find(theme => theme.id === 'wuxian-landscape')
  assert.ok(wuxian)
  assert.equal(wuxian.available, true)
  assert.equal(wuxian.accent, '#6ed2dc')
  assert.equal(wuxian.heroLogo, 'hero-logo.webp')
  assert.equal(wuxian.idleCameo, 'idle-cameo.webp')
  assert.equal(wuxian.cameo, null)
  assert.equal(wuxian.cardCover, 'card-cover.webp')
  assert.equal(wuxian.notificationIcon, null)
  assert.equal(wuxian.persona.notifications, undefined)
  assert.equal(wuxian.chrome.idleDot, '#84dac6')
  assert.equal(wuxian.theme.tokens['--dsw-alias-button-info-fill'], '#6ed2dc')
  assert.equal(wuxian.theme.tokens['--dsw-alias-button-info-hover'], '#8be0e8')
  assert.equal(wuxian.compactCrop, '48% 12%')
  assert.equal(wuxian.theme.colorScheme, 'dark')
  assert.ok(Object.keys(wuxian.theme.tokens).length >= 30)
  assert.equal(wuxian.persona.name, '无限')
  assert.equal(wuxian.persona.states.working, '御金')
  assert.equal(wuxian.persona.states.waiting, '候你')
  assert.equal(wuxian.persona.states.idle, '静坐')
  assert.equal(wuxian.persona.states.unknown, '云游')
  assert.ok(wuxian.gazeLayout.working && wuxian.gazeLayout.waiting && wuxian.gazeLayout.idle)
  assert.ok(wuxian.chrome.baseBg && wuxian.chrome.menuSurface)
  for (const file of ['background.webp', 'background-animated.webp', 'hero-logo.webp', 'idle-cameo.webp']) {
    assert.ok((await stat(new URL(`../assets/wuxian-landscape/${file}`, import.meta.url))).size > 100_000, file)
  }
  for (const file of ['working.webp', 'waiting.webp', 'idle.webp', 'unknown.webp', 'working-gaze.webp', 'waiting-gaze.webp', 'idle-gaze.webp', 'card-cover.webp']) {
    assert.ok((await stat(new URL(`../assets/wuxian-landscape/${file}`, import.meta.url))).size > 10_000, file)
  }
  const handler = createAssetHandler()
  for (const [file, mime] of [
    ['background.webp', 'image/webp'],
    ['background-animated.webp', 'image/webp'],
    ['hero-logo.webp', 'image/webp'],
    ['idle-cameo.webp', 'image/webp'],
    ['card-cover.webp', 'image/webp'],
    ['working-gaze.webp', 'image/webp']
  ]) {
    const res = response()
    await handler({ method: 'GET', url: `/skin-assets/luoxiaohei/wuxian-landscape/${file}` }, res)
    assert.equal(res.status, 200, file)
    assert.equal(res.headers['Content-Type'], mime, file)
  }
})

test('ships and serves the complete 哪吒·电竞 visual set', async () => {
  const visuals = normalizeVisuals(JSON.parse(await readFile(new URL('../assets/visuals.json', import.meta.url), 'utf8')))
  const nezha = visuals.themes.find(theme => theme.id === 'nezha-gaming')
  assert.ok(nezha)
  assert.equal(nezha.available, true)
  assert.equal(nezha.accent, '#f06058')
  assert.equal(nezha.heroLogo, 'hero-logo.webp')
  assert.equal(nezha.idleCameo, 'idle-cameo.webp')
  assert.deepEqual(nezha.cameo, {
    phase: 'working',
    mode: 'intermittent',
    minIntervalMs: 15000,
    maxIntervalMs: 30000,
    minDurationMs: 4200,
    maxDurationMs: 7600
  })
  assert.equal(nezha.cardCover, 'card-cover.webp')
  assert.equal(nezha.notificationIcon, null)
  assert.equal(nezha.persona.notifications, undefined)
  assert.equal(nezha.chrome.idleDot, '#5cc4de')
  assert.equal(nezha.theme.tokens['--dsw-alias-button-info-fill'], '#f06058')
  assert.equal(nezha.theme.tokens['--dsw-alias-button-info-hover'], '#ff7870')
  assert.equal(nezha.compactCrop, '44% 62%')
  assert.equal(nezha.theme.colorScheme, 'dark')
  assert.ok(Object.keys(nezha.theme.tokens).length >= 30)
  assert.equal(nezha.persona.name, '哪吒')
  assert.equal(nezha.persona.states.working, '开黑')
  assert.ok(nezha.gazeLayout.working && nezha.gazeLayout.waiting && nezha.gazeLayout.idle)
  assert.ok(nezha.chrome.baseBg && nezha.chrome.menuSurface)
  for (const file of ['background.webp', 'background-animated.webp', 'hero-logo.webp', 'idle-cameo.webp']) {
    assert.ok((await stat(new URL(`../assets/nezha-gaming/${file}`, import.meta.url))).size > 100_000, file)
  }
  for (const file of ['working.webp', 'waiting.webp', 'idle.webp', 'unknown.webp', 'working-gaze.webp', 'waiting-gaze.webp', 'idle-gaze.webp', 'card-cover.webp']) {
    assert.ok((await stat(new URL(`../assets/nezha-gaming/${file}`, import.meta.url))).size > 10_000, file)
  }
  const handler = createAssetHandler()
  for (const [file, mime] of [
    ['background.webp', 'image/webp'],
    ['background-animated.webp', 'image/webp'],
    ['hero-logo.webp', 'image/webp'],
    ['idle-cameo.webp', 'image/webp'],
    ['card-cover.webp', 'image/webp'],
    ['working-gaze.webp', 'image/webp']
  ]) {
    const res = response()
    await handler({ method: 'GET', url: `/skin-assets/luoxiaohei/nezha-gaming/${file}` }, res)
    assert.equal(res.status, 200, file)
    assert.equal(res.headers['Content-Type'], mime, file)
  }
})

test('serves the shared notice icon independently and restricts other files to each theme', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-luoxiaohei-assets-'))
  try {
    await mkdir(join(dir, 'forest'))
    await mkdir(join(dir, 'mountain'))
    await mkdir(join(dir, 'xiaohei-forest'))
    await writeFile(join(dir, 'xiaohei-forest', 'notification-heixiu.png'), 'shared icon')
    await writeFile(join(dir, 'visuals.json'), JSON.stringify({ themes: [
      { id: 'forest', name: '森林', background: 'background.png', heroLogo: 'logo.webp', notificationIcon: 'notice.png', character: { working: 'missing.png' } },
      { id: 'mountain', name: '山水', background: null }
    ] }))
    await writeFile(join(dir, 'forest', 'background.png'), 'image bytes')
    await writeFile(join(dir, 'forest', 'logo.webp'), 'logo bytes')
    await writeFile(join(dir, 'forest', 'notice.png'), 'notification icon')
    await writeFile(join(dir, 'forest', 'private.png'), 'not exposed')
    await writeFile(join(dir, 'mountain', 'background.png'), 'not configured here')
    const handler = createAssetHandler(pathToFileURL(`${dir}/`))
    let res = response(); await handler({ method: 'GET', url: '/skin-assets/luoxiaohei/forest/background.png' }, res)
    assert.equal(res.status, 200); assert.equal(res.headers['Content-Type'], 'image/png'); assert.equal(res.body.toString(), 'image bytes')
    res = response(); await handler({ method: 'HEAD', url: '/skin-assets/luoxiaohei/forest/background.png' }, res)
    assert.equal(res.status, 200); assert.equal(res.body, undefined)
    res = response(); await handler({ method: 'GET', url: '/skin-assets/luoxiaohei/forest/logo.webp' }, res)
    assert.equal(res.status, 200); assert.equal(res.headers['Content-Type'], 'image/webp'); assert.equal(res.body.toString(), 'logo bytes')
    res = response(); await handler({ method: 'GET', url: '/skin-assets/luoxiaohei/forest/notice.png' }, res)
    assert.equal(res.status, 200); assert.equal(res.headers['Content-Type'], 'image/png'); assert.equal(res.body.toString(), 'notification icon')
    res = response()
    await handler({ method: 'GET', url: '/skin-assets/luoxiaohei/xiaohei-forest/notification-heixiu.png' }, res)
    assert.equal(res.status, 200)
    assert.equal(res.body.toString(), 'shared icon')
    for (const path of ['forest/private.png', 'forest/missing.png', 'mountain/background.png', 'forest/../private.png']) {
      res = response(); await handler({ method: 'GET', url: `/skin-assets/luoxiaohei/${path}` }, res)
      assert.equal(res.status, 404)
    }
    res = response(); await handler({ method: 'POST', url: '/skin-assets/luoxiaohei/visuals.json' }, res)
    assert.equal(res.status, 405)
  } finally { await rm(dir, { recursive: true, force: true }) }
})
