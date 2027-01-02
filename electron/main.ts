import {
  app,
  BrowserWindow,
  ClipboardItem,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  screen,
  shell,
  Tray
} from 'electron'
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import type {
  AppSnapshot,
  AutoBackupStatus,
  BattleMode,
  BucketDimension,
  ChartMode,
  Diagnostics,
  DisplayInfo,
  ExportResult,
  ImportResult,
  KlineBucket,
  LoginResult,
  Match,
  MatchQuery,
  MemoryOptimizeReason,
  MemoryOptimizeResult,
  MemoryStatus,
  NetworkTestResult,
  OpponentLeagueCharacter,
  OpponentLeagueInfo,
  Player,
  PlayerInput,
  PlayerPlayData,
  PlayerPlayDataResult,
  ProxyStatus,
  RatingKind,
  RatingPoint,
  RatingQuery,
  ReportFilter,
  ShareImageResult,
  SyncResult,
  SyncStartResult,
  SyncStatus
} from '../shared/types'
import {
  isBucketDimension,
  isKlineBucket,
  validateReportFilter
} from '../shared/report'
import {
  parseRecentTargets,
  RECENT_TARGETS_SETTING_KEY,
  rememberRecentTarget
} from '../shared/recentTargets'
import { proWindowSizeForPreset } from '../shared/proLayout'
import {
  MAX_SHARE_IMAGE_BYTES,
  isPngBytes,
  normalizeShareFilename
} from '../shared/shareImage'
import {
  AUTO_LAUNCH_SETTING_KEY,
  CLOSE_TO_TRAY_SETTING_KEY,
  GAME_AUTOMATION_SETTING_KEYS,
  buildAutoLaunchOptions,
  parseBooleanSetting,
  parseGameAutomationConfig,
  shouldHideChartForGameTransition,
  shouldHideOnClose,
  shouldKeepRunningInTray,
  shouldShowChartForGameTransition,
  shouldStartHidden
} from '../shared/systemSettings'
import {
  parseProxyConfig,
  proxyConfigEquals,
  type AppProxyConfig,
  DEFAULT_PROXY_CONFIG
} from '../shared/proxySettings'
import {
  IDLE_MEMORY_COOLDOWN_MS,
  IDLE_MEMORY_IDLE_THRESHOLD_SECONDS,
  IDLE_MEMORY_SETTING_KEY,
  MEMORY_LAST_OPTIMIZE_SETTING_KEY,
  UI_ZOOM_MAX,
  UI_ZOOM_MIN,
  UI_ZOOM_SETTING_KEY,
  clampUiZoom,
  displayRectsEqual,
  fitBoundsToWorkArea,
  parseIdleMemoryEnabled,
  parseUiZoom,
  resolveDisplayWindowBounds,
  stepUiZoom
} from '../shared/displaySettings'
import { GameProcessMonitor, createTasklistDetector } from './game-process'
import { IdleMemoryScheduler } from './idle-memory'
import { applyAppProxy, testBucklerConnection } from './network'
import { TRAY_ICON_DATA_URL } from './trayIcon'
import {
  ANTI_TILT_SETTING_KEYS,
  AntiTiltDetector,
  buildAntiTiltHtml,
  buildAntiTiltMessage,
  parseAntiTiltConfig
} from './anti-tilt'
import type { Db } from './db/migrate'
import { openDatabase } from './db/migrate'
import schema from './db/schema.sql?raw'
import { Repository } from './db/repository'
import {
  closeActiveLogin,
  hasSavedSession,
  loginWithChrome,
  profileUrl,
  type LoginOptions
} from './collector/auth'
import { ElectronBucklerSource } from './collector/electron-fetcher'
import { SyncService } from './collector/sync-service'
import { TtlCache } from './ttl-cache'
import { RealtimeHub } from './server/realtime-hub'
import { OverlayServer } from './server/overlay-server'
import {
  checkForUpdates,
  downloadAndInstallUpdate,
  getCachedUpdateResult,
  onUpdateProgress
} from './updater'

const OVERLAY_PORT = 8765
const SYNC_INTERVAL_MS = 20_000
const MINI_SIZE = { width: 440, height: 340 }
const PRO_SIZE = { width: 960, height: 660 }
const MAIN_DEFAULT_SIZE = { width: 1080, height: 720 }
const SETTINGS_DEFAULT_SIZE = { width: 1080, height: 760 }
const MAIN_MIN_SIZE = { width: 920, height: 620 }
const CHART_MIN_SIZE = { width: 360, height: 300 }
const SETTINGS_MIN_SIZE = { width: 760, height: 560 }
const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000
const AUTO_BACKUP_RETENTION = 14
const OPPONENT_CACHE_TTL_MS = 10 * 60 * 1000
const PLAY_DATA_CACHE_TTL_MS = 10 * 60 * 1000

let mainWindow: BrowserWindow | null = null
let chartWindow: BrowserWindow | null = null
let settingsWindow: BrowserWindow | null = null
let antiTiltWindow: BrowserWindow | null = null
let tray: Tray | null = null
let gameMonitor: GameProcessMonitor | null = null
let gameRunning = false
let idleMemoryScheduler: IdleMemoryScheduler | null = null
let appliedProxyConfig: AppProxyConfig = { ...DEFAULT_PROXY_CONFIG }
const antiTiltDetectors = new Map<string, AntiTiltDetector>()
let repo: Repository
let database: Db
let dbPath = ''
let hub: RealtimeHub
let overlay: OverlayServer
let syncService: SyncService | null = null
let source: ElectronBucklerSource | null = null
let sessionPath = ''
let profileDir = ''
let loginInFlight = false
let quitting = false
let activeShortId: string | null = null
let syncStatus: SyncStatus = { state: 'idle', at: Date.now() }
let autoBackupTimer: ReturnType<typeof setInterval> | null = null
const statusHistory: SyncStatus[] = []
const opponentLeagueCache = new Map<string, OpponentLeagueInfo>()
const playDataCache = new TtlCache<PlayerPlayData>(PLAY_DATA_CACHE_TTL_MS)

if (process.platform === 'win32') {
  app.commandLine.appendSwitch('high-dpi-support', '1')
}

const hasSingleInstanceLock =
  process.env.SF6_SCORER_DISABLE_SINGLE_INSTANCE === '1' || app.requestSingleInstanceLock()
if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow()
  })
}

function setStatus(status: SyncStatus): void {
  syncStatus = status
  statusHistory.unshift(status)
  statusHistory.splice(20)
  hub?.broadcast({ type: 'sync:status', payload: status })
}

function resolveActiveShortId(): string | null {
  const players = repo.listPlayers()
  if (activeShortId && players.some((player) => player.shortId === activeShortId)) {
    return activeShortId
  }
  activeShortId = players.find((player) => player.isSelf)?.shortId ?? players[0]?.shortId ?? null
  return activeShortId
}

function broadcastActivePlayer(): void {
  const shortId = resolveActiveShortId()
  if (shortId) repo.setSetting('activeShortId', shortId)
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send('active:changed', shortId)
  }
}

function currentSnapshot(): AppSnapshot {
  return {
    players: repo.listPlayers(),
    dashboards: repo.listDashboards(),
    sync: syncStatus,
    at: Date.now()
  }
}

function loadRenderer(
  window: BrowserWindow,
  page: 'index.html' | 'chart.html' | 'settings.html'
): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    void window.loadURL(`${devUrl.replace(/\/$/, '')}/${page}`)
  } else {
    void window.loadFile(join(__dirname, '../renderer', page))
  }
}

