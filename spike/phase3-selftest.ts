import assert from 'node:assert'
import type { Match, SessionSummary } from '../shared/types'
import {
  PRO_LAYOUT_SETTING_KEY,
  defaultProLayout,
  moveProLayoutModule,
  normalizeProLayout,
  parseProLayout,
  proLayoutDensity,
  proWindowSizeForPreset,
  serializeProLayout,
  setProLayoutModuleVisible,
  setProLayoutSize,
  visibleProLayoutModules
} from '../shared/proLayout'
import {
  MAX_SHARE_IMAGE_BYTES,
  isPngBytes,
  normalizeShareFilename
} from '../shared/shareImage'
import {
  buildMatchShareCard,
  buildSessionShareCard,
  formatShareDate,
  shareResultLabel
} from '../src/lib/shareCard'
import {
  AUTO_LAUNCH_HIDDEN_FLAG,
  AUTO_LAUNCH_SETTING_KEY,
  CLOSE_TO_TRAY_SETTING_KEY,
  GAME_AUTO_HIDE_SETTING_KEY,
  GAME_AUTO_SHOW_SETTING_KEY,
  GAME_DETECT_SETTING_KEY,
  GAME_KEEP_OVERLAY_SETTING_KEY,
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
  GAME_PROCESS_NAME,
  GameProcessMonitor,
  parseTasklistOutput
} from '../electron/game-process'
import { IdleMemoryScheduler } from '../electron/idle-memory'
import {
  IDLE_MEMORY_SETTING_KEY,
  MEMORY_LAST_OPTIMIZE_SETTING_KEY,
  SETTINGS_WINDOW_MODE_KEY,
  UI_ZOOM_SETTING_KEY,
  centerBoundsInWorkArea,
  clampUiZoom,
  displayRectsEqual,
  fitBoundsToWorkArea,
  formatDpiScale,
  formatZoomPercent,
  parseIdleMemoryEnabled,
  parseSettingsWindowMode,
  parseUiZoom,
  resolveDisplayWindowBounds,
  stepUiZoom
} from '../shared/displaySettings'
import {
  BUCKLER_SESSION_PARTITION,
  PROXY_MODE_SETTING_KEY,
  PROXY_URL_SETTING_KEY,
  describeProxyConfig,
  normalizeProxyUrl,
  parseProxyConfig,
  parseProxyMode,
  proxyConfigEquals,
  toSessionProxyOptions
} from '../shared/proxySettings'

const testProLayout = (): void => {
  const defaults = defaultProLayout()
  assert.equal(PRO_LAYOUT_SETTING_KEY, 'proLayout')
  assert.equal(defaults.size, 'medium')
  assert.deepEqual(visibleProLayoutModules(defaults), [
    'summary',
    'rating',
    'viewControls',
    'stats',
    'status'
  ])
  assert.equal(proLayoutDensity(defaults), 'standard')

  assert.deepEqual(parseProLayout(null), defaults)
  assert.deepEqual(parseProLayout('not-json'), defaults)
  assert.deepEqual(parseProLayout('{"size":"huge","modules":"bad"}'), defaults)

  const partial = parseProLayout(
    JSON.stringify({
      size: 'large',
      modules: [
        { id: 'stats', visible: true },
        { id: 'unknown', visible: true },
        { id: 'stats', visible: false },
        { id: 'rank', visible: true }
      ]
    })
  )
  assert.equal(partial.size, 'large')
  assert.equal(partial.modules.length, 7)
  assert.deepEqual(
    partial.modules.slice(0, 2).map((entry) => entry.id),
    ['stats', 'rank']
  )
  assert.equal(partial.modules.filter((entry) => entry.id === 'stats').length, 1)
  assert.equal(partial.modules.find((entry) => entry.id === 'stats')?.visible, true)
  assert.equal(partial.modules.find((entry) => entry.id === 'opponent')?.visible, false)

  const hidden = setProLayoutModuleVisible(defaults, 'stats', false)
  assert.ok(!visibleProLayoutModules(hidden).includes('stats'))
  assert.deepEqual(
    visibleProLayoutModules(setProLayoutModuleVisible(hidden, 'stats', true)),
    visibleProLayoutModules(defaults)
  )

  const moved = moveProLayoutModule(defaults, 'summary', 1)
  assert.equal(moved.modules[0]?.id, 'rating')
  assert.equal(moved.modules[1]?.id, 'summary')
  assert.equal(moveProLayoutModule(defaults, 'summary', -1), defaults)
  assert.equal(moveProLayoutModule(defaults, 'status', 1), defaults)

  const small = setProLayoutSize(defaults, 'small')
  assert.equal(small.size, 'small')
  assert.equal(proLayoutDensity(small), 'compact')
  assert.deepEqual(proWindowSizeForPreset('small'), { width: 820, height: 560 })
  assert.equal(proWindowSizeForPreset('nope'), null)

  const roundTrip = parseProLayout(serializeProLayout(moved))
  assert.deepEqual(roundTrip, moved)
  assert.deepEqual(normalizeProLayout(undefined), defaults)
}

