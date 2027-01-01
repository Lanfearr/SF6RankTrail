import type { Match, MatchResult } from '../shared/types'

export interface AntiTiltConfig {
  enabled: boolean
  threshold: number
  windowMinutes: number
  cooldownMinutes: number
}

export interface AntiTiltDecision {
  notify: boolean
  lossStreak: number
  reason: 'disabled' | 'not-loss' | 'window' | 'below-threshold' | 'cooldown' | 'notify'
}

export const ANTI_TILT_DEFAULTS: AntiTiltConfig = {
  enabled: true,
  threshold: 3,
  windowMinutes: 60,
  cooldownMinutes: 15
}

export const ANTI_TILT_SETTING_KEYS = {
  enabled: 'antiTiltEnabled',
  threshold: 'antiTiltThreshold',
  windowMinutes: 'antiTiltWindowMinutes',
  cooldownMinutes: 'antiTiltCooldownMinutes'
} as const

export function parseAntiTiltConfig(
  read: (key: string) => string | null
): AntiTiltConfig {
  const rawEnabled = read(ANTI_TILT_SETTING_KEYS.enabled)
  const rawThreshold = Number(read(ANTI_TILT_SETTING_KEYS.threshold))
  const rawWindow = Number(read(ANTI_TILT_SETTING_KEYS.windowMinutes))
  const rawCooldown = Number(read(ANTI_TILT_SETTING_KEYS.cooldownMinutes))
  return {
    enabled: rawEnabled !== '0',
    threshold:
      Number.isFinite(rawThreshold) && rawThreshold >= 2
        ? Math.min(10, Math.round(rawThreshold))
        : ANTI_TILT_DEFAULTS.threshold,
    windowMinutes:
      Number.isFinite(rawWindow) && rawWindow >= 5
        ? Math.min(240, Math.round(rawWindow))
        : ANTI_TILT_DEFAULTS.windowMinutes,
    cooldownMinutes:
      Number.isFinite(rawCooldown) && rawCooldown >= 1
        ? Math.min(180, Math.round(rawCooldown))
        : ANTI_TILT_DEFAULTS.cooldownMinutes
  }
}

interface HistoryEntry {
  replayId: string
  result: MatchResult
  playedAt: number
}

const HISTORY_LIMIT = 50

export class AntiTiltDetector {
  private readonly history: HistoryEntry[] = []
  private lastAlertAt = 0

  reset(): void {
    this.history.length = 0
    this.lastAlertAt = 0
  }

  getLastAlertAt(): number {
    return this.lastAlertAt
  }

  record(match: Match, config: AntiTiltConfig, now = Date.now()): AntiTiltDecision {
    this.push({ replayId: match.replayId, result: match.result, playedAt: match.playedAt })

    if (!config.enabled) {
      return { notify: false, lossStreak: 0, reason: 'disabled' }
    }
    if (match.result !== 'loss') {
      return { notify: false, lossStreak: 0, reason: 'not-loss' }
    }

    const windowMs = config.windowMinutes * 60 * 1000
    const cooldownMs = config.cooldownMinutes * 60 * 1000

    // Ignore historical matches that just happened to be imported recently.
    if (now - match.playedAt > windowMs) {
      return { notify: false, lossStreak: 0, reason: 'window' }
    }

    const sorted = [...this.history].sort((a, b) => a.playedAt - b.playedAt)
    let lossStreak = 0
    for (let index = sorted.length - 1; index >= 0; index -= 1) {
      const entry = sorted[index]
      if (!entry) break
      if (entry.result !== 'loss') break
      if (match.playedAt - entry.playedAt > windowMs) break
      lossStreak += 1
    }

    if (lossStreak < config.threshold) {
      return { notify: false, lossStreak, reason: 'below-threshold' }
    }

    if (this.lastAlertAt > 0 && now - this.lastAlertAt < cooldownMs) {
      return { notify: false, lossStreak, reason: 'cooldown' }
    }

    this.lastAlertAt = now
    return { notify: true, lossStreak, reason: 'notify' }
  }

  private push(entry: HistoryEntry): void {
    const existingIndex = this.history.findIndex((item) => item.replayId === entry.replayId)
    if (existingIndex >= 0) {
      this.history[existingIndex] = entry
    } else {
      this.history.push(entry)
    }
    this.history.sort((a, b) => a.playedAt - b.playedAt)
    if (this.history.length > HISTORY_LIMIT) {
      this.history.splice(0, this.history.length - HISTORY_LIMIT)
    }
  }
}

export function buildAntiTiltMessage(
  lossStreak: number,
  windowMinutes: number,
  cooldownMinutes: number
): string {
  return `最近 ${windowMinutes} 分钟内已经 ${lossStreak} 连败。先休息一下，喝口水、看看回放，别让情绪影响判断。下次提醒冷却 ${cooldownMinutes} 分钟。`
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function buildAntiTiltHtml(title: string, message: string): string {
  const safeTitle = escapeHtml(title)
  const safeMessage = escapeHtml(message)
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${safeTitle}</title>
<style>
  html, body { margin: 0; padding: 0; background: #17171f; color: #f4f4f5; font-family: "Microsoft YaHei", "Segoe UI", sans-serif; }
  .wrap { box-sizing: border-box; height: 100vh; padding: 18px 20px; display: flex; flex-direction: column; gap: 12px; border: 1px solid rgba(255,255,255,0.12); border-radius: 12px; background: linear-gradient(160deg, #1f1f2a, #17171f); }
  h1 { margin: 0; font-size: 18px; color: #fca5a5; }
  p { margin: 0; font-size: 13px; line-height: 1.6; color: #d4d4d8; flex: 1; }
  .actions { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .hint { font-size: 11px; color: #71717a; }
  button { border: 0; border-radius: 8px; padding: 8px 16px; background: #ef4444; color: #fff; font-size: 13px; cursor: pointer; }
  button:hover { background: #dc2626; }
</style>
</head>
<body>
  <div class="wrap">
    <h1>${safeTitle}</h1>
    <p>${safeMessage}</p>
    <div class="actions">
      <span class="hint">窗口不会抢占游戏焦点</span>
      <button onclick="window.close()">知道了</button>
    </div>
  </div>
  <script>
    setTimeout(function () { window.close() }, 30000)
  </script>
</body>
</html>`
}
