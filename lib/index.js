import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import z from '@deepseek-ai/schemastery'
import { createMacNotificationHandler, MAC_NOTIFICATION_ROUTE } from './notification-mac.js'
import { createWindowsFocusHandler, WINDOWS_FOCUS_ROUTE } from './notification-windows.js'
import { createUpdateHandler, UPDATE_ROUTE } from './updates.js'

export const name = 'luoxiaohei-skins'
export const Config = z.object({
  selectedSkin: z.string().default('default').volatile()
    .description('选择的罗小黑系列皮肤；default 为 DSH 原始界面'),
  notificationsEnabled: z.boolean().default(false).volatile().description('启用本机通知'),
  notifyCompletion: z.boolean().default(true).volatile().description('本轮结束提醒'),
  notifyApproval: z.boolean().default(true).volatile().description('审批请求提醒'),
  notifyQuestion: z.boolean().default(true).volatile().description('问题提醒')
})

const PREFIX = '/skin-assets/luoxiaohei'
const ROOT = new URL('../assets/', import.meta.url)
const MIME = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' }
const SAFE_FILE = /^[a-zA-Z0-9][a-zA-Z0-9_-]*\.(?:png|webp|jpe?g)$/i
const SAFE_ID = /^[a-z][a-z0-9-]{0,63}$/
const SAFE_HEX = /^#[0-9a-f]{3,8}$/i
const SAFE_CROP = /^\d{1,3}(?:\.\d+)?%\s+\d{1,3}(?:\.\d+)?%$/
const SAFE_CSS_VALUE = /^(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|linear-gradient\(\s*\d{1,3}deg(?:\s*,\s*(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))(?:\s+\d{1,3}%)?){2,5}\s*\))$/i
const CHROME_KEYS = [
  'baseBg', 'frameBorder', 'selectionBg', 'selectionColor', 'focusRing',
  'menuSurface', 'menuGroupHeader', 'menuIcon',
  'pluginCardBg', 'pluginCardBorder', 'pluginCardHoverBg', 'pluginCardHoverBorder',
  'settingsModalBg', 'settingsModalBorder',
  'whisperBg', 'whisperBorder', 'whisperText', 'whisperIdleBorder', 'whisperWaitingBorder', 'whisperUnknownBorder',
  'auraColor', 'auraSoft', 'captionColor', 'idleDot', 'cardScrim', 'cardAura', 'heroGlow'
]
const WHISPER_KEYS = ['enterWorking', 'resumeWorking', 'waiting', 'waitingToIdle', 'idle', 'unknown']
const CAMEO_PHASES = new Set(['idle', 'working', 'waiting'])
const CAMEO_MODES = new Set(['inactivity', 'intermittent'])

function filename(value) {
  return typeof value === 'string' && SAFE_FILE.test(value) ? value : null
}

function shortText(value, limit = 60) {
  if (typeof value !== 'string') return null
  const text = value.trim().slice(0, limit)
  return text || null
}

function boundedNumber(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null
}

function point(value) {
  if (!Array.isArray(value) || value.length !== 2) return null
  const x = boundedNumber(value[0], 0, 100)
  const y = boundedNumber(value[1], 0, 100)
  return x !== null && y !== null ? [x, y] : null
}

function normalizeGazeEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const center = point(raw.center)
  const left = point(raw.left)
  const right = point(raw.right)
  if (!center || !left || !right) return null
  const width = boundedNumber(raw.width, 0.5, 25)
  const aspect = boundedNumber(raw.aspect, 0.2, 3)
  const maxRatio = boundedNumber(raw.maxRatio, 0.001, 0.08)
  const color = typeof raw.color === 'string' && SAFE_HEX.test(raw.color.trim()) ? raw.color.trim() : null
  return { center, left, right, width, aspect, maxRatio, color }
}

function normalizeGazeLayout(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const out = {}
  for (const phase of ['working', 'waiting', 'idle']) {
    const entry = normalizeGazeEntry(raw[phase])
    if (entry) out[phase] = entry
  }
  return Object.keys(out).length ? out : null
}

