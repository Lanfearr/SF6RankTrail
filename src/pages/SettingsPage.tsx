import { useEffect, useMemo, useState } from 'react'
import type {
  AutoBackupStatus,
  ChartMode,
  DisplayInfo,
  MemoryStatus,
  NetworkTestResult,
  ProxyStatus,
  UpdateCheckResult,
  UpdateProgress
} from '@shared/types'
import {
  IDLE_MEMORY_SETTING_KEY,
  SETTINGS_WINDOW_MODE_KEY,
  UI_ZOOM_DEFAULT,
  formatDpiScale,
  formatZoomPercent,
  parseIdleMemoryEnabled,
  parseSettingsWindowMode,
  type SettingsWindowMode
} from '@shared/displaySettings'
import {
  PROXY_MODE_SETTING_KEY,
  PROXY_URL_SETTING_KEY,
  describeProxyConfig,
  normalizeProxyUrl,
  parseProxyMode,
  type ProxyMode
} from '@shared/proxySettings'
import { parseRecentTargets, RECENT_TARGETS_SETTING_KEY } from '@shared/recentTargets'
import {
  AUTO_LAUNCH_SETTING_KEY,
  CLOSE_TO_TRAY_SETTING_KEY,
  GAME_AUTO_HIDE_SETTING_KEY,
  GAME_AUTO_SHOW_SETTING_KEY,
  GAME_DETECT_SETTING_KEY,
  GAME_KEEP_OVERLAY_SETTING_KEY,
  parseBooleanSetting
} from '@shared/systemSettings'
import { PageHeader } from '../components/Page'
import {
  parseReviewTagOptions,
  PRESET_REVIEW_TAGS,
  REVIEW_TAG_OPTIONS_KEY,
  serializeReviewTagOptions
} from '../lib/reviewTags'
import { useAppStore } from '../store/useAppStore'