const testShareCard = (): void => {
  const match: Match = {
    replayId: 'REPLAY-1',
    shortId: 'SELF',
    opponentId: 'OPP',
    opponentName: '对手甲',
    myChar: 'Ryu',
    oppChar: 'Ken',
    result: 'win',
    myMr: 2000,
    oppMr: 1950,
    myLp: null,
    oppLp: null,
    playedAt: Date.UTC(2027, 0, 2, 12, 30),
    season: '1',
    createdAt: Date.UTC(2027, 0, 2, 12, 31),
    mode: 'rank',
    roundResults: { my: [1, 0, 1], opp: [0, 6, 0] }
  }
  assert.equal(shareResultLabel('loss'), '失败')
  assert.ok(formatShareDate(match.playedAt).includes('2027-01-02'))

  const card = buildMatchShareCard(match, {
    myPlayer: '自己',
    delta: 50,
    tags: ['乱按', '  ', '被投', 'a', 'b', 'c', '超出截断']
  })
  assert.equal(card.badge, '胜利')
  assert.equal(card.badgeTone, 'win')
  assert.equal(card.mode, '排位')
  assert.equal(card.left.name, '自己')
  assert.equal(card.left.character, 'Ryu')
  assert.equal(card.right.name, '对手甲')
  assert.equal(card.stats[0]?.value, '2,000')
  assert.equal(card.stats[1]?.value, '+50')
  assert.equal(card.stats[1]?.tone, 'up')
  assert.equal(card.stats[2]?.value, '1,950')
  assert.equal(card.tags.length, 5)
  assert.equal(card.replayId, 'REPLAY-1')
  assert.equal(card.roundText, '胜 · 负（对手 Super Art） · 胜')

  const fallback = buildMatchShareCard(
    {
      ...match,
      result: 'loss',
      myMr: 0,
      oppMr: 0,
      myLp: 12000,
      oppLp: 12100,
      myChar: null,
      oppChar: null,
      opponentName: null,
      opponentId: null,
      mode: null,
      roundResults: null
    },
    { delta: -20 }
  )
  assert.equal(fallback.badgeTone, 'loss')
  assert.equal(fallback.left.character, '未知角色')
  assert.equal(fallback.right.name, '未知对手')
  assert.equal(fallback.stats[0]?.label, '赛前 LP')
  assert.equal(fallback.stats[1]?.tone, 'down')
  assert.equal(fallback.roundText, null)
  assert.equal(fallback.mode, '排位')

  const session: SessionSummary = {
    shortId: 'SELF',
    startedAt: match.playedAt,
    endedAt: null,
    character: 'Cammy',
    matches: 5,
    wins: 3,
    losses: 2,
    ratingDelta: 30,
    lpDelta: 100,
    startRating: 1800,
    endRating: 1830,
    startLp: 12000,
    endLp: 12100
  }
  const sessionCard = buildSessionShareCard({
    accountName: '测试账号',
    kind: 'MR',
    rating: 1830,
    character: 'Cammy',
    session,
    rankName: 'High Master'
  })
  assert.equal(sessionCard.subtitle, '会话战绩')
  assert.equal(sessionCard.badge, 'MR +30')
  assert.equal(sessionCard.badgeTone, 'win')
  assert.equal(sessionCard.left.name, '测试账号')
  assert.equal(sessionCard.right.name, 'High Master')
  assert.deepEqual(
    sessionCard.stats.map((stat) => stat.value),
    ['5', '3W 2L', '60%', '+30']
  )
  assert.equal(sessionCard.replayId, null)

  const emptySessionCard = buildSessionShareCard({
    accountName: '',
    kind: 'LP',
    rating: null,
    session: null,
    recent: {
      matches: 4,
      wins: 2,
      losses: 2,
      winRate: 0.5,
      longestWinStreak: 2,
      longestLossStreak: 2
    }
  })
  assert.equal(emptySessionCard.badge, '本会话')
  assert.equal(emptySessionCard.left.name, '未选择账号')
  assert.equal(emptySessionCard.stats[2]?.value, '50%')
}