function normalizePersona(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const out = {}
  const charName = shortText(raw.name, 20)
  if (charName) out.name = charName
  if (raw.states && typeof raw.states === 'object' && !Array.isArray(raw.states)) {
    const states = {}
    for (const key of ['working', 'waiting', 'idle', 'unknown']) {
      const label = shortText(raw.states[key], 16)
      if (label) states[key] = label
    }
    if (Object.keys(states).length) out.states = states
  }
  if (raw.whispers && typeof raw.whispers === 'object' && !Array.isArray(raw.whispers)) {
    const whispers = {}
    for (const key of WHISPER_KEYS) {
      const line = shortText(raw.whispers[key], 48)
      if (line) whispers[key] = line
    }
    if (Object.keys(whispers).length) out.whispers = whispers
  }
  return Object.keys(out).length ? out : null
}

function normalizeChrome(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const out = {}
  for (const key of CHROME_KEYS) {
    const value = raw[key]
    if (typeof value === 'string' && SAFE_CSS_VALUE.test(value.trim())) out[key] = value.trim()
  }
  return Object.keys(out).length ? out : null
}

function normalizeCameo(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const phase = typeof raw.phase === 'string' && CAMEO_PHASES.has(raw.phase) ? raw.phase : null
  const mode = typeof raw.mode === 'string' && CAMEO_MODES.has(raw.mode) ? raw.mode : null
  if (!phase && !mode) return null
  const out = {
    phase: phase ?? 'idle',
    mode: mode ?? 'inactivity'
  }
  const minIntervalMs = boundedNumber(raw.minIntervalMs, 1_000, 300_000)
  const maxIntervalMs = boundedNumber(raw.maxIntervalMs, 1_000, 300_000)
  if (minIntervalMs !== null && maxIntervalMs !== null && maxIntervalMs >= minIntervalMs) {
    out.minIntervalMs = Math.round(minIntervalMs)
    out.maxIntervalMs = Math.round(maxIntervalMs)
  }
  const minDurationMs = boundedNumber(raw.minDurationMs, 1_000, 60_000)
  const maxDurationMs = boundedNumber(raw.maxDurationMs, 1_000, 60_000)
  if (minDurationMs !== null && maxDurationMs !== null && maxDurationMs >= minDurationMs) {
    out.minDurationMs = Math.round(minDurationMs)
    out.maxDurationMs = Math.round(maxDurationMs)
  }
  return out
}


function normalizeSkin(input) {
  const character = input.character && typeof input.character === 'object' ? input.character : {}
  const rawTheme = input.theme && typeof input.theme === 'object' ? input.theme : null
  const theme = rawTheme && ['light', 'dark'].includes(rawTheme.colorScheme) && rawTheme.tokens && typeof rawTheme.tokens === 'object' && !Array.isArray(rawTheme.tokens)
    ? { colorScheme: rawTheme.colorScheme, tokens: Object.fromEntries(Object.entries(rawTheme.tokens).filter(([key, v]) => /^--dsw-(?:alias|specific)-[a-z0-9-]+$/.test(key) && typeof v === 'string')) }
    : null
  const background = filename(input.background)
  const backgroundAnimated = filename(input.backgroundAnimated)
  const backgroundWindows = filename(input.backgroundWindows)
  const heroLogo = filename(input.heroLogo)
  const idleCameo = filename(input.idleCameo)
  const cameo = normalizeCameo(input.cameo)
  const cardCover = filename(input.cardCover)
  const notificationIcon = filename(input.notificationIcon)
  const characters = Object.fromEntries(['working', 'waiting', 'idle', 'unknown'].map(key => [key, filename(character[key])]))
  const rawGaze = input.gaze && typeof input.gaze === 'object' ? input.gaze : {}
  const gaze = Object.fromEntries(['working', 'waiting', 'idle', 'unknown'].map(key => [key, filename(rawGaze[key])]))
  const gazeLayout = normalizeGazeLayout(input.gazeLayout)
  const persona = normalizePersona(input.persona)
  const chrome = normalizeChrome(input.chrome)
  const compactCrop = typeof input.compactCrop === 'string' && SAFE_CROP.test(input.compactCrop.trim()) ? input.compactCrop.trim() : null
  const tagline = typeof input.tagline === 'string' ? input.tagline.trim().slice(0, 80) : ''
  const accent = typeof input.accent === 'string' && SAFE_HEX.test(input.accent.trim()) ? input.accent.trim() : null
  return {
    id: input.id,
    name: input.name.trim(),
    tagline,
    accent,
    theme,
    background,
    backgroundAnimated,
    backgroundWindows,
    heroLogo,
    idleCameo,
    cameo,
    cardCover,
    notificationIcon,
    compactCrop,
    character: characters,
    gaze,
    gazeLayout,
    persona,
    chrome,
    available: input.available !== false && Boolean(theme || background || backgroundAnimated || backgroundWindows || heroLogo || idleCameo || cardCover || Object.values(characters).some(Boolean) || Object.values(gaze).some(Boolean))
  }
}