function readBounds(key: string, minWidth: number, minHeight: number): Electron.Rectangle | null {
  const raw = repo.getSetting(key)
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<Electron.Rectangle>
    if (
      typeof value.x !== 'number' ||
      typeof value.y !== 'number' ||
      typeof value.width !== 'number' ||
      typeof value.height !== 'number'
    ) {
      return null
    }
    return {
      x: value.x,
      y: value.y,
      width: Math.max(minWidth, value.width),
      height: Math.max(minHeight, value.height)
    }
  } catch {
    return null
  }
}

function saveBounds(key: string, window: BrowserWindow | null): void {
  if (!repo || !window || window.isDestroyed()) return
  repo.setSetting(key, JSON.stringify(window.getBounds()))
}

function currentWorkArea(saved: Electron.Rectangle | null): Electron.Rectangle {
  return saved ? screen.getDisplayMatching(saved).workArea : screen.getPrimaryDisplay().workArea
}

function resolveWindowBounds(
  key: string,
  defaultSize: { width: number; height: number },
  minWidth: number,
  minHeight: number
): Electron.Rectangle {
  const saved = readBounds(key, minWidth, minHeight)
  return resolveDisplayWindowBounds(saved, defaultSize, currentWorkArea(saved), minWidth, minHeight)
}

function refitWindowToDisplay(
  window: BrowserWindow | null,
  minWidth: number,
  minHeight: number
): void {
  if (!window || window.isDestroyed()) return
  const bounds = window.getBounds()
  const next = fitBoundsToWorkArea(
    bounds,
    screen.getDisplayMatching(bounds).workArea,
    minWidth,
    minHeight
  )
  if (!displayRectsEqual(bounds, next)) window.setBounds(next)
}

function appWindows(): BrowserWindow[] {
  return [mainWindow, chartWindow, settingsWindow].filter(
    (window): window is BrowserWindow => Boolean(window && !window.isDestroyed())
  )
}

function currentUiZoomFactor(): number {
  return parseUiZoom(repo?.getSetting(UI_ZOOM_SETTING_KEY))
}

function configureWindowDisplay(window: BrowserWindow): void {
  window.webContents.on('did-finish-load', () => {
    if (window.isDestroyed()) return
    void window.webContents.setVisualZoomLevelLimits(1, 1).catch(() => undefined)
    window.webContents.setZoomFactor(currentUiZoomFactor())
  })
}

function applyUiZoomToWindows(factor: number): void {
  for (const window of appWindows()) {
    window.webContents.setZoomFactor(factor)
    window.webContents.send('ui:zoom', factor)
  }
}

function setUiZoomFactor(factor: number): number {
  const next = clampUiZoom(factor)
  repo.setSetting(UI_ZOOM_SETTING_KEY, String(next))
  applyUiZoomToWindows(next)
  return next
}

function adjustUiZoom(delta: number): number {
  return setUiZoomFactor(stepUiZoom(currentUiZoomFactor(), delta))
}

function displayInfo(): DisplayInfo {
  const display = screen.getPrimaryDisplay()
  return {
    scaleFactor: display.scaleFactor,
    workArea: display.workArea,
    zoomFactor: currentUiZoomFactor(),
    zoomMin: UI_ZOOM_MIN,
    zoomMax: UI_ZOOM_MAX
  }
}

function mainBoundsKey(): string {
  return 'mainBounds'
}

function chartBoundsKey(mode: ChartMode): string {
  return mode === 'pro' ? 'chartProBounds' : 'chartMiniBounds'
}

function closeToTrayEnabled(): boolean {
  return parseBooleanSetting(repo?.getSetting(CLOSE_TO_TRAY_SETTING_KEY))
}

function trayAvailable(): boolean {
  return Boolean(tray && !tray.isDestroyed())
}

function showMainWindow(): void {
  if (!app.isReady() || !repo) return
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow()
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function openChartFromTray(mode: ChartMode): void {
  if (!repo) return
  applyChartMode(mode)
  createChartWindow()
  if (!chartWindow || chartWindow.isDestroyed()) return
  if (chartWindow.isMinimized()) chartWindow.restore()
  chartWindow.show()
  chartWindow.focus()
}

function createTray(): boolean {
  if (process.env.SF6_SCORER_DISABLE_TRAY === '1' || trayAvailable()) return trayAvailable()
  try {
    const image = nativeImage.createFromDataURL(TRAY_ICON_DATA_URL)
    if (image.isEmpty()) return false
    tray = new Tray(image)
    tray.setToolTip('SF6 RankTrail')
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '打开主窗口', click: () => showMainWindow() },
        { label: '打开 Mini 图表', click: () => openChartFromTray('mini') },
        { label: '打开 Pro 图表', click: () => openChartFromTray('pro') },
        { type: 'separator' },
        { label: '退出', click: () => app.quit() }
      ])
    )
    tray.on('click', () => showMainWindow())
    tray.on('double-click', () => showMainWindow())
    return true
  } catch (error) {
    console.error('tray failed:', error)
    tray = null
    return false
  }
}

function applyAutoLaunch(enabled: boolean): void {
  if (process.env.SF6_SCORER_DISABLE_LOGIN_ITEM === '1') return
  try {
    app.setLoginItemSettings(
      buildAutoLaunchOptions(enabled, process.execPath, app.isPackaged, app.getAppPath())
    )
  } catch (error) {
    console.error('auto launch failed:', error)
  }
}

function createMainWindow(options: { startHidden?: boolean } = {}): void {
  const bounds = resolveWindowBounds(
    mainBoundsKey(),
    MAIN_DEFAULT_SIZE,
    MAIN_MIN_SIZE.width,
    MAIN_MIN_SIZE.height
  )
  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: MAIN_MIN_SIZE.width,
    minHeight: MAIN_MIN_SIZE.height,
    show: false,
    frame: true,
    backgroundColor: '#111116',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })
  configureWindowDisplay(mainWindow)

  mainWindow.on('ready-to-show', () => {
    if (!options.startHidden) mainWindow?.show()
  })
  mainWindow.on('close', (event) => {
    saveBounds(mainBoundsKey(), mainWindow)
    if (shouldHideOnClose(closeToTrayEnabled(), trayAvailable(), quitting)) {
      event.preventDefault()
      mainWindow?.hide()
    }
  })
  mainWindow.on('closed', () => {
    mainWindow = null
    if (!quitting && !shouldKeepRunningInTray(closeToTrayEnabled(), trayAvailable())) {
      app.quit()
    }
  })
  loadRenderer(mainWindow, 'index.html')
}

function createSettingsWindow(): void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) settingsWindow.restore()
    settingsWindow.show()
    settingsWindow.focus()
    return
  }

  const bounds = resolveWindowBounds(
    'settingsBounds',
    SETTINGS_DEFAULT_SIZE,
    SETTINGS_MIN_SIZE.width,
    SETTINGS_MIN_SIZE.height
  )
  settingsWindow = new BrowserWindow({
    ...bounds,
    minWidth: SETTINGS_MIN_SIZE.width,
    minHeight: SETTINGS_MIN_SIZE.height,
    show: false,
    frame: true,
    backgroundColor: '#111116',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })
  configureWindowDisplay(settingsWindow)
  settingsWindow.on('ready-to-show', () => {
    if (!settingsWindow) return
    settingsWindow.show()
    settingsWindow.focus()
  })
  settingsWindow.on('close', () => {
    saveBounds('settingsBounds', settingsWindow)
  })
  settingsWindow.on('closed', () => {
    settingsWindow = null
  })
  loadRenderer(settingsWindow, 'settings.html')
}