const testShareImage = (): void => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
  assert.equal(isPngBytes(png), true)
  assert.equal(isPngBytes(new Uint8Array([1, 2, 3])), false)
  assert.equal(isPngBytes(new Uint8Array([0x89, 0x50, 0x4e])), false)
  assert.equal(MAX_SHARE_IMAGE_BYTES, 15 * 1024 * 1024)

  assert.equal(normalizeShareFilename(undefined), 'sf6-share.png')
  assert.equal(normalizeShareFilename('sf6-match-123.png'), 'sf6-match-123.png')
  assert.equal(normalizeShareFilename('a/b\\c:d*.png'), 'a-b-c-d-.png')
  assert.equal(normalizeShareFilename('report.PNG'), 'report.png')
  assert.equal(normalizeShareFilename('   '), 'sf6-share.png')
  assert.ok(normalizeShareFilename('a'.repeat(200)).length <= 84)
}

const testSystemSettings = (): void => {
  assert.equal(CLOSE_TO_TRAY_SETTING_KEY, 'closeToTray')
  assert.equal(AUTO_LAUNCH_SETTING_KEY, 'autoLaunch')
  assert.equal(AUTO_LAUNCH_HIDDEN_FLAG, '--hidden')

  assert.equal(parseBooleanSetting('1'), true)
  assert.equal(parseBooleanSetting('0'), false)
  assert.equal(parseBooleanSetting(null), false)
  assert.equal(parseBooleanSetting(null, true), true)
  assert.equal(parseBooleanSetting('other'), false)
  assert.equal(parseBooleanSetting('other', true), true)

  assert.equal(shouldStartHidden(['app.exe'], true), false)
  assert.equal(shouldStartHidden(['app.exe', '--hidden'], false), false)
  assert.equal(shouldStartHidden(['app.exe', '--hidden'], true), true)

  assert.equal(shouldHideOnClose(true, true, false), true)
  assert.equal(shouldHideOnClose(false, true, false), false)
  assert.equal(shouldHideOnClose(true, false, false), false)
  assert.equal(shouldHideOnClose(true, true, true), false)
  assert.equal(shouldKeepRunningInTray(true, true), true)
  assert.equal(shouldKeepRunningInTray(true, false), false)
  assert.equal(shouldKeepRunningInTray(false, true), false)

  assert.deepEqual(buildAutoLaunchOptions(true, 'C:/App/sf6.exe', true), {
    openAtLogin: true,
    path: 'C:/App/sf6.exe',
    args: ['--hidden']
  })
  assert.deepEqual(buildAutoLaunchOptions(false, 'C:/App/sf6.exe', true), {
    openAtLogin: false,
    path: 'C:/App/sf6.exe',
    args: []
  })
  assert.deepEqual(buildAutoLaunchOptions(true, 'C:/electron.exe', false, 'C:/project'), {
    openAtLogin: true,
    path: 'C:/electron.exe',
    args: ['C:/project', '--hidden']
  })
  assert.deepEqual(buildAutoLaunchOptions(false, 'C:/electron.exe', false, 'C:/project'), {
    openAtLogin: false,
    path: 'C:/electron.exe',
    args: ['C:/project']
  })
}