export function normalizeVisuals(value) {
  const items = Array.isArray(value?.themes) ? value.themes : []
  const seen = new Set()
  const themes = []
  for (const item of items) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !SAFE_ID.test(item.id) || item.id === 'default' || seen.has(item.id) || typeof item.name !== 'string' || !item.name.trim()) continue
    seen.add(item.id)
    themes.push(normalizeSkin(item))
  }
  return { themes }
}

function loadVisuals(root = ROOT) {
  try {
    return normalizeVisuals(JSON.parse(readFileSync(new URL('visuals.json', root), 'utf8')))
  } catch (error) {
    console.warn('[luoxiaohei-skins] Unable to read visuals.json; using empty visuals.', error.message)
    return normalizeVisuals({})
  }
}

export function createAssetHandler(root = ROOT) {
  const visuals = loadVisuals(root)
  const allowed = new Set(visuals.themes.flatMap(skin => [skin.background, skin.backgroundAnimated, skin.backgroundWindows, skin.heroLogo, skin.idleCameo, skin.cardCover, skin.notificationIcon, ...Object.values(skin.character), ...Object.values(skin.gaze)].filter(Boolean).map(file => `${skin.id}/${file}`)))
  // System notifications share this asset even when the Forest skin is absent.
  allowed.add('xiaohei-forest/notification-heixiu.png')
  return async function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname
    if (pathname === `${PREFIX}/visuals.json`) {
      const bytes = Buffer.from(JSON.stringify(visuals))
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': bytes.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      res.end(req.method === 'HEAD' ? undefined : bytes)
      return
    }
    const path = pathname.startsWith(`${PREFIX}/`) ? pathname.slice(PREFIX.length + 1) : ''
    const [id, name, ...rest] = path.split('/')
    if (!SAFE_ID.test(id) || !SAFE_FILE.test(name ?? '') || rest.length || !allowed.has(path)) {
      res.writeHead(404).end()
      return
    }
    try {
      const bytes = await readFile(new URL(`${id}/${name}`, root))
      const extension = name.slice(name.lastIndexOf('.')).toLowerCase()
      res.writeHead(200, { 'Content-Type': MIME[extension], 'Content-Length': bytes.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      res.end(req.method === 'HEAD' ? undefined : bytes)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      res.writeHead(404).end()
    }
  }
}

export function apply(ctx) {
  const connection = () => {
    try { return ctx.get?.('connection') } catch { return undefined }
  }
  ctx.inject(['webServer'], webCtx => {
    webCtx.effect(() => {
      const handler = createAssetHandler()
      return webCtx.webServer.register({ kind: 'prefix', path: PREFIX, handler })
    }, 'luoxiaohei-skins: local presentation assets')
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact', path: UPDATE_ROUTE, handler: createUpdateHandler()
    }), 'luoxiaohei-skins: update check')
    if (typeof process.versions.electron !== 'string') return
    if (process.platform === 'darwin') {
      webCtx.effect(() => webCtx.webServer.register({
        kind: 'exact', path: MAC_NOTIFICATION_ROUTE,
        handler: createMacNotificationHandler({ connection })
      }), 'luoxiaohei-skins: macOS notification bridge')
    }
    if (process.platform === 'win32') {
      webCtx.effect(() => webCtx.webServer.register({
        kind: 'exact', path: WINDOWS_FOCUS_ROUTE,
        handler: createWindowsFocusHandler({ connection })
      }), 'luoxiaohei-skins: Windows notification focus')
    }
  })
}