function scheduleStartupUpdateCheck(): void {
  const window = mainWindow
  if (!window) return
  const run = (): void => {
    setTimeout(() => {
      void checkForUpdates()
        .then((result) => {
          if (!result.available || window.isDestroyed()) return
          window.webContents.send('update:available', result)
        })
        .catch(() => undefined)
    }, 3000)
  }
  if (window.webContents.isLoading()) window.webContents.once('did-finish-load', run)
  else run()
}

function chartMode(): ChartMode {
  return repo.getSetting('chartMode') === 'pro' ? 'pro' : 'mini'
}

function chartAlwaysOnTop(mode = chartMode()): boolean {
  const saved = repo.getSetting('chartAlwaysOnTop')
  if (saved === '1') return true
  if (saved === '0') return false
  return mode === 'mini'
}

function chartOpacity(): number {
  const raw = Number(repo.getSetting('chartOpacity') ?? '1')
  return Number.isFinite(raw) ? Math.min(1, Math.max(0.2, raw)) : 1
}

function createChartWindow(options: { showInactive?: boolean } = {}): void {
  if (chartWindow) {
    if (chartWindow.isMinimized()) chartWindow.restore()
    if (options.showInactive) chartWindow.showInactive()
    else {
      chartWindow.show()
      chartWindow.focus()
    }
    return
  }

  const mode = chartMode()
  const size = mode === 'pro' ? PRO_SIZE : MINI_SIZE
  const bounds = resolveWindowBounds(
    chartBoundsKey(mode),
    size,
    CHART_MIN_SIZE.width,
    CHART_MIN_SIZE.height
  )
  chartWindow = new BrowserWindow({
    ...bounds,
    minWidth: CHART_MIN_SIZE.width,
    minHeight: CHART_MIN_SIZE.height,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: chartAlwaysOnTop(mode),
    resizable: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })
  configureWindowDisplay(chartWindow)

  chartWindow.setOpacity(chartOpacity())
  chartWindow.on('ready-to-show', () => {
    if (!chartWindow) return
    if (options.showInactive) chartWindow.showInactive()
    else chartWindow.show()
  })
  chartWindow.on('close', () => {
    if (!quitting) saveBounds(chartBoundsKey(chartMode()), chartWindow)
  })
  chartWindow.on('closed', () => {
    chartWindow = null
  })
  loadRenderer(chartWindow, 'chart.html')
}

function hideChartWindow(): void {
  if (!chartWindow || chartWindow.isDestroyed()) return
  saveBounds(chartBoundsKey(chartMode()), chartWindow)
  chartWindow.hide()
}

function readGameAutomationConfig() {
  return parseGameAutomationConfig((key) => repo.getSetting(key))
}

function readSavedProxyConfig(): AppProxyConfig {
  return parseProxyConfig((key) => repo.getSetting(key))
}

function proxyStatus(): ProxyStatus {
  const saved = readSavedProxyConfig()
  return {
    applied: appliedProxyConfig,
    saved,
    restartRequired: !proxyConfigEquals(saved, appliedProxyConfig)
  }
}

function handleGameRunningChange(running: boolean): void {
  const config = readGameAutomationConfig()
  const previousRunning = gameRunning
  gameRunning = running
  if (shouldShowChartForGameTransition(previousRunning, running, config)) {
    createChartWindow({ showInactive: true })
  }
  if (shouldHideChartForGameTransition(previousRunning, running, config)) {
    hideChartWindow()
  }
}

function syncGameMonitor(): void {
  if (process.env.SF6_SCORER_DISABLE_GAME_DETECT === '1') return
  const config = readGameAutomationConfig()
  if (config.enabled) {
    if (gameMonitor) return
    gameMonitor = new GameProcessMonitor({
      detect: createTasklistDetector(),
      onChange: handleGameRunningChange,
      onError: (error) => {
        console.error('game process detection failed:', error)
      }
    })
    gameMonitor.start()
    return
  }
  if (gameMonitor) {
    gameMonitor.stop()
    gameMonitor = null
  }
  gameRunning = false
}

function performMemoryOptimization(reason: MemoryOptimizeReason): MemoryOptimizeResult {
  const clearedLeagueEntries = opponentLeagueCache.size
  opponentLeagueCache.clear()
  const clearedPlayDataEntries = playDataCache.size()
  playDataCache.clear()
  const at = Date.now()
  idleMemoryScheduler?.markOptimized(at)
  repo.setSetting(MEMORY_LAST_OPTIMIZE_SETTING_KEY, String(at))
  const result: MemoryOptimizeResult = {
    ok: true,
    at,
    reason,
    clearedLeagueEntries,
    clearedPlayDataEntries
  }
  for (const window of appWindows()) {
    window.webContents.send('system:memoryOptimized', result)
  }
  return result
}

function memoryStatus(): MemoryStatus {
  const lastOptimizedAt = Number(repo.getSetting(MEMORY_LAST_OPTIMIZE_SETTING_KEY))
  return {
    enabled: parseIdleMemoryEnabled(repo.getSetting(IDLE_MEMORY_SETTING_KEY)),
    lastOptimizedAt:
      Number.isFinite(lastOptimizedAt) && lastOptimizedAt > 0 ? lastOptimizedAt : null,
    idleThresholdSeconds: IDLE_MEMORY_IDLE_THRESHOLD_SECONDS,
    cooldownMinutes: Math.round(IDLE_MEMORY_COOLDOWN_MS / 60_000)
  }
}

function syncIdleMemoryScheduler(): void {
  if (idleMemoryScheduler) {
    idleMemoryScheduler.stop()
    idleMemoryScheduler = null
  }
  if (process.env.SF6_SCORER_DISABLE_IDLE_MEMORY === '1') return
  if (!parseIdleMemoryEnabled(repo.getSetting(IDLE_MEMORY_SETTING_KEY))) return
  const scheduler = new IdleMemoryScheduler({
    getIdleSeconds: () => powerMonitor.getSystemIdleTime(),
    onOptimize: () => {
      performMemoryOptimization('idle')
    }
  })
  idleMemoryScheduler = scheduler
  scheduler.start()
}

function applyChartMode(mode: ChartMode): void {
  const previousMode = chartMode()
  saveBounds(chartBoundsKey(previousMode), chartWindow)
  repo.setSetting('chartMode', mode)
  if (!chartWindow) return
  const alwaysOnTop = chartAlwaysOnTop(mode)
  chartWindow.setAlwaysOnTop(alwaysOnTop)
  const defaultSize = mode === 'pro' ? PRO_SIZE : MINI_SIZE
  const bounds = resolveWindowBounds(
    chartBoundsKey(mode),
    defaultSize,
    CHART_MIN_SIZE.width,
    CHART_MIN_SIZE.height
  )
  chartWindow.setBounds(bounds)
  chartWindow.webContents.send('chart:mode', mode)
  chartWindow.webContents.send('chart:alwaysOnTop', alwaysOnTop)
}

function trackedShortIds(): string[] {
  return repo.listPlayers().map((player) => player.shortId)
}

function rememberTrackedTarget(value: string | null | undefined): void {
  const raw = value?.trim()
  if (!raw) return
  const current = parseRecentTargets(repo.getSetting(RECENT_TARGETS_SETTING_KEY))
  const next = rememberRecentTarget(current, raw)
  if (next.join('\n') !== current.join('\n')) {
    repo.setSetting(RECENT_TARGETS_SETTING_KEY, JSON.stringify(next))
  }
}