const testGameAutomation = (): void => {
  assert.equal(GAME_PROCESS_NAME, 'StreetFighter6.exe')
  assert.equal(GAME_DETECT_SETTING_KEY, 'gameDetectEnabled')
  assert.equal(GAME_AUTO_SHOW_SETTING_KEY, 'gameAutoShow')
  assert.equal(GAME_AUTO_HIDE_SETTING_KEY, 'gameAutoHide')
  assert.equal(GAME_KEEP_OVERLAY_SETTING_KEY, 'gameKeepOverlay')

  const csv = '"StreetFighter6.exe","1234","Console","1","123,456 K"\r\n'
  assert.equal(parseTasklistOutput(csv), true)
  assert.equal(parseTasklistOutput('"streetfighter6.exe","1","Console","1","1 K"'), true)
  assert.equal(
    parseTasklistOutput('INFO: No tasks are running which match the specified criteria.'),
    false
  )
  assert.equal(parseTasklistOutput('"StreetFighter6Launcher.exe","1","Console","1","1 K"'), false)
  assert.equal(parseTasklistOutput(''), false)
  assert.equal(parseTasklistOutput('StreetFighter6.exe,1234,Console,1,1 K'), true)
  assert.equal(parseTasklistOutput(csv, 'Other.exe'), false)

  const defaults = parseGameAutomationConfig(() => null)
  assert.deepEqual(defaults, {
    enabled: false,
    autoShow: true,
    autoHide: true,
    keepOverlay: false
  })
  const configured = parseGameAutomationConfig((key) => {
    if (key === GAME_DETECT_SETTING_KEY) return '1'
    if (key === GAME_AUTO_SHOW_SETTING_KEY) return '0'
    if (key === GAME_AUTO_HIDE_SETTING_KEY) return '1'
    if (key === GAME_KEEP_OVERLAY_SETTING_KEY) return '1'
    return null
  })
  assert.equal(configured.enabled, true)
  assert.equal(configured.autoShow, false)
  assert.equal(configured.autoHide, true)
  assert.equal(configured.keepOverlay, true)

  const active = { enabled: true, autoShow: true, autoHide: true, keepOverlay: false }
  assert.equal(shouldShowChartForGameTransition(false, true, active), true)
  assert.equal(shouldShowChartForGameTransition(true, true, active), false)
  assert.equal(shouldShowChartForGameTransition(false, true, defaults), false)
  assert.equal(shouldShowChartForGameTransition(false, true, configured), false)
  assert.equal(shouldHideChartForGameTransition(true, false, active), true)
  assert.equal(shouldHideChartForGameTransition(false, false, active), false)
  assert.equal(shouldHideChartForGameTransition(true, false, defaults), false)
  assert.equal(
    shouldHideChartForGameTransition(true, false, { ...active, keepOverlay: true }),
    false
  )
  assert.equal(
    shouldHideChartForGameTransition(true, false, { ...active, autoHide: false }),
    false
  )
}

