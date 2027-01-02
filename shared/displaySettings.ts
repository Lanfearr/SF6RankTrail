export const SETTINGS_WINDOW_MODE_KEY = 'settingsWindowMode'
export type SettingsWindowMode = 'embedded' | 'separate'

export const UI_ZOOM_SETTING_KEY = 'uiZoomFactor'
export const UI_ZOOM_DEFAULT = 1
export const UI_ZOOM_MIN = 0.8
export const UI_ZOOM_MAX = 1.5
export const UI_ZOOM_STEP = 0.1

export const IDLE_MEMORY_SETTING_KEY = 'idleMemoryOptimize'
export const MEMORY_LAST_OPTIMIZE_SETTING_KEY = 'lastMemoryOptimizeAt'
export const IDLE_MEMORY_CHECK_INTERVAL_MS = 60_000
export const IDLE_MEMORY_IDLE_THRESHOLD_SECONDS = 5 * 60
export const IDLE_MEMORY_COOLDOWN_MS = 30 * 60_000

export interface DisplayRect {
  x: number
  y: number
  width: number
  height: number
}

export interface DisplaySize {
  width: number
  height: number
}

export function parseSettingsWindowMode(raw: string | null | undefined): SettingsWindowMode {
  return raw === 'separate' ? 'separate' : 'embedded'
}

export function clampUiZoom(value: number): number {
  if (!Number.isFinite(value)) return UI_ZOOM_DEFAULT
  const clamped = Math.min(UI_ZOOM_MAX, Math.max(UI_ZOOM_MIN, value))
  return Math.round(clamped * 100) / 100
}

export function parseUiZoom(raw: string | null | undefined): number {
  if (raw === null || raw === undefined || raw.trim() === '') return UI_ZOOM_DEFAULT
  const value = Number(raw)
  return clampUiZoom(value)
}

export function stepUiZoom(current: number, delta: number): number {
  const safeCurrent = clampUiZoom(current)
  const safeDelta = Number.isFinite(delta) ? delta : 0
  return clampUiZoom(safeCurrent + safeDelta)
}

export function formatZoomPercent(factor: number): string {
  return `${Math.round(clampUiZoom(factor) * 100)}%`
}

export function formatDpiScale(scaleFactor: number): string {
  if (!Number.isFinite(scaleFactor) || scaleFactor <= 0) return '100%'
  return `${Math.round(scaleFactor * 100)}%`
}

export function parseIdleMemoryEnabled(raw: string | null | undefined): boolean {
  if (raw === '0') return false
  if (raw === '1') return true
  return true
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

export function centerBoundsInWorkArea(size: DisplaySize, workArea: DisplayRect): DisplayRect {
  const width = Math.max(0, Math.round(size.width))
  const height = Math.max(0, Math.round(size.height))
  return {
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + (workArea.height - height) / 2),
    width,
    height
  }
}

export function fitBoundsToWorkArea(
  bounds: DisplayRect,
  workArea: DisplayRect,
  minWidth: number,
  minHeight: number
): DisplayRect {
  const safeWorkWidth = Math.max(1, Math.round(workArea.width))
  const safeWorkHeight = Math.max(1, Math.round(workArea.height))
  const safeMinWidth = Math.min(Math.max(1, Math.round(minWidth)), safeWorkWidth)
  const safeMinHeight = Math.min(Math.max(1, Math.round(minHeight)), safeWorkHeight)
  const width = Math.round(clampNumber(bounds.width, safeMinWidth, safeWorkWidth))
  const height = Math.round(clampNumber(bounds.height, safeMinHeight, safeWorkHeight))
  const maxX = workArea.x + safeWorkWidth - width
  const maxY = workArea.y + safeWorkHeight - height
  return {
    x: Math.round(clampNumber(bounds.x, workArea.x, maxX)),
    y: Math.round(clampNumber(bounds.y, workArea.y, maxY)),
    width,
    height
  }
}

export function resolveDisplayWindowBounds(
  saved: DisplayRect | null,
  defaultSize: DisplaySize,
  workArea: DisplayRect,
  minWidth: number,
  minHeight: number
): DisplayRect {
  const candidate = saved ?? centerBoundsInWorkArea(defaultSize, workArea)
  return fitBoundsToWorkArea(candidate, workArea, minWidth, minHeight)
}

export function displayRectsEqual(a: DisplayRect, b: DisplayRect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}