function showAntiTiltReminder(title: string, message: string): void {
  if (antiTiltWindow && !antiTiltWindow.isDestroyed()) {
    antiTiltWindow.close()
  }
  const workArea = screen.getPrimaryDisplay().workArea
  const width = 380
  const height = 220
  const x = workArea.x + workArea.width - width - 24
  const y = workArea.y + workArea.height - height - 24
  const window = new BrowserWindow({
    x,
    y,
    width,
    height,
    show: false,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    backgroundColor: '#17171f',
    webPreferences: {
      sandbox: true,
      contextIsolation: true
    }
  })
  antiTiltWindow = window
  window.on('closed', () => {
    if (antiTiltWindow === window) antiTiltWindow = null
  })
  const html = buildAntiTiltHtml(title, message)
  void window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).then(() => {
    if (window.isDestroyed()) return
    window.showInactive()
  })
}

function handleAntiTiltMatch(match: Match): void {
  const config = parseAntiTiltConfig((key) => repo.getSetting(key))
  let detector = antiTiltDetectors.get(match.shortId)
  if (!detector) {
    detector = new AntiTiltDetector()
    antiTiltDetectors.set(match.shortId, detector)
  }
  const decision = detector.record(match, config)
  if (!decision.notify) return
  const player = repo.listPlayers().find((entry) => entry.shortId === match.shortId)
  const name = player?.displayName ?? player?.cfn ?? match.shortId
  showAntiTiltReminder(
    `防连败提醒 · ${name}`,
    buildAntiTiltMessage(decision.lossStreak, config.windowMinutes, config.cooldownMinutes)
  )
}

function readSyncInterval(): number {
  const raw = Number(repo.getSetting('syncIntervalMs') ?? String(SYNC_INTERVAL_MS))
  if (!Number.isFinite(raw)) return SYNC_INTERVAL_MS
  return Math.max(15_000, Math.min(120_000, raw))
}

function readSyncModes(): BattleMode[] {
  const modes: BattleMode[] = ['rank']
  if (repo.getSetting('syncCasual') === '1') modes.push('casual')
  if (repo.getSetting('syncCustom') === '1') modes.push('custom')
  return modes
}

function ensureSyncService(): SyncService | null {
  if (syncService) return syncService
  if (!hasSavedSession(sessionPath)) return null
  source = new ElectronBucklerSource(sessionPath)
  syncService = new SyncService(
    repo,
    source,
    (event) => {
      hub?.broadcast(event)
      if (event.type === 'match:new') {
        try {
          handleAntiTiltMatch(event.payload)
        } catch (error) {
          console.error('anti-tilt failed:', error)
        }
      }
    },
    setStatus
  )
  syncService.setModes(readSyncModes())
  return syncService
}

function requireBucklerSource(): ElectronBucklerSource {
  const service = ensureSyncService()
  if (!service || !source) {
    throw new Error('未登录，请先在设置中完成 CAPCOM ID 登录')
  }
  return source
}

async function stopSync(): Promise<void> {
  const service = syncService
  syncService = null
  await service?.stop()
  await source?.close()
  source = null
}

function startSync(): SyncStartResult {
  const shortIds = trackedShortIds()
  if (shortIds.length === 0) {
    void syncService?.stop()
    return { ok: false, players: 0, message: '没有追踪账号，请先登录或添加账号' }
  }
  if (!hasSavedSession(sessionPath)) {
    void syncService?.stop()
    return { ok: false, players: shortIds.length, message: '未登录，请先完成 CAPCOM ID 登录' }
  }

  const service = ensureSyncService()
  if (!service) {
    return { ok: false, players: shortIds.length, message: '未登录，请先完成 CAPCOM ID 登录' }
  }
  service.start(shortIds, readSyncInterval())
  return { ok: true, players: shortIds.length }
}

async function runLogin(input: PlayerInput): Promise<void> {
  if (loginInFlight) return
  loginInFlight = true
  setStatus({ state: 'syncing', at: Date.now(), message: '正在打开 Chrome…' })

  const options: LoginOptions = {
    expectedShortId: input.shortId ?? input.cfn,
    onProgress: (message) => setStatus({ state: 'syncing', at: Date.now(), message })
  }

  try {
    const result = await loginWithChrome(profileDir, sessionPath, options)
    const shortId = result.shortId ?? options.expectedShortId

    if (!result.ok || !shortId) {
      setStatus({
        state: 'error',
        at: Date.now(),
        message: result.message ?? '登录失败：未识别到账号'
      })
      return
    }

    repo.upsertPlayer({ shortId, cfn: input.cfn ?? shortId, isSelf: true })
    rememberTrackedTarget(input.cfn ?? shortId)
    rememberTrackedTarget(shortId)
    broadcastActivePlayer()
    setStatus({ state: 'idle', at: Date.now(), message: `登录成功：${shortId}` })
    await stopSync()
    startSync()
  } catch (error) {
    setStatus({
      state: 'error',
      at: Date.now(),
      message: error instanceof Error ? error.message : String(error)
    })
  } finally {
    loginInFlight = false
  }
}

function parseShareImage(data: unknown): Buffer | null {
  let buffer: Buffer
  if (Buffer.isBuffer(data)) buffer = data
  else if (data instanceof Uint8Array) buffer = Buffer.from(data)
  else if (data instanceof ArrayBuffer) buffer = Buffer.from(new Uint8Array(data))
  else return null
  if (buffer.length === 0 || buffer.length > MAX_SHARE_IMAGE_BYTES) return null
  if (!isPngBytes(buffer)) return null
  return buffer
}

async function chooseSavePath(
  defaultName: string,
  filters: Electron.FileFilter[]
): Promise<string | null> {
  const options: Electron.SaveDialogOptions = {
    defaultPath: join(app.getPath('documents'), defaultName),
    filters
  }
  const parent = BrowserWindow.getFocusedWindow() ?? mainWindow
  const result = parent
    ? await dialog.showSaveDialog(parent, options)
    : await dialog.showSaveDialog(options)
  return result.canceled || !result.filePath ? null : result.filePath
}

async function chooseOpenPath(filters: Electron.FileFilter[]): Promise<string | null> {
  const options: Electron.OpenDialogOptions = {
    properties: ['openFile'],
    filters
  }
  const parent = BrowserWindow.getFocusedWindow() ?? mainWindow
  const result = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled) return null
  return result.filePaths[0] ?? null
}

function autoBackupDirectory(): string {
  return join(app.getPath('userData'), 'backups')
}

function listAutoBackupFiles(): string[] {
  try {
    return readdirSync(autoBackupDirectory())
      .filter((name) => name.startsWith('sf6scorer-') && name.endsWith('.db'))
      .sort()
  } catch {
    return []
  }
}

function autoBackupStatus(): AutoBackupStatus {
  const lastAt = Number(repo.getSetting('lastAutoBackupAt'))
  return {
    enabled: repo.getSetting('autoBackup') !== '0',
    directory: autoBackupDirectory(),
    files: listAutoBackupFiles().length,
    lastPath: repo.getSetting('lastAutoBackupPath'),
    lastAt: Number.isFinite(lastAt) && lastAt > 0 ? lastAt : null
  }
}