const testGameProcessMonitor = async (): Promise<void> => {
  const changes: boolean[] = []
  const results = [true, true, false, false, true]
  const monitor = new GameProcessMonitor({
    detect: async () => results.shift() ?? false,
    onChange: (running) => changes.push(running),
    intervalMs: 60_000
  })
  assert.equal(monitor.running, null)
  assert.equal(await monitor.poll(), true)
  assert.equal(await monitor.poll(), true)
  assert.equal(await monitor.poll(), false)
  assert.equal(await monitor.poll(), false)
  assert.equal(await monitor.poll(), true)
  assert.deepEqual(changes, [true, false, true])
  assert.equal(monitor.running, true)
  monitor.stop()
  assert.equal(monitor.running, null)

  const errors: unknown[] = []
  const failing = new GameProcessMonitor({
    detect: async () => {
      throw new Error('tasklist unavailable')
    },
    onChange: () => undefined,
    onError: (error) => errors.push(error),
    intervalMs: 60_000
  })
  assert.equal(await failing.poll(), null)
  assert.equal(errors.length, 1)
  assert.ok(errors[0] instanceof Error)
  failing.stop()
}

const testProxySettings = (): void => {
  assert.equal(BUCKLER_SESSION_PARTITION, 'persist:sf6-buckler')
  assert.equal(PROXY_MODE_SETTING_KEY, 'proxyMode')
  assert.equal(PROXY_URL_SETTING_KEY, 'proxyUrl')
  assert.equal(parseProxyMode('direct'), 'direct')
  assert.equal(parseProxyMode('custom'), 'custom')
  assert.equal(parseProxyMode('other'), 'system')
  assert.equal(parseProxyMode(null), 'system')

  assert.equal(normalizeProxyUrl('127.0.0.1:7890'), 'http://127.0.0.1:7890')
  assert.equal(normalizeProxyUrl('http://127.0.0.1:7890'), 'http://127.0.0.1:7890')
  assert.equal(normalizeProxyUrl('HTTP://LOCALHOST:8080/'), 'http://localhost:8080')
  assert.equal(normalizeProxyUrl('socks5://127.0.0.1:1080'), 'socks5://127.0.0.1:1080')
  assert.equal(normalizeProxyUrl('socks4://127.0.0.1:1080'), 'socks4://127.0.0.1:1080')
  assert.equal(normalizeProxyUrl(''), null)
  assert.equal(normalizeProxyUrl('   '), null)
  assert.equal(normalizeProxyUrl('ftp://127.0.0.1:21'), null)
  assert.equal(normalizeProxyUrl('http://127.0.0.1'), null)
  assert.equal(normalizeProxyUrl('http://user:pass@127.0.0.1:8080'), null)
  assert.equal(normalizeProxyUrl('http://127.0.0.1:8080/path'), null)
  assert.equal(normalizeProxyUrl('http://127.0.0.1:99999'), null)
  assert.equal(normalizeProxyUrl('not a url'), null)

  const getter = (values: Record<string, string>): ((key: string) => string | null) => {
    return (key) => values[key] ?? null
  }
  assert.deepEqual(parseProxyConfig(getter({})), { mode: 'system', proxyUrl: '' })
  assert.deepEqual(parseProxyConfig(getter({ proxyMode: 'direct' })), {
    mode: 'direct',
    proxyUrl: ''
  })
  assert.deepEqual(
    parseProxyConfig(
      getter({ proxyMode: 'custom', proxyUrl: 'socks5://127.0.0.1:1080' })
    ),
    { mode: 'custom', proxyUrl: 'socks5://127.0.0.1:1080' }
  )
  assert.deepEqual(
    parseProxyConfig(getter({ proxyMode: 'custom', proxyUrl: 'bad proxy' })),
    { mode: 'system', proxyUrl: '' }
  )
  assert.deepEqual(parseProxyConfig(getter({ proxyMode: 'custom' })), {
    mode: 'system',
    proxyUrl: ''
  })

  assert.deepEqual(toSessionProxyOptions({ mode: 'system', proxyUrl: '' }), {
    mode: 'system'
  })
  assert.deepEqual(toSessionProxyOptions({ mode: 'direct', proxyUrl: '' }), {
    mode: 'direct'
  })
  assert.deepEqual(
    toSessionProxyOptions({ mode: 'custom', proxyUrl: 'http://127.0.0.1:7890' }),
    {
      mode: 'fixed_servers',
      proxyRules: 'http://127.0.0.1:7890',
      proxyBypassRules: '<local>'
    }
  )

  assert.equal(
    proxyConfigEquals(
      { mode: 'custom', proxyUrl: 'http://127.0.0.1:7890' },
      { mode: 'custom', proxyUrl: 'http://127.0.0.1:7890' }
    ),
    true
  )
  assert.equal(
    proxyConfigEquals(
      { mode: 'system', proxyUrl: '' },
      { mode: 'direct', proxyUrl: '' }
    ),
    false
  )
  assert.equal(describeProxyConfig({ mode: 'system', proxyUrl: '' }), '跟随系统代理')
  assert.equal(describeProxyConfig({ mode: 'direct', proxyUrl: '' }), '不使用代理')
  assert.equal(
    describeProxyConfig({ mode: 'custom', proxyUrl: 'http://127.0.0.1:7890' }),
    '自定义代理（http://127.0.0.1:7890）'
  )
}