const fileSize = (bytes: number | null): string => {
  if (!bytes || bytes <= 0) return '未知大小'
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

const updatePhaseText = (progress: UpdateProgress): string => {
  if (progress.phase === 'verifying') return '正在校验安装包…'
  if (progress.phase === 'ready') return '安装包已就绪'
  if (progress.phase === 'installing') return '正在启动安装向导…'
  if (progress.phase === 'error') return progress.message
  return `正在下载… ${progress.percent}%`
}

export function SettingsPage({ standalone = false }: { standalone?: boolean } = {}) {
  const players = useAppStore((state) => state.players)
  const activeShortId = useAppStore((state) => state.activeShortId)
  const sync = useAppStore((state) => state.sync)
  const setActive = useAppStore((state) => state.setActive)
  const addPlayer = useAppStore((state) => state.addPlayer)
  const removePlayer = useAppStore((state) => state.removePlayer)
  const login = useAppStore((state) => state.login)
  const start = useAppStore((state) => state.start)
  const stop = useAppStore((state) => state.stop)
  const refresh = useAppStore((state) => state.refresh)

  const [cfn, setCfn] = useState('')
  const [nickname, setNickname] = useState('')
  const [intervalMs, setIntervalMs] = useState('20000')
  const [syncCasual, setSyncCasual] = useState(false)
  const [syncCustom, setSyncCustom] = useState(false)
  const [antiTiltEnabled, setAntiTiltEnabled] = useState(true)
  const [antiTiltThreshold, setAntiTiltThreshold] = useState('3')
  const [antiTiltWindowMinutes, setAntiTiltWindowMinutes] = useState('60')
  const [antiTiltCooldownMinutes, setAntiTiltCooldownMinutes] = useState('15')
  const [recentTargets, setRecentTargets] = useState<string[]>([])
  const [reviewTags, setReviewTags] = useState<string[]>(PRESET_REVIEW_TAGS)
  const [reviewPopupEnabled, setReviewPopupEnabled] = useState(true)
  const [newReviewTag, setNewReviewTag] = useState('')
  const [chartMode, setChartMode] = useState<ChartMode>('mini')
  const [alwaysOnTop, setAlwaysOnTop] = useState(true)
  const [opacity, setOpacity] = useState(1)
  const [closeToTray, setCloseToTray] = useState(false)
  const [autoLaunch, setAutoLaunch] = useState(false)
  const [gameDetect, setGameDetect] = useState(false)
  const [gameAutoShow, setGameAutoShow] = useState(true)
  const [gameAutoHide, setGameAutoHide] = useState(true)
  const [gameKeepOverlay, setGameKeepOverlay] = useState(false)
  const [proxyMode, setProxyMode] = useState<ProxyMode>('system')
  const [proxyUrl, setProxyUrl] = useState('')
  const [proxyStatus, setProxyStatus] = useState<ProxyStatus | null>(null)
  const [proxyPromptDismissed, setProxyPromptDismissed] = useState(false)
  const [networkTest, setNetworkTest] = useState<NetworkTestResult | null>(null)
  const [testingNetwork, setTestingNetwork] = useState(false)
  const [settingsWindowMode, setSettingsWindowMode] = useState<SettingsWindowMode>('embedded')
  const [uiZoom, setUiZoom] = useState(1)
  const [displayInfo, setDisplayInfo] = useState<DisplayInfo | null>(null)
  const [idleMemoryEnabled, setIdleMemoryEnabled] = useState(true)
  const [memoryStatus, setMemoryStatus] = useState<MemoryStatus | null>(null)
  const [optimizingMemory, setOptimizingMemory] = useState(false)
  const [autoBackup, setAutoBackup] = useState(true)
  const [backupStatus, setBackupStatus] = useState<AutoBackupStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [version, setVersion] = useState('')
  const [updateState, setUpdateState] = useState<UpdateCheckResult | null>(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [installingUpdate, setInstallingUpdate] = useState(false)
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null)

  const active = useMemo(
    () => players.find((player) => player.shortId === activeShortId) ?? null,
    [players, activeShortId]
  )
  const running = sync.state === 'syncing'

  const loadBackupStatus = async (): Promise<void> => {
    const status = await window.api.autoBackupStatus()
    setBackupStatus(status)
    setAutoBackup(status.enabled)
  }

  const applyAutoBackup = async (value: boolean): Promise<void> => {
    setAutoBackup(value)
    await window.api.setSetting('autoBackup', value ? '1' : '0')
    await loadBackupStatus()
    setMessage(value ? '自动备份已启用' : '自动备份已关闭')
  }

  const runBackup = async (): Promise<void> => {
    setBusy(true)
    try {
      const result = await window.api.runAutoBackup()
      await loadBackupStatus()
      setMessage(result.ok ? `已备份到 ${result.path}` : result.message ?? '备份失败')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    void window.api.getSetting('syncIntervalMs').then((value) => {
      if (value) setIntervalMs(value)
    })
    void Promise.all([
      window.api.getSetting('syncCasual'),
      window.api.getSetting('syncCustom')
    ]).then(([casualValue, customValue]) => {
      setSyncCasual(casualValue === '1')
      setSyncCustom(customValue === '1')
    })
    void Promise.all([
      window.api.getSetting('chartMode'),
      window.api.getSetting('chartAlwaysOnTop')
    ]).then(([modeValue, topValue]) => {
      const nextMode = modeValue === 'pro' ? 'pro' : 'mini'
      setChartMode(nextMode)
      if (topValue === '1') setAlwaysOnTop(true)
      else if (topValue === '0') setAlwaysOnTop(false)
      else setAlwaysOnTop(nextMode === 'mini')
    })
    void window.api.getSetting('chartOpacity').then((value) => {
      const next = Number(value)
      if (Number.isFinite(next)) setOpacity(Math.min(1, Math.max(0.2, next)))
    })
    void Promise.all([
      window.api.getSetting(CLOSE_TO_TRAY_SETTING_KEY),
      window.api.getSetting(AUTO_LAUNCH_SETTING_KEY)
    ]).then(([closeValue, launchValue]) => {
      setCloseToTray(parseBooleanSetting(closeValue))
      setAutoLaunch(parseBooleanSetting(launchValue))
    })
    void Promise.all([
      window.api.getSetting(GAME_DETECT_SETTING_KEY),
      window.api.getSetting(GAME_AUTO_SHOW_SETTING_KEY),
      window.api.getSetting(GAME_AUTO_HIDE_SETTING_KEY),
      window.api.getSetting(GAME_KEEP_OVERLAY_SETTING_KEY)
    ]).then(([detectValue, showValue, hideValue, keepValue]) => {
      setGameDetect(parseBooleanSetting(detectValue))
      setGameAutoShow(parseBooleanSetting(showValue, true))
      setGameAutoHide(parseBooleanSetting(hideValue, true))
      setGameKeepOverlay(parseBooleanSetting(keepValue))
    })
    void Promise.all([
      window.api.getSetting(PROXY_MODE_SETTING_KEY),
      window.api.getSetting(PROXY_URL_SETTING_KEY)
    ]).then(([modeValue, urlValue]) => {
      setProxyMode(parseProxyMode(modeValue))
      setProxyUrl(urlValue ?? '')
    })
    void window.api.networkStatus().then(setProxyStatus)
    void window.api
      .getSetting(SETTINGS_WINDOW_MODE_KEY)
      .then((value) => setSettingsWindowMode(parseSettingsWindowMode(value)))
    void window.api.getUiZoom().then(setUiZoom)
    void window.api.getDisplayInfo().then(setDisplayInfo)
    void window.api
      .getSetting(IDLE_MEMORY_SETTING_KEY)
      .then((value) => setIdleMemoryEnabled(parseIdleMemoryEnabled(value)))
    void window.api.memoryStatus().then(setMemoryStatus)
    void Promise.all([
      window.api.getSetting('antiTiltEnabled'),
      window.api.getSetting('antiTiltThreshold'),
      window.api.getSetting('antiTiltWindowMinutes'),
      window.api.getSetting('antiTiltCooldownMinutes'),
      window.api.getSetting(RECENT_TARGETS_SETTING_KEY),
      window.api.getSetting(REVIEW_TAG_OPTIONS_KEY),
      window.api.getSetting('reviewPopupEnabled')
    ]).then(
      ([
        enabledValue,
        thresholdValue,
        windowValue,
        cooldownValue,
        targetsValue,
        tagOptionsValue,
        popupValue
      ]) => {
        setAntiTiltEnabled(enabledValue !== '0')
        if (thresholdValue) setAntiTiltThreshold(thresholdValue)
        if (windowValue) setAntiTiltWindowMinutes(windowValue)
        if (cooldownValue) setAntiTiltCooldownMinutes(cooldownValue)
        setRecentTargets(parseRecentTargets(targetsValue))
        setReviewTags(parseReviewTagOptions(tagOptionsValue))
        setReviewPopupEnabled(popupValue !== '0')
      }
    )
    void loadBackupStatus()
    void window.api.getVersion().then(setVersion)
    void window.api.getUpdateState().then((state) => {
      if (state) setUpdateState(state)
    })
    const offUpdateProgress = window.api.onUpdateProgress((progress) =>
      setUpdateProgress(progress)
    )
    const offUiZoom = window.api.onUiZoomChanged(setUiZoom)
    return () => {
      offUpdateProgress()
      offUiZoom()
    }
  }, [])

  const run = async (action: () => Promise<unknown>, label?: string): Promise<void> => {
    setBusy(true)
    if (label) setMessage(label)
    try {
      await action()
    } finally {
      setBusy(false)
    }
  }

  const submitPlayer = async (): Promise<void> => {
    const value = cfn.trim()
    if (!value) return
    await addPlayer(value, nickname.trim() || undefined)
    setCfn('')
    setNickname('')
    setMessage('账号已添加')
    const targetsValue = await window.api.getSetting(RECENT_TARGETS_SETTING_KEY)
    setRecentTargets(parseRecentTargets(targetsValue))
  }

  const applyAntiTiltEnabled = async (value: boolean): Promise<void> => {
    setAntiTiltEnabled(value)
    await window.api.setSetting('antiTiltEnabled', value ? '1' : '0')
  }

  const saveAntiTiltConfig = async (): Promise<void> => {
    const clamp = (raw: string, min: number, max: number, fallback: number): number => {
      const value = Number(raw)
      if (!Number.isFinite(value)) return fallback
      return Math.max(min, Math.min(max, Math.round(value)))
    }
    const threshold = clamp(antiTiltThreshold, 2, 10, 3)
    const windowMinutes = clamp(antiTiltWindowMinutes, 5, 240, 60)
    const cooldownMinutes = clamp(antiTiltCooldownMinutes, 1, 180, 15)
    setAntiTiltThreshold(String(threshold))
    setAntiTiltWindowMinutes(String(windowMinutes))
    setAntiTiltCooldownMinutes(String(cooldownMinutes))
    await Promise.all([
      window.api.setSetting('antiTiltThreshold', String(threshold)),
      window.api.setSetting('antiTiltWindowMinutes', String(windowMinutes)),
      window.api.setSetting('antiTiltCooldownMinutes', String(cooldownMinutes))
    ])
    setMessage('防连败提醒设置已保存')
  }

  const saveReviewTags = async (tags: string[]): Promise<void> => {
    setReviewTags(tags)
    await window.api.setSetting(REVIEW_TAG_OPTIONS_KEY, serializeReviewTagOptions(tags))
  }

  const addReviewTag = async (): Promise<void> => {
    const tag = newReviewTag.trim().slice(0, 40)
    if (!tag) return
    if (!reviewTags.includes(tag)) await saveReviewTags([...reviewTags, tag])
    setNewReviewTag('')
  }

  const applyReviewPopupEnabled = async (value: boolean): Promise<void> => {
    setReviewPopupEnabled(value)
    await window.api.setSetting('reviewPopupEnabled', value ? '1' : '0')
  }

  const applyInterval = async (): Promise<void> => {
    const value = Number(intervalMs)
    if (!Number.isFinite(value)) return
    await window.api.setSetting('syncIntervalMs', String(Math.max(15_000, Math.min(120_000, value))))
    await refresh()
    setMessage('同步间隔已保存')
  }

  const applyChartMode = (mode: ChartMode): void => {
    setChartMode(mode)
    window.api.chartSetMode(mode)
    void window.api.getSetting('chartAlwaysOnTop').then((value) => {
      if (value !== '1' && value !== '0') setAlwaysOnTop(mode === 'mini')
    })
  }

  const applyAlwaysOnTop = (value: boolean): void => {
    setAlwaysOnTop(value)
    window.api.chartSetAlwaysOnTop(value)
  }

  const applyOpacity = (value: number): void => {
    setOpacity(value)
    window.api.chartSetOpacity(value)
  }

  const applyCloseToTray = async (value: boolean): Promise<void> => {
    setCloseToTray(value)
    await window.api.setSetting(CLOSE_TO_TRAY_SETTING_KEY, value ? '1' : '0')
    setMessage(value ? '关闭主窗口时将最小化到系统托盘' : '关闭主窗口时将退出应用')
  }

  const applyAutoLaunch = async (value: boolean): Promise<void> => {
    setAutoLaunch(value)
    await window.api.setSetting(AUTO_LAUNCH_SETTING_KEY, value ? '1' : '0')
    setMessage(value ? '已开启开机自动启动（启动时隐藏到托盘）' : '已关闭开机自动启动')
  }

  const applyGameDetect = async (value: boolean): Promise<void> => {
    setGameDetect(value)
    await window.api.setSetting(GAME_DETECT_SETTING_KEY, value ? '1' : '0')
    setMessage(value ? '已开启游戏进程检测' : '已关闭游戏进程检测')
  }

  const applyGameAutoShow = async (value: boolean): Promise<void> => {
    setGameAutoShow(value)
    await window.api.setSetting(GAME_AUTO_SHOW_SETTING_KEY, value ? '1' : '0')
  }

  const applyGameAutoHide = async (value: boolean): Promise<void> => {
    setGameAutoHide(value)
    await window.api.setSetting(GAME_AUTO_HIDE_SETTING_KEY, value ? '1' : '0')
  }

  const applyGameKeepOverlay = async (value: boolean): Promise<void> => {
    setGameKeepOverlay(value)
    await window.api.setSetting(GAME_KEEP_OVERLAY_SETTING_KEY, value ? '1' : '0')
  }

  const saveProxy = async (): Promise<void> => {
    let nextUrl = proxyUrl.trim()
    if (proxyMode === 'custom') {
      const normalized = normalizeProxyUrl(proxyUrl)
      if (!normalized) {
        setMessage('请输入有效的代理地址，例如 http://127.0.0.1:7890')
        return
      }
      nextUrl = normalized
      setProxyUrl(normalized)
    }
    await window.api.setSetting(PROXY_MODE_SETTING_KEY, proxyMode)
    await window.api.setSetting(PROXY_URL_SETTING_KEY, nextUrl)
    const nextStatus = await window.api.networkStatus()
    setProxyStatus(nextStatus)
    setProxyPromptDismissed(false)
    setMessage(nextStatus.restartRequired ? '代理设置已保存，重启应用后生效' : '代理设置已保存')
  }

  const runNetworkTest = async (): Promise<void> => {
    setTestingNetwork(true)
    try {
      setNetworkTest(await window.api.testNetwork())
    } catch (error) {
      setNetworkTest({
        ok: false,
        status: null,
        latencyMs: null,
        message: error instanceof Error ? error.message : String(error),
        testedAt: Date.now(),
        usedProxy: proxyStatus?.applied ?? { mode: 'system', proxyUrl: '' }
      })
    } finally {
      setTestingNetwork(false)
    }
  }

  const applySettingsWindowMode = async (value: boolean): Promise<void> => {
    const next: SettingsWindowMode = value ? 'separate' : 'embedded'
    setSettingsWindowMode(next)
    await window.api.setSetting(SETTINGS_WINDOW_MODE_KEY, next)
    setMessage(next === 'separate' ? '设置页将在独立窗口中打开' : '设置页将嵌入主窗口')
  }

  const changeUiZoom = async (delta: number): Promise<void> => {
    const next = await window.api.adjustUiZoom(delta)
    setUiZoom(next)
  }

  const resetUiZoom = async (): Promise<void> => {
    const next = await window.api.setUiZoom(UI_ZOOM_DEFAULT)
    setUiZoom(next)
    setMessage('界面缩放已重置为 100%')
  }

  const applyIdleMemory = async (value: boolean): Promise<void> => {
    setIdleMemoryEnabled(value)
    await window.api.setSetting(IDLE_MEMORY_SETTING_KEY, value ? '1' : '0')
    setMessage(value ? '已开启空闲内存优化' : '已关闭空闲内存优化')
  }

  const optimizeMemoryNow = async (): Promise<void> => {
    setOptimizingMemory(true)
    try {
      const result = await window.api.optimizeMemory()
      setMemoryStatus(await window.api.memoryStatus())
      const total = result.clearedLeagueEntries + result.clearedPlayDataEntries
      setMessage(`内存优化完成：清理 ${total} 项临时缓存`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setOptimizingMemory(false)
    }
  }

  const checkUpdates = async (): Promise<void> => {
    setCheckingUpdate(true)
    setUpdateProgress(null)
    try {
      const result = await window.api.checkForUpdates(true)
      setUpdateState(result)
    } finally {
      setCheckingUpdate(false)
    }
  }

  const installUpdate = async (): Promise<void> => {
    setInstallingUpdate(true)
    setUpdateProgress(null)
    try {
      const result = await window.api.downloadAndInstallUpdate()
      if (!result.ok && result.message) setMessage(result.message)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setInstallingUpdate(false)
    }
  }

  const overlayUrl = active
    ? `http://127.0.0.1:8765/overlay?player=${encodeURIComponent(
        active.cfn && active.cfn !== active.shortId ? active.cfn : active.shortId
      )}`
    : 'http://127.0.0.1:8765/overlay'

  return (
    <div className="page">
      <PageHeader
        title="设置"
        subtitle={
          standalone
            ? '独立设置窗口 · 账号、同步、图表、系统与显示设置'
            : '账号、同步、图表窗口、系统托盘与 OBS 叠加层'
        }
      />

      <div className="settings-grid">
        <section className="card">
          <div className="card-header">
            <h2>账号</h2>
            <span className="badge">{players.length} 个</span>
          </div>
          <div className="player-tags">
            {players.length === 0 && <span className="muted">暂无账号</span>}
            {players.map((player) => {
              const accountName =
                player.displayName ?? (player.cfn && player.cfn !== player.shortId ? player.cfn : null)
              const label = accountName ?? player.shortId
              return (
                <div
                  key={player.shortId}
                  className={player.shortId === activeShortId ? 'player-tag active' : 'player-tag'}
                  title={player.shortId}
                  onClick={() => setActive(player.shortId)}
                >
                  <button
                    type="button"
                    className="tag-remove"
                    title="删除账号"
                    aria-label={`删除 ${label}`}
                    disabled={busy}
                    onClick={(event) => {
                      event.stopPropagation()
                      void run(() => removePlayer(player.shortId))
                    }}
                  >
                    ×
                  </button>
                  <span className="tag-name">{label}</span>
                  {accountName && <span className="tag-id">{player.shortId}</span>}
                </div>
              )
            })}
          </div>

          <div className="add-player">
            <input
              className="input"
              placeholder="CFN 或 short_id"
              value={cfn}
              onChange={(event) => setCfn(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submitPlayer()
              }}
            />
            <div className="row">
              <input
                className="input"
                placeholder="昵称（可选）"
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void submitPlayer()
                }}
              />
              <button className="btn" disabled={busy} onClick={() => void submitPlayer()}>
                添加
              </button>
            </div>
          </div>
          {recentTargets.length > 0 && (
            <div className="recent-targets">
              <span className="muted small">最近追踪：</span>
              <div className="recent-target-list">
                {recentTargets.map((target) => (
                  <button
                    key={target}
                    type="button"
                    className="tag-chip"
                    title={`填入 ${target}`}
                    onClick={() => setCfn(target)}
                  >
                    {target}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button className="btn primary" disabled={busy} onClick={() => void run(login)}>
            登录 CAPCOM ID
          </button>
        </section>

        <section className="card">
          <div className="card-header">
            <h2>同步</h2>
            <span className={running ? 'badge active' : 'badge'}>{sync.state}</span>
          </div>
          <p className="muted">{sync.message ?? '登录后自动开始同步'}</p>
          <div className="button-row">
            <button className="btn primary" disabled={busy || running} onClick={() => void run(start)}>
              开始同步
            </button>
            <button className="btn" disabled={busy || !running} onClick={() => void run(stop)}>
              停止同步
            </button>
          </div>
          <div className="row">
            <label className="label">间隔 (ms)</label>
            <input
              className="input compact"
              value={intervalMs}
              onChange={(event) => setIntervalMs(event.target.value)}
            />
            <button className="btn" onClick={() => void applyInterval()}>
              应用
            </button>
          </div>
          <span className="muted small">允许范围 15000–120000 ms</span>
          <div className="check-group">
            <label className="check-row">
              <input type="checkbox" checked disabled />
              <span>排位（始终同步）</span>
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={syncCasual}
                onChange={(event) => {
                  const value = event.target.checked
                  setSyncCasual(value)
                  void window.api.setSetting('syncCasual', value ? '1' : '0')
                }}
              />
              <span>同步休闲对局（每 5 分钟最多检查一次）</span>
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={syncCustom}
                onChange={(event) => {
                  const value = event.target.checked
                  setSyncCustom(value)
                  void window.api.setSetting('syncCustom', value ? '1' : '0')
                }}
              />
              <span>同步自定义房间对局（每 5 分钟最多检查一次）</span>
            </label>
          </div>
          <span className="muted small">
            多模式为按需开启；开启后会增加 Buckler 请求数量。
          </span>
        </section>

        <section className="card anti-tilt-card">
          <div className="card-header">
            <h2>防连败提醒</h2>
            <span className={antiTiltEnabled ? 'badge active' : 'badge'}>
              {antiTiltEnabled ? '已启用' : '已关闭'}
            </span>
          </div>
          <label className="check-row">
            <input
              type="checkbox"
              checked={antiTiltEnabled}
              onChange={(event) => void applyAntiTiltEnabled(event.target.checked)}
            />
            <span>连续失败时在右下角弹出提醒（不抢占游戏焦点）</span>
          </label>
          <div className="row">
            <label className="label">连败场次</label>
            <input
              className="input compact"
              value={antiTiltThreshold}
              onChange={(event) => setAntiTiltThreshold(event.target.value)}
            />
            <label className="label">时间窗口（分钟）</label>
            <input
              className="input compact"
              value={antiTiltWindowMinutes}
              onChange={(event) => setAntiTiltWindowMinutes(event.target.value)}
            />
          </div>
          <div className="row">
            <label className="label">冷却（分钟）</label>
            <input
              className="input compact"
              value={antiTiltCooldownMinutes}
              onChange={(event) => setAntiTiltCooldownMinutes(event.target.value)}
            />
            <button className="btn" onClick={() => void saveAntiTiltConfig()}>
              保存
            </button>
            <button className="btn" onClick={() => void window.api.previewAntiTilt()}>
              测试提醒
            </button>
          </div>
          <span className="muted small">
            仅统计新同步到的对局；导入历史数据不会触发提醒。
          </span>
        </section>

        <section className="card review-tags-card">
          <div className="card-header">
            <h2>复盘标签</h2>
            <button
              className="btn small"
              onClick={() => void saveReviewTags([...PRESET_REVIEW_TAGS])}
            >
              恢复预置
            </button>
          </div>
          <label className="check-row">
            <input
              type="checkbox"
              checked={reviewPopupEnabled}
              onChange={(event) => void applyReviewPopupEnabled(event.target.checked)}
            />
            <span>同步后显示复盘弹窗入口（预留）</span>
          </label>
          <div className="review-tag-options">
            {reviewTags.length === 0 && <span className="muted small">暂无标签，点击“恢复预置”添加。</span>}
            {reviewTags.map((tag) => (
              <span key={tag} className="review-tag-option">
                <span>{tag}</span>
                <button
                  type="button"
                  title={`删除标签 ${tag}`}
                  aria-label={`删除标签 ${tag}`}
                  onClick={() => void saveReviewTags(reviewTags.filter((entry) => entry !== tag))}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="row">
            <input
              className="input compact"
              placeholder="自定义标签"
              value={newReviewTag}
              onChange={(event) => setNewReviewTag(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void addReviewTag()
              }}
            />
            <button className="btn" onClick={() => void addReviewTag()}>
              添加标签
            </button>
          </div>
          <span className="muted small">
            预置：{PRESET_REVIEW_TAGS.join('、')}。标签按账号隔离，可随时删除或补充。
          </span>
        </section>

        <section className="card">
          <div className="card-header">
            <h2>自动备份</h2>
            <span className={autoBackup ? 'badge active' : 'badge'}>
              {autoBackup ? '已启用' : '已关闭'}
            </span>
          </div>
          <label className="check-row">
            <input
              type="checkbox"
              checked={autoBackup}
              onChange={(event) => void applyAutoBackup(event.target.checked)}
            />
            <span>每 24 小时自动备份数据库</span>
          </label>
          <p className="muted small">保留最近 14 份，保存在应用数据目录的 backups 文件夹。</p>
          <div className="button-row">
            <button className="btn" disabled={busy} onClick={() => void runBackup()}>
              立即备份
            </button>
          </div>
          {backupStatus && (
            <div className="kv-list compact">
              <div>
                <span>备份目录</span>
                <strong className="truncate" title={backupStatus.directory}>
                  {backupStatus.directory}
                </strong>
              </div>
              <div>
                <span>已有备份</span>
                <strong>{backupStatus.files} 份</strong>
              </div>
              <div>
                <span>上次备份</span>
                <strong>
                  {backupStatus.lastAt ? new Date(backupStatus.lastAt).toLocaleString() : '—'}
                </strong>
              </div>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h2>图表窗口</h2>
            <button className="btn" onClick={() => window.api.openChart()}>
              打开图表
            </button>
          </div>
          <div className="row">
            <label className="label">默认模式</label>
            <select
              className="select"
              value={chartMode}
              onChange={(event) => applyChartMode(event.target.value as ChartMode)}
            >
              <option value="mini">Mini</option>
              <option value="pro">Pro（最近 20 场）</option>
            </select>
          </div>
          <label className="check-row">
            <input
              type="checkbox"
              checked={alwaysOnTop}
              onChange={(event) => applyAlwaysOnTop(event.target.checked)}
            />
            <span>图表窗口置顶</span>
          </label>
          <div className="row">
            <label className="label">不透明度</label>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(event) => applyOpacity(Number(event.target.value))}
            />
            <span className="muted">{Math.round(opacity * 100)}%</span>
          </div>
        </section>

        <section className="card system-card">
          <div className="card-header">
            <h2>系统集成</h2>
            <span className={closeToTray ? 'badge active' : 'badge'}>
              {closeToTray ? '后台运行' : '关闭即退出'}
            </span>
          </div>
          <label className="check-row">
            <input
              type="checkbox"
              checked={closeToTray}
              onChange={(event) => void applyCloseToTray(event.target.checked)}
            />
            <span>关闭主窗口时最小化到系统托盘（后台继续同步）</span>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={autoLaunch}
              onChange={(event) => void applyAutoLaunch(event.target.checked)}
            />
            <span>开机自动启动（启动时隐藏到系统托盘）</span>
          </label>
          <p className="muted small">
            托盘菜单可打开主窗口、Mini / Pro 图表或退出应用。关闭到托盘后请从托盘菜单退出。
          </p>
        </section>

        <section className="card game-automation-card">
          <div className="card-header">
            <h2>游戏联动</h2>
            <span className={gameDetect ? 'badge active' : 'badge'}>
              {gameDetect ? '检测中' : '已关闭'}
            </span>
          </div>
          <label className="check-row">
            <input
              type="checkbox"
              checked={gameDetect}
              onChange={(event) => void applyGameDetect(event.target.checked)}
            />
            <span>检测《街头霸王 6》进程（StreetFighter6.exe，默认关闭）</span>
          </label>
          <div className="game-automation-options">
            <label className="check-row">
              <input
                type="checkbox"
                checked={gameAutoShow}
                onChange={(event) => void applyGameAutoShow(event.target.checked)}
              />
              <span>游戏启动时自动显示图表（按默认 Mini / Pro 模式，不抢占焦点）</span>
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={gameAutoHide}
                onChange={(event) => void applyGameAutoHide(event.target.checked)}
              />
              <span>游戏退出时自动隐藏图表</span>
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={gameKeepOverlay}
                onChange={(event) => void applyGameKeepOverlay(event.target.checked)}
              />
              <span>游戏退出后保持悬浮窗可见（覆盖自动隐藏）</span>
            </label>
          </div>
          <p className="muted small">
            每 3 秒通过系统 tasklist 检测进程，不读取或修改游戏。检测关闭时以上联动均不生效。
          </p>
        </section>

        <section className="card network-proxy-card">
          <div className="card-header">
            <h2>网络与代理</h2>
            <span className="badge">Buckler 同步</span>
          </div>
          <div className="row">
            <label className="label">代理模式</label>
            <select
              className="select proxy-mode-select"
              value={proxyMode}
              onChange={(event) => setProxyMode(event.target.value as ProxyMode)}
            >
              <option value="system">跟随系统代理</option>
              <option value="direct">不使用代理</option>
              <option value="custom">自定义代理</option>
            </select>
          </div>
          <div className="row">
            <label className="label">代理地址</label>
            <input
              className="input proxy-url-input"
              disabled={proxyMode !== 'custom'}
              placeholder="http://127.0.0.1:7890 或 socks5://127.0.0.1:1080"
              value={proxyUrl}
              onChange={(event) => setProxyUrl(event.target.value)}
            />
          </div>
          <div className="button-row">
            <button className="btn primary proxy-save-btn" onClick={() => void saveProxy()}>
              保存代理设置
            </button>
            <button
              className="btn network-test-btn"
              disabled={testingNetwork}
              onClick={() => void runNetworkTest()}
            >
              {testingNetwork ? '测试中…' : '测试 Buckler 连接'}
            </button>
          </div>

          {proxyStatus && (
            <div className="proxy-status-line">
              <span className="muted small">
                当前生效：{describeProxyConfig(proxyStatus.applied)}
              </span>
              {proxyStatus.restartRequired && <span className="badge active">待重启</span>}
            </div>
          )}

          {proxyStatus?.restartRequired && !proxyPromptDismissed && (
            <div className="proxy-restart-prompt" role="status">
              <span>代理设置已保存，重启应用后生效。</span>
              <div className="button-row">
                <button
                  className="btn primary small proxy-restart-now"
                  onClick={() => window.api.relaunchApp()}
                >
                  立即重启
                </button>
                <button
                  className="btn small proxy-restart-later"
                  onClick={() => {
                    setProxyPromptDismissed(true)
                    setMessage('代理设置将在下次启动时生效')
                  }}
                >
                  稍后（下次启动生效）
                </button>
              </div>
            </div>
          )}

          {networkTest && (
            <div
              className={
                networkTest.ok
                  ? 'network-test-result ok'
                  : 'network-test-result error'
              }
              data-network-ok={networkTest.ok ? 'true' : 'false'}
            >
              <strong>{networkTest.ok ? '连接正常' : '连接失败'}</strong>
              <span>
                {networkTest.ok
                  ? `HTTP ${networkTest.status ?? '—'} · ${networkTest.latencyMs ?? '—'} ms`
                  : networkTest.message}
              </span>
            </div>
          )}

          <p className="muted small">
            代理仅作用于应用内 Buckler 同步与网络测试使用的 Electron 会话；外部 Chrome 登录窗口使用
            Chrome 自身代理设置，软件更新下载使用系统网络，均不受此设置影响。
          </p>
        </section>

        <section className="card display-settings-card">
          <div className="card-header">
            <h2>设置窗口与显示</h2>
            <span className="badge">
              {settingsWindowMode === 'separate' ? '独立窗口' : '嵌入主窗口'}
            </span>
          </div>
          <label className="check-row">
            <input
              type="checkbox"
              checked={settingsWindowMode === 'separate'}
              onChange={(event) => void applySettingsWindowMode(event.target.checked)}
            />
            <span>设置页使用独立窗口打开（从主导航点击“设置”时生效）</span>
          </label>
          <div className="button-row">
            <button className="btn settings-window-open" onClick={() => window.api.openSettingsWindow()}>
              在独立窗口打开设置
            </button>
          </div>
          <div className="zoom-control-row">
            <label className="label">界面缩放</label>
            <button
              className="btn small zoom-out-btn"
              aria-label="缩小界面"
              onClick={() => void changeUiZoom(-0.1)}
            >
              −
            </button>
            <strong className="zoom-value">{formatZoomPercent(uiZoom)}</strong>
            <button
              className="btn small zoom-in-btn"
              aria-label="放大界面"
              onClick={() => void changeUiZoom(0.1)}
            >
              +
            </button>
            <button className="btn small zoom-reset-btn" onClick={() => void resetUiZoom()}>
              重置
            </button>
          </div>
          <p className="muted small">
            按住 Ctrl 并滚动鼠标滚轮可缩放界面（80%–150%）；缩放会自动保存并应用到主窗口、图表与设置窗口。
          </p>
          {displayInfo && (
            <p className="display-info muted small">
              系统 DPI 缩放：{formatDpiScale(displayInfo.scaleFactor)} · 工作区{' '}
              {displayInfo.workArea.width}×{displayInfo.workArea.height}
            </p>
          )}
        </section>

        <section className="card performance-card">
          <div className="card-header">
            <h2>空闲内存优化</h2>
            <span className={idleMemoryEnabled ? 'badge active' : 'badge'}>
              {idleMemoryEnabled ? '已启用' : '已关闭'}
            </span>
          </div>
          <label className="check-row">
            <input
              type="checkbox"
              checked={idleMemoryEnabled}
              onChange={(event) => void applyIdleMemory(event.target.checked)}
            />
            <span>系统空闲 5 分钟后自动清理临时缓存（默认开启）</span>
          </label>
          <div className="button-row">
            <button
              className="btn optimize-memory-btn"
              disabled={optimizingMemory}
              onClick={() => void optimizeMemoryNow()}
            >
              {optimizingMemory ? '优化中…' : '立即优化内存'}
            </button>
          </div>
          <p className="muted small">
            清理对手段位与 Play Data 的临时缓存并通知窗口释放可回收内存；不会删除本地数据库、对局或登录状态。上次优化：
            {memoryStatus?.lastOptimizedAt
              ? new Date(memoryStatus.lastOptimizedAt).toLocaleString()
              : '尚未优化'}
          </p>
        </section>

        <section className="card">
          <div className="card-header">
            <h2>OBS 叠加层</h2>
            <button
              className="btn"
              onClick={() => {
                void navigator.clipboard.writeText(overlayUrl)
                setMessage('叠加层地址已复制')
              }}
            >
              复制地址
            </button>
          </div>
          <code className="overlay-url">{overlayUrl}</code>
          <p className="muted small">
            将地址添加为 OBS 浏览器源。使用 player 参数锁定当前账号；也可以省略参数自动跟随主账号。
          </p>
        </section>

        <section className="card">
          <div className="card-header">
            <h2>软件更新</h2>
            <span className="badge">当前 v{version || '…'}</span>
          </div>
          <p className="muted small">
            从 GitHub Releases 检查最新版本，发现更新后可下载并启动安装向导。
          </p>
          <div className="button-row">
            <button
              className="btn"
              disabled={checkingUpdate || installingUpdate}
              onClick={() => void checkUpdates()}
            >
              {checkingUpdate ? '检查中…' : '检查更新'}
            </button>
            {updateState?.available && (
              <button
                className="btn primary"
                disabled={installingUpdate}
                onClick={() => void installUpdate()}
              >
                {installingUpdate ? '处理中…' : '下载并安装'}
              </button>
            )}
          </div>

          {updateState?.error && <p className="update-error">{updateState.error}</p>}

          {!updateState?.error && updateState?.available && updateState.release && (
            <>
              <div className="kv-list compact">
                <div>
                  <span>最新版本</span>
                  <strong>v{updateState.release.version}</strong>
                </div>
                <div>
                  <span>安装包</span>
                  <strong className="truncate" title={updateState.release.assetName ?? ''}>
                    {updateState.release.assetName ?? '未提供'}
                  </strong>
                </div>
                <div>
                  <span>大小</span>
                  <strong>{fileSize(updateState.release.assetSize)}</strong>
                </div>
              </div>
              {updateState.release.notes && (
                <details className="update-notes">
                  <summary>更新说明</summary>
                  <pre>{updateState.release.notes}</pre>
                </details>
              )}
            </>
          )}

          {!updateState?.error &&
            updateState &&
            !updateState.available &&
            updateState.latestVersion && (
              <p className="muted small">已是最新版本（v{updateState.latestVersion}）。</p>
            )}

          {!updateState && <p className="muted small">尚未检查更新。</p>}

          {updateProgress && updateProgress.phase !== 'error' && (
            <div className="update-progress">
              <div className="update-progress-bar">
                <span
                  style={{ width: `${Math.min(100, Math.max(0, updateProgress.percent))}%` }}
                />
              </div>
              <span className="muted small">{updatePhaseText(updateProgress)}</span>
            </div>
          )}

          {updateProgress?.phase === 'error' && (
            <p className="update-error">{updateProgress.message}</p>
          )}
        </section>
      </div>

      {message && <div className="toast">{message}</div>}
    </div>
  )
}
