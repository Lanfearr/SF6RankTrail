export const CLOSE_TO_TRAY_SETTING_KEY = 'closeToTray'
export const AUTO_LAUNCH_SETTING_KEY = 'autoLaunch'
export const AUTO_LAUNCH_HIDDEN_FLAG = '--hidden'

export const GAME_DETECT_SETTING_KEY = 'gameDetectEnabled'
export const GAME_AUTO_SHOW_SETTING_KEY = 'gameAutoShow'
export const GAME_AUTO_HIDE_SETTING_KEY = 'gameAutoHide'
export const GAME_KEEP_OVERLAY_SETTING_KEY = 'gameKeepOverlay'
export const GAME_AUTOMATION_SETTING_KEYS = [
  GAME_DETECT_SETTING_KEY,
  GAME_AUTO_SHOW_SETTING_KEY,
  GAME_AUTO_HIDE_SETTING_KEY,
  GAME_KEEP_OVERLAY_SETTING_KEY
] as const

export interface GameAutomationConfig {
  enabled: boolean
  autoShow: boolean
  autoHide: boolean
  keepOverlay: boolean
}

export interface AutoLaunchOptions {
  openAtLogin: boolean
  path: string
  args: string[]
}

export function parseBooleanSetting(raw: string | null | undefined, fallback = false): boolean {
  if (raw === '1') return true
  if (raw === '0') return false
  return fallback
}

export function shouldStartHidden(argv: readonly string[], trayAvailable: boolean): boolean {
  if (!trayAvailable) return false
  return argv.includes(AUTO_LAUNCH_HIDDEN_FLAG)
}

export function shouldHideOnClose(
  closeToTray: boolean,
  trayAvailable: boolean,
  quitting: boolean
): boolean {
  return !quitting && closeToTray && trayAvailable
}

export function shouldKeepRunningInTray(closeToTray: boolean, trayAvailable: boolean): boolean {
  return closeToTray && trayAvailable
}

export function parseGameAutomationConfig(
  getSetting: (key: string) => string | null | undefined
): GameAutomationConfig {
  return {
    enabled: parseBooleanSetting(getSetting(GAME_DETECT_SETTING_KEY)),
    autoShow: parseBooleanSetting(getSetting(GAME_AUTO_SHOW_SETTING_KEY), true),
    autoHide: parseBooleanSetting(getSetting(GAME_AUTO_HIDE_SETTING_KEY), true),
    keepOverlay: parseBooleanSetting(getSetting(GAME_KEEP_OVERLAY_SETTING_KEY))
  }
}

export function shouldShowChartForGameTransition(
  previousRunning: boolean,
  running: boolean,
  config: GameAutomationConfig
): boolean {
  return config.enabled && config.autoShow && !previousRunning && running
}

export function shouldHideChartForGameTransition(
  previousRunning: boolean,
  running: boolean,
  config: GameAutomationConfig
): boolean {
  return config.enabled && config.autoHide && !config.keepOverlay && previousRunning && !running
}

export function buildAutoLaunchOptions(
  enabled: boolean,
  execPath: string,
  isPackaged: boolean,
  appPath?: string
): AutoLaunchOptions {
  const args: string[] = []
  if (!isPackaged && appPath) args.push(appPath)
  if (enabled) args.push(AUTO_LAUNCH_HIDDEN_FLAG)
  return {
    openAtLogin: enabled,
    path: execPath,
    args
  }
}