const testDisplayPreferences = (): void => {
  assert.equal(SETTINGS_WINDOW_MODE_KEY, 'settingsWindowMode')
  assert.equal(parseSettingsWindowMode(null), 'embedded')
  assert.equal(parseSettingsWindowMode('embedded'), 'embedded')
  assert.equal(parseSettingsWindowMode('separate'), 'separate')
  assert.equal(parseSettingsWindowMode('other'), 'embedded')

  assert.equal(UI_ZOOM_SETTING_KEY, 'uiZoomFactor')
  assert.equal(clampUiZoom(2), 1.5)
  assert.equal(clampUiZoom(0.2), 0.8)
  assert.equal(clampUiZoom(Number.NaN), 1)
  assert.equal(parseUiZoom(null), 1)
  assert.equal(parseUiZoom(''), 1)
  assert.equal(parseUiZoom('not-a-number'), 1)
  assert.equal(parseUiZoom('1.25'), 1.25)
  assert.equal(parseUiZoom('9'), 1.5)
  assert.equal(stepUiZoom(1, 0.1), 1.1)
  assert.equal(stepUiZoom(1.5, 0.1), 1.5)
  assert.equal(stepUiZoom(0.8, -0.1), 0.8)
  assert.equal(stepUiZoom(1, Number.NaN), 1)
  assert.equal(formatZoomPercent(1.1), '110%')
  assert.equal(formatZoomPercent(9), '150%')
  assert.equal(formatDpiScale(1), '100%')
  assert.equal(formatDpiScale(1.25), '125%')
  assert.equal(formatDpiScale(1.5), '150%')
  assert.equal(formatDpiScale(0), '100%')
  assert.equal(formatDpiScale(Number.NaN), '100%')

  assert.equal(IDLE_MEMORY_SETTING_KEY, 'idleMemoryOptimize')
  assert.equal(MEMORY_LAST_OPTIMIZE_SETTING_KEY, 'lastMemoryOptimizeAt')
  assert.equal(parseIdleMemoryEnabled(null), true)
  assert.equal(parseIdleMemoryEnabled('1'), true)
  assert.equal(parseIdleMemoryEnabled('0'), false)
  assert.equal(parseIdleMemoryEnabled('other'), true)

  const workArea = { x: 0, y: 0, width: 1920, height: 1040 }
  const defaultSize = { width: 1080, height: 720 }
  assert.deepEqual(centerBoundsInWorkArea(defaultSize, workArea), {
    x: 420,
    y: 160,
    width: 1080,
    height: 720
  })
  assert.deepEqual(resolveDisplayWindowBounds(null, defaultSize, workArea, 920, 620), {
    x: 420,
    y: 160,
    width: 1080,
    height: 720
  })

  const offscreen = { x: 1800, y: 900, width: 1400, height: 900 }
  assert.deepEqual(fitBoundsToWorkArea(offscreen, workArea, 920, 620), {
    x: 520,
    y: 140,
    width: 1400,
    height: 900
  })
  assert.deepEqual(
    fitBoundsToWorkArea({ x: 100, y: 100, width: 300, height: 200 }, workArea, 920, 620),
    { x: 100, y: 100, width: 920, height: 620 }
  )
  assert.deepEqual(
    fitBoundsToWorkArea(
      { x: 10, y: 20, width: 500, height: 400 },
      { x: 0, y: 0, width: 800, height: 600 },
      920,
      620
    ),
    { x: 0, y: 0, width: 800, height: 600 }
  )
  assert.deepEqual(
    fitBoundsToWorkArea(
      { x: -2500, y: -100, width: 1000, height: 700 },
      { x: -1920, y: 0, width: 1920, height: 1040 },
      920,
      620
    ),
    { x: -1920, y: 0, width: 1000, height: 700 }
  )
  assert.equal(displayRectsEqual({ x: 1, y: 2, width: 3, height: 4 }, { x: 1, y: 2, width: 3, height: 4 }), true)
  assert.equal(displayRectsEqual({ x: 1, y: 2, width: 3, height: 4 }, { x: 1, y: 2, width: 3, height: 5 }), false)
}