function runAutoBackup(force = false): ExportResult {
  try {
    if (!force && repo.getSetting('autoBackup') === '0') {
      return { ok: false, message: '自动备份已关闭' }
    }
    const directory = autoBackupDirectory()
    mkdirSync(directory, { recursive: true })
    database.exec('PRAGMA wal_checkpoint(TRUNCATE);')
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const filePath = join(directory, `sf6scorer-${stamp}.db`)
    copyFileSync(dbPath, filePath)
    repo.setSetting('lastAutoBackupPath', filePath)
    repo.setSetting('lastAutoBackupAt', String(Date.now()))
    const files = listAutoBackupFiles()
    for (const old of files.slice(0, Math.max(0, files.length - AUTO_BACKUP_RETENTION))) {
      try {
        rmSync(join(directory, old), { force: true })
      } catch {
        // keep pruning even if an old backup cannot be removed
      }
    }
    return { ok: true, path: filePath }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

function scheduleAutoBackup(): void {
  if (autoBackupTimer) {
    clearInterval(autoBackupTimer)
    autoBackupTimer = null
  }
  if (!repo || repo.getSetting('autoBackup') === '0') return
  setTimeout(() => runAutoBackup(), 5_000)
  autoBackupTimer = setInterval(() => runAutoBackup(), AUTO_BACKUP_INTERVAL_MS)
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

function formatRoundResults(roundResults: Match['roundResults']): string {
  if (!roundResults) return ''
  return `my:${roundResults.my.join('|')};opp:${roundResults.opp.join('|')}`
}

function matchesCsv(
  matches: Match[],
  context: {
    myPlayer: string
    favoriteIds: Set<string>
    tagsByReplay: Map<string, string[]>
  }
): string {
  const header = [
    'replay_id',
    'played_at',
    'played_at_iso',
    'my_char',
    'opp_char',
    'result',
    'my_mr',
    'opp_mr',
    'my_lp',
    'opp_lp',
    'season',
    'opponent_id',
    'opponent_name',
    'mode',
    'my_player',
    'my_rank',
    'opp_rank',
    'round_results',
    'favorite',
    'tags'
  ]
  const rows = matches.map((match) =>
    [
      match.replayId,
      match.playedAt,
      new Date(match.playedAt).toISOString(),
      match.myChar,
      match.oppChar,
      match.result,
      match.myMr,
      match.oppMr,
      match.myLp,
      match.oppLp,
      match.season,
      match.opponentId,
      match.opponentName,
      match.mode,
      context.myPlayer,
      match.myRank,
      match.oppRank,
      formatRoundResults(match.roundResults),
      context.favoriteIds.has(match.replayId) ? '1' : '0',
      (context.tagsByReplay.get(match.replayId) ?? []).join(';')
    ]
      .map(csvCell)
      .join(',')
  )
  return `\uFEFF${header.join(',')}\r\n${rows.join('\r\n')}\r\n`
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const optionalString = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null

const optionalNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const BATTLE_MODES: BattleMode[] = ['rank', 'casual', 'custom', 'hub', 'tournament', 'unknown']

const optionalMode = (value: unknown): BattleMode | null =>
  typeof value === 'string' && BATTLE_MODES.includes(value as BattleMode)
    ? (value as BattleMode)
    : null

const optionalRoundResults = (value: unknown): Match['roundResults'] => {
  if (!isRecord(value)) return null
  if (!Array.isArray(value['my']) && !Array.isArray(value['opp'])) return null
  const toNumbers = (raw: unknown): number[] =>
    Array.isArray(raw)
      ? raw
          .map((entry) => (typeof entry === 'number' ? entry : Number(entry)))
          .filter((entry) => Number.isFinite(entry))
      : []
  return { my: toNumbers(value['my']), opp: toNumbers(value['opp']) }
}

function readImportFile(filePath: string): ImportResult {
  const raw = JSON.parse(readFileSync(filePath, 'utf8')) as unknown
  if (!isRecord(raw) || !isRecord(raw['player'])) {
    throw new Error('不是有效的 SF6 RankTrail JSON 备份')
  }
  const playerRaw = raw['player']
  const shortId = playerRaw['shortId']
  if (typeof shortId !== 'string' || shortId.length === 0) {
    throw new Error('备份缺少 player.shortId')
  }

  const player: Player = {
    shortId,
    cfn: optionalString(playerRaw['cfn']),
    displayName: optionalString(playerRaw['displayName']),
    isSelf: playerRaw['isSelf'] === true,
    lastSynced: optionalNumber(playerRaw['lastSynced']),
    createdAt: optionalNumber(playerRaw['createdAt']) ?? Date.now()
  }

  const matches: Match[] = []
  const favoriteIds: string[] = []
  if (Array.isArray(raw['matches'])) {
    for (const entry of raw['matches']) {
      if (!isRecord(entry)) continue
      const result = entry['result']
      const playedAt = optionalNumber(entry['playedAt'])
      const replayId = entry['replayId']
      if (
        typeof replayId !== 'string' ||
        playedAt === null ||
        (result !== 'win' && result !== 'loss' && result !== 'draw')
      ) {
        continue
      }
      if (entry['favorite'] === true) favoriteIds.push(replayId)
      matches.push({
        replayId,
        shortId,
        opponentId: optionalString(entry['opponentId']),
        opponentName: optionalString(entry['opponentName']),
        myChar: optionalString(entry['myChar']),
        oppChar: optionalString(entry['oppChar']),
        result,
        myMr: optionalNumber(entry['myMr']),
        oppMr: optionalNumber(entry['oppMr']),
        myLp: optionalNumber(entry['myLp']),
        oppLp: optionalNumber(entry['oppLp']),
        playedAt,
        season: optionalString(entry['season']),
        createdAt: optionalNumber(entry['createdAt']) ?? playedAt,
        mode: optionalMode(entry['mode']),
        roundResults: optionalRoundResults(entry['roundResults']),
        myRank: optionalNumber(entry['myRank']),
        oppRank: optionalNumber(entry['oppRank'])
      })
    }
  }

  if (Array.isArray(raw['favorites'])) {
    for (const value of raw['favorites']) {
      if (typeof value === 'string' && value.length > 0) favoriteIds.push(value)
    }
  }

  const tags: Array<{ replayId: string; tag: string }> = []
  if (Array.isArray(raw['tags'])) {
    for (const entry of raw['tags']) {
      if (!isRecord(entry)) continue
      const replayId = optionalString(entry['replayId'])
      const tag = optionalString(entry['tag'])
      if (replayId && tag) tags.push({ replayId, tag })
    }
  }

  const ratings: RatingPoint[] = []
  const ratingsRaw = isRecord(raw['ratings']) ? raw['ratings'] : null
  const groups = ratingsRaw ? [ratingsRaw['MR'], ratingsRaw['LP']] : []
  for (const group of groups) {
    if (!Array.isArray(group)) continue
    for (const entry of group) {
      if (!isRecord(entry)) continue
      const kind = entry['kind'] === 'MR' || entry['kind'] === 'LP' ? entry['kind'] : null
      const source =
        entry['source'] === 'battlelog' ||
        entry['source'] === 'snapshot' ||
        entry['source'] === 'manual'
          ? entry['source']
          : null
      const value = optionalNumber(entry['value'])
      const observedAt = optionalNumber(entry['observedAt'])
      if (!kind || !source || value === null || observedAt === null) continue
      ratings.push({
        id: optionalNumber(entry['id']) ?? 0,
        shortId,
        character: optionalString(entry['character']),
        kind,
        value,
        source,
        estimated: entry['estimated'] === true,
        observedAt
      })
    }
  }

  if (matches.length === 0 && ratings.length === 0) {
    throw new Error('备份中没有可导入的对局或分数数据')
  }

  const summary = repo.importPlayerData({
    player,
    matches,
    ratings,
    favorites: [...new Set(favoriteIds)],
    tags
  })
  broadcastActivePlayer()
  hub.broadcast({ type: 'snapshot', payload: currentSnapshot() })
  return { ok: true, path: filePath, summary }
}

function getDiagnostics(shortId: string): Diagnostics {
  const latest = repo.listMatches({ shortId, limit: 1 })[0]
  const session = repo.getActiveSession(shortId)
  return {
    shortId,
    loggedIn: hasSavedSession(sessionPath),
    counts: {
      players: repo.listPlayers().length,
      matches: repo.countMatches(shortId),
      ratingPoints: repo.countRatingPoints(shortId),
      sessions: repo.listSessions(shortId).length
    },
    lastSynced: repo.listPlayers().find((player) => player.shortId === shortId)?.lastSynced ?? null,
    latestMatchAt: latest?.playedAt ?? null,
    sessionStartedAt: session?.startedAt ?? null,
    recentStatuses: statusHistory
  }
}

function registerIpc(): void {
  ipcMain.handle('auth:login', async (_event, input: PlayerInput): Promise<LoginResult> => {
    void runLogin(input)
    return { ok: true, message: '正在打开 Chrome，请在窗口中完成登录' }
  })

  ipcMain.handle('auth:status', async () => {
    const self = repo.listPlayers().find((player) => player.isSelf)
    return { loggedIn: hasSavedSession(sessionPath), shortId: self?.shortId }
  })

  ipcMain.handle('players:list', async () => repo.listPlayers())

  ipcMain.handle('players:add', async (_event, input: PlayerInput) => {
    const shortId = input.shortId ?? input.cfn
    if (!shortId) return null
    const player = repo.upsertPlayer({
      shortId,
      cfn: input.cfn,
      displayName: input.displayName
    })
    rememberTrackedTarget(input.cfn ?? shortId)
    rememberTrackedTarget(shortId)
    broadcastActivePlayer()
    if (syncService?.isRunning() && hasSavedSession(sessionPath)) {
      startSync()
    }
    return player
  })

  ipcMain.handle('players:remove', async (_event, shortId: string) => {
    const removed = repo.deletePlayer(shortId)
    broadcastActivePlayer()
    if (repo.listPlayers().length === 0) {
      await stopSync()
      setStatus({ state: 'idle', at: Date.now(), message: '没有追踪账号' })
    } else if (syncService?.isRunning() && hasSavedSession(sessionPath)) {
      startSync()
    }
    return removed
  })

  ipcMain.handle('matches:list', async (_event, query: MatchQuery) => repo.listMatches(query))

  ipcMain.handle('matches:page', async (_event, query: MatchQuery) => ({
    matches: repo.listMatches(query),
    total: repo.countMatches(query)
  }))

  ipcMain.handle(
    'matches:setFavorite',
    async (_event, shortId: string, replayId: string, favorite: boolean) =>
      repo.setFavorite(shortId, replayId, favorite)
  )

  ipcMain.handle('matches:favoriteIds', async (_event, shortId: string) =>
    repo.listFavoriteIds(shortId)
  )

  ipcMain.handle('matches:tags', async (_event, shortId: string, replayId: string) =>
    repo.listMatchTags(shortId, replayId)
  )

  ipcMain.handle(
    'matches:tagAdd',
    async (_event, shortId: string, replayId: string, tag: string) =>
      repo.addMatchTag(shortId, replayId, tag)
  )

  ipcMain.handle(
    'matches:tagRemove',
    async (_event, shortId: string, replayId: string, tag: string) =>
      repo.removeMatchTag(shortId, replayId, tag)
  )

  ipcMain.handle('matches:tagStats', async (_event, shortId: string) => repo.getTagStats(shortId))

  ipcMain.handle('ratings:series', async (_event, query: RatingQuery) => repo.listRatings(query))

  ipcMain.handle('dashboard:list', async () => repo.listDashboards())

  ipcMain.handle('stats:characters', async (_event, shortId: string) =>
    repo.getCharacterStats(shortId)
  )

  ipcMain.handle('stats:seasons', async (_event, shortId: string) => repo.getSeasonReport(shortId))

  const assertReportFilter = (filter: ReportFilter): void => {
    const error = validateReportFilter(filter)
    if (error) throw new Error(error)
  }

  ipcMain.handle('reports:winRate', async (_event, filter: ReportFilter) => {
    assertReportFilter(filter)
    return repo.getWinRateReport(filter)
  })

  ipcMain.handle('reports:period', async (_event, filter: ReportFilter) => {
    assertReportFilter(filter)
    return repo.getPeriodReport(filter)
  })

  ipcMain.handle(
    'reports:buckets',
    async (_event, filter: ReportFilter, dimension: BucketDimension) => {
      assertReportFilter(filter)
      if (!isBucketDimension(dimension)) throw new Error('无效的统计维度')
      return repo.getBucketStats(filter, dimension)
    }
  )

  ipcMain.handle('reports:characterMatrix', async (_event, filter: ReportFilter) => {
    assertReportFilter(filter)
    return repo.getCharacterMatrix(filter)
  })

  ipcMain.handle(
    'reports:kline',
    async (
      _event,
      filter: ReportFilter,
      kind: RatingKind,
      character: string,
      bucket: KlineBucket
    ) => {
      assertReportFilter(filter)
      if (kind !== 'MR' && kind !== 'LP') throw new Error('无效的分数类型')
      if (!isKlineBucket(bucket)) throw new Error('无效的 K 线分桶')
      if (!character || !character.trim()) throw new Error('请选择角色')
      return repo.getKlineSeries(filter, kind, character.trim(), bucket)
    }
  )

  ipcMain.handle(
    'sessions:history',
    async (_event, shortId: string, limit?: number, character?: string | null) =>
      repo.listSessionHistory(shortId, limit, character ?? null)
  )

  ipcMain.handle(
    'stats:matchups',
    async (_event, shortId: string, mode?: BattleMode | null) =>
      repo.getMatchupStats(shortId, mode ?? null)
  )

  ipcMain.handle(
    'stats:rivals',
    async (_event, shortId: string, limit?: number, mode?: BattleMode | null) =>
      repo.getRivalStats(shortId, limit, mode ?? null)
  )

  ipcMain.handle('opponents:history', async (_event, shortId: string, opponentId: string) =>
    repo.getOpponentHistory(shortId, opponentId)
  )

  ipcMain.handle('opponents:seasons', async (_event, opponentId: string) => {
    const info = await requireBucklerSource().fetchOpponentSeasons(opponentId)
    return { opponentId, ...info }
  })

  ipcMain.handle('buckler:openProfile', async (_event, shortId: string) => {
    if (!/^\d{1,12}$/.test(shortId)) throw new Error('无效的玩家 ID')
    await shell.openExternal(profileUrl(shortId))
  })

  ipcMain.handle(
    'opponents:leagueInfo',
    async (_event, opponentId: string, seasonId: number, force = false) => {
      const key = `${opponentId}:${seasonId}`
      const cached = opponentLeagueCache.get(key)
      if (!force && cached && Date.now() - cached.fetchedAt < OPPONENT_CACHE_TTL_MS) {
        return { ...cached, cached: true }
      }

      const buckler = requireBucklerSource()
      let characters: OpponentLeagueCharacter[]
      let warning: string | null = null
      if (seasonId === -1) {
        const result = await buckler.fetchOpponentHistoricalLeagueInfo(opponentId)
        characters = result.characters
        if (result.failedSeasonIds.length > 0) {
          const failed = result.failedSeasonIds.map((id) => `S${id}`).join('、')
          warning = `部分赛季（${failed}）的峰值 MR 查询失败，历史最高 MR 可能不完整。`
        }
      } else {
        characters = await buckler.fetchOpponentLeagueInfo(opponentId, seasonId)
      }
      const data: OpponentLeagueInfo = {
        opponentId,
        seasonId,
        characters,
        fetchedAt: Date.now(),
        cached: false,
        warning
      }
      opponentLeagueCache.set(key, data)
      return data
    }
  )

  ipcMain.handle(
    'playdata:get',
    async (_event, shortId: string, force = false): Promise<PlayerPlayDataResult> => {
      if (!/^\d{1,12}$/.test(shortId)) throw new Error('无效的玩家 ID')
      const cached = playDataCache.get(shortId)
      if (!force && cached) {
        return {
          shortId,
          data: cached.value,
          fetchedAt: cached.fetchedAt,
          cached: true
        }
      }
      const data = await requireBucklerSource().fetchPlayData(shortId)
      const entry = playDataCache.set(shortId, data)
      return {
        shortId,
        data,
        fetchedAt: entry.fetchedAt,
        cached: false
      }
    }
  )

  ipcMain.handle('diagnostics:get', async (_event, shortId: string) => getDiagnostics(shortId))

  ipcMain.handle('session:refresh', async (_event, shortId: string) => {
    if (!repo.listPlayers().some((player) => player.shortId === shortId)) return null
    const session = repo.startSession(shortId)
    hub.broadcast({ type: 'session:update', payload: session })
    return session
  })

  ipcMain.handle('sync:rescan', async (_event, shortId: string): Promise<SyncResult> => {
    if (!repo.listPlayers().some((player) => player.shortId === shortId)) {
      throw new Error('账号未追踪，无法重新扫描')
    }
    const service = ensureSyncService()
    if (!service) throw new Error('未登录，请先完成 CAPCOM ID 登录')
    return service.rescan(shortId)
  })

  ipcMain.handle('sync:start', async (): Promise<SyncStartResult> => startSync())

  ipcMain.handle('sync:stop', async () => {
    await stopSync()
    setStatus({ state: 'idle', at: Date.now(), message: '已停止同步' })
  })

  ipcMain.handle('sync:status', async () => syncStatus)

  ipcMain.handle('app:version', async () => app.getVersion())

  ipcMain.handle('update:check', async (_event, force?: boolean) =>
    checkForUpdates(Boolean(force))
  )

  ipcMain.handle('update:state', async () => getCachedUpdateResult())

  ipcMain.handle('update:install', async () => downloadAndInstallUpdate())

  onUpdateProgress((progress) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send('update:progress', progress)
    }
  })

  ipcMain.handle('settings:get', async (_event, key: string) => repo.getSetting(key))

  ipcMain.handle('settings:set', async (_event, key: string, value: string) => {
    repo.setSetting(key, value)
    if (key === 'syncIntervalMs' && syncService?.isRunning()) {
      startSync()
    }
    if (key === 'syncCasual' || key === 'syncCustom') {
      syncService?.setModes(readSyncModes())
    }
    if (key === 'sessionIdleMs') {
      for (const player of repo.listPlayers()) repo.rebuildSessions(player.shortId)
      hub.broadcast({ type: 'snapshot', payload: currentSnapshot() })
    }
    if (key === 'autoBackup') {
      scheduleAutoBackup()
    }
    if (key === AUTO_LAUNCH_SETTING_KEY) {
      applyAutoLaunch(value === '1')
    }
    if ((GAME_AUTOMATION_SETTING_KEYS as readonly string[]).includes(key)) {
      syncGameMonitor()
    }
    if (key === IDLE_MEMORY_SETTING_KEY) {
      syncIdleMemoryScheduler()
    }
    if (
      key === ANTI_TILT_SETTING_KEYS.enabled ||
      key === ANTI_TILT_SETTING_KEYS.threshold ||
      key === ANTI_TILT_SETTING_KEYS.windowMinutes ||
      key === ANTI_TILT_SETTING_KEYS.cooldownMinutes
    ) {
      for (const detector of antiTiltDetectors.values()) detector.reset()
    }
  })

  ipcMain.handle('antiTilt:preview', async () => {
    const config = parseAntiTiltConfig((key) => repo.getSetting(key))
    showAntiTiltReminder(
      '防连败提醒（测试）',
      buildAntiTiltMessage(config.threshold, config.windowMinutes, config.cooldownMinutes)
    )
  })

  ipcMain.handle('export:matchesCsv', async (_event, shortId: string): Promise<ExportResult> => {
    try {
      const filePath = await chooseSavePath(`sf6-matches-${shortId}.csv`, [
        { name: 'CSV', extensions: ['csv'] }
      ])
      if (!filePath) return { ok: false, message: '已取消' }
      const matches = repo.listMatches({ shortId, limit: 1_000_000 })
      const player = repo.listPlayers().find((entry) => entry.shortId === shortId) ?? null
      const myPlayer = player?.displayName ?? player?.cfn ?? shortId
      const favoriteIds = new Set(repo.listFavoriteIds(shortId))
      const tagsByReplay = new Map<string, string[]>()
      for (const entry of repo.listAllMatchTags(shortId)) {
        const existing = tagsByReplay.get(entry.replayId) ?? []
        existing.push(entry.tag)
        tagsByReplay.set(entry.replayId, existing)
      }
      writeFileSync(filePath, matchesCsv(matches, { myPlayer, favoriteIds, tagsByReplay }), 'utf8')
      return { ok: true, path: filePath }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  })

  ipcMain.handle('export:dataJson', async (_event, shortId: string): Promise<ExportResult> => {
    try {
      const filePath = await chooseSavePath(`sf6-data-${shortId}.json`, [
        { name: 'JSON', extensions: ['json'] }
      ])
      if (!filePath) return { ok: false, message: '已取消' }
      const player = repo.listPlayers().find((entry) => entry.shortId === shortId) ?? null
      const payload = {
        exportedAt: Date.now(),
        player,
        matches: repo.listMatches({ shortId, limit: 1_000_000 }),
        favorites: repo.listFavoriteIds(shortId),
        tags: repo.listAllMatchTags(shortId),
        ratings: {
          MR: repo.listRatings({ shortId, kind: 'MR' }),
          LP: repo.listRatings({ shortId, kind: 'LP' })
        },
        sessions: repo.listSessions(shortId)
      }
      writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8')
      return { ok: true, path: filePath }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  })

  ipcMain.handle('import:dataJson', async (): Promise<ImportResult> => {
    try {
      const filePath = await chooseOpenPath([{ name: 'JSON', extensions: ['json'] }])
      if (!filePath) return { ok: false, message: '已取消' }
      return readImportFile(filePath)
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  })

  ipcMain.handle('backup:autoNow', async (): Promise<ExportResult> => runAutoBackup(true))

  ipcMain.handle('backup:autoStatus', async (): Promise<AutoBackupStatus> => autoBackupStatus())

  ipcMain.handle('export:database', async (): Promise<ExportResult> => {
    try {
      const stamp = new Date().toISOString().slice(0, 10)
      const filePath = await chooseSavePath(`sf6scorer-backup-${stamp}.db`, [
        { name: 'SQLite', extensions: ['db'] }
      ])
      if (!filePath) return { ok: false, message: '已取消' }
      database.exec('PRAGMA wal_checkpoint(TRUNCATE);')
      copyFileSync(dbPath, filePath)
      return { ok: true, path: filePath }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  })

  ipcMain.handle('active:get', async () => resolveActiveShortId())

  ipcMain.handle('active:set', async (_event, shortId: string) => {
    if (!repo.listPlayers().some((player) => player.shortId === shortId)) return
    activeShortId = shortId
    repo.setSetting('activeShortId', shortId)
    broadcastActivePlayer()
  })

  ipcMain.on('match:openDetail', (_event, match: Match) => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    mainWindow.webContents.send('match:open', match)
  })

  ipcMain.on('chart:open', () => createChartWindow())

  ipcMain.on('chart:close', () => {
    chartWindow?.close()
  })

  ipcMain.on('chart:setMode', (_event, mode: ChartMode) => {
    applyChartMode(mode === 'pro' ? 'pro' : 'mini')
  })

  ipcMain.on('chart:setAlwaysOnTop', (_event, value: boolean) => {
    const enabled = Boolean(value)
    repo.setSetting('chartAlwaysOnTop', enabled ? '1' : '0')
    chartWindow?.setAlwaysOnTop(enabled)
    chartWindow?.webContents.send('chart:alwaysOnTop', enabled)
  })

  ipcMain.on('chart:setOpacity', (_event, value: number) => {
    const clamped = Math.min(1, Math.max(0.2, Number(value)))
    repo.setSetting('chartOpacity', String(clamped))
    chartWindow?.setOpacity(clamped)
  })

  ipcMain.on('chart:applySizePreset', (_event, preset: string) => {
    const size = proWindowSizeForPreset(preset)
    if (!size || !chartWindow || chartWindow.isDestroyed()) return
    chartWindow.setSize(size.width, size.height)
  })

  ipcMain.handle('share:copyImage', async (_event, data: unknown): Promise<ShareImageResult> => {
    const buffer = parseShareImage(data)
    if (!buffer) return { ok: false, message: '无效的图片数据' }
    const image = nativeImage.createFromBuffer(buffer)
    if (image.isEmpty()) return { ok: false, message: '图片解码失败' }
    const bytes = Uint8Array.from(buffer)
    const item = new ClipboardItem({
      'image/png': new Blob([bytes], { type: 'image/png' })
    })
    await clipboard.write([item])
    return { ok: true }
  })

  ipcMain.handle(
    'share:saveImage',
    async (_event, data: unknown, defaultName?: string): Promise<ExportResult> => {
      try {
        const buffer = parseShareImage(data)
        if (!buffer) return { ok: false, message: '无效的图片数据' }
        const filePath = await chooseSavePath(normalizeShareFilename(defaultName), [
          { name: 'PNG', extensions: ['png'] }
        ])
        if (!filePath) return { ok: false, message: '已取消' }
        writeFileSync(filePath, buffer)
        return { ok: true, path: filePath }
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) }
      }
    }
  )

  ipcMain.handle('network:status', async (): Promise<ProxyStatus> => proxyStatus())

  ipcMain.handle('network:test', async (): Promise<NetworkTestResult> => {
    if (process.env.SF6_SCORER_NETWORK_TEST_MOCK === 'ok') {
      return {
        ok: true,
        status: 200,
        latencyMs: 42,
        message: '连接正常（测试模拟）',
        testedAt: Date.now(),
        usedProxy: appliedProxyConfig
      }
    }
    if (process.env.SF6_SCORER_NETWORK_TEST_MOCK === 'fail') {
      return {
        ok: false,
        status: null,
        latencyMs: null,
        message: '模拟网络失败',
        testedAt: Date.now(),
        usedProxy: appliedProxyConfig
      }
    }
    return testBucklerConnection(appliedProxyConfig)
  })

  ipcMain.on('app:relaunch', () => {
    app.relaunch()
    app.quit()
  })

  ipcMain.on('settings:open', () => createSettingsWindow())

  ipcMain.on('settings:close', () => settingsWindow?.close())

  ipcMain.handle('display:getZoom', async () => currentUiZoomFactor())

  ipcMain.handle('display:adjustZoom', async (_event, delta: number) => adjustUiZoom(delta))

  ipcMain.handle('display:setZoom', async (_event, factor: number) => setUiZoomFactor(factor))

  ipcMain.handle('display:info', async (): Promise<DisplayInfo> => displayInfo())

  ipcMain.handle('system:memoryOptimize', async (): Promise<MemoryOptimizeResult> =>
    performMemoryOptimization('manual')
  )

  ipcMain.handle('system:memoryStatus', async (): Promise<MemoryStatus> => memoryStatus())
}

app.whenReady().then(async () => {
  if (!hasSingleInstanceLock) return
  sessionPath = join(app.getPath('userData'), 'session.json')
  profileDir = join(app.getPath('userData'), 'chrome-profile')
  dbPath = join(app.getPath('userData'), 'sf6scorer.db')
  const opened = openDatabase(dbPath, schema)
  database = opened.db
  repo = new Repository(database)
  if (opened.migrated) repo.rebuildAllSessions()
  activeShortId = repo.getSetting('activeShortId')
  resolveActiveShortId()
  appliedProxyConfig = readSavedProxyConfig()
  if (process.env.SF6_SCORER_DISABLE_PROXY !== '1') {
    try {
      await applyAppProxy(appliedProxyConfig)
    } catch (error) {
      console.error('proxy setup failed:', error)
    }
  }
  hub = new RealtimeHub()
  overlay = new OverlayServer(OVERLAY_PORT)

  hub.setSnapshotProvider(currentSnapshot)
  hub.attach(overlay.server)

  try {
    await overlay.start()
  } catch (error) {
    console.error('overlay server failed:', error)
  }

  registerIpc()
  const trayCreated = createTray()
  const savedAutoLaunch = repo.getSetting(AUTO_LAUNCH_SETTING_KEY)
  if (savedAutoLaunch !== null) applyAutoLaunch(savedAutoLaunch === '1')
  createMainWindow({ startHidden: shouldStartHidden(process.argv, trayCreated) })
  syncGameMonitor()
  syncIdleMemoryScheduler()
  scheduleStartupUpdateCheck()
  scheduleAutoBackup()
  screen.on('display-metrics-changed', () => {
    refitWindowToDisplay(mainWindow, MAIN_MIN_SIZE.width, MAIN_MIN_SIZE.height)
    refitWindowToDisplay(chartWindow, CHART_MIN_SIZE.width, CHART_MIN_SIZE.height)
    refitWindowToDisplay(settingsWindow, SETTINGS_MIN_SIZE.width, SETTINGS_MIN_SIZE.height)
  })

  if (hasSavedSession(sessionPath) && repo.listPlayers().length > 0) {
    const result = startSync()
    if (!result.ok && result.message) {
      setStatus({ state: 'error', at: Date.now(), message: result.message })
    }
  }

  app.on('activate', () => {
    showMainWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform === 'darwin') return
  if (!quitting && shouldKeepRunningInTray(closeToTrayEnabled(), trayAvailable())) return
  app.quit()
})

app.on('before-quit', () => {
  if (quitting) return
  quitting = true
  if (repo) {
    saveBounds(mainBoundsKey(), mainWindow)
    saveBounds(chartBoundsKey(chartMode()), chartWindow)
    saveBounds('settingsBounds', settingsWindow)
  }
  if (trayAvailable()) {
    tray?.destroy()
    tray = null
  }
  if (gameMonitor) {
    gameMonitor.stop()
    gameMonitor = null
  }
  if (idleMemoryScheduler) {
    idleMemoryScheduler.stop()
    idleMemoryScheduler = null
  }
  if (autoBackupTimer) {
    clearInterval(autoBackupTimer)
    autoBackupTimer = null
  }
  void syncService?.stop()
  void source?.close()
  void closeActiveLogin()
  hub?.close()
  overlay?.stop()
  try {
    database?.close()
  } catch {
    // ignore shutdown close errors
  }
})
