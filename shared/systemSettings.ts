export const CLOSE_TO_TRAY_SETTING_KEY = 'closeToTray'
export const AUTO_LAUNCH_SETTING_KEY = 'autoLaunch'
export const AUTO_LAUNCH_HIDDEN_FLAG = '--hidden'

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