const testIdleMemoryScheduler = (): void => {
  let now = 1_000_000
  let idleSeconds = 0
  let optimizeCalls = 0
  const scheduler = new IdleMemoryScheduler({
    getIdleSeconds: () => idleSeconds,
    onOptimize: () => {
      optimizeCalls += 1
    },
    intervalMs: 60_000,
    idleThresholdSeconds: 300,
    cooldownMs: 30 * 60_000,
    now: () => now
  })

  assert.equal(scheduler.lastRunAt, null)
  idleSeconds = 120
  assert.equal(scheduler.tick(), false)
  idleSeconds = 300
  assert.equal(scheduler.tick(), true)
  assert.equal(optimizeCalls, 1)
  assert.equal(scheduler.lastRunAt, now)

  now += 10 * 60_000
  idleSeconds = 900
  assert.equal(scheduler.tick(), false)
  assert.equal(optimizeCalls, 1)

  now += 20 * 60_000
  assert.equal(scheduler.tick(), true)
  assert.equal(optimizeCalls, 2)

  scheduler.markOptimized(now)
  now += 29 * 60_000
  assert.equal(scheduler.tick(), false)
  now += 60_000
  idleSeconds = 0
  assert.equal(scheduler.tick(), false)
  idleSeconds = 300
  assert.equal(scheduler.tick(), true)
  assert.equal(optimizeCalls, 3)

  scheduler.start()
  scheduler.start()
  scheduler.stop()
  scheduler.stop()

  const failing = new IdleMemoryScheduler({
    getIdleSeconds: () => {
      throw new Error('idle time unavailable')
    },
    onOptimize: () => {
      throw new Error('should not optimize')
    },
    idleThresholdSeconds: 1,
    cooldownMs: 0,
    now: () => 1
  })
  assert.equal(failing.tick(), false)
  assert.equal(failing.lastRunAt, null)
}

const main = async (): Promise<void> => {
  testProLayout()
  testShareCard()
  testShareImage()
  testSystemSettings()
  testGameAutomation()
  await testGameProcessMonitor()
  testProxySettings()
  testDisplayPreferences()
  testIdleMemoryScheduler()
  console.log('[phase3-selftest] OK')
}

main().catch((error) => {
  console.error('[phase3-selftest] FAILED:', error)
  process.exitCode = 1
})
