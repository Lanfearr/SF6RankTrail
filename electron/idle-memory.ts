import {
  IDLE_MEMORY_CHECK_INTERVAL_MS,
  IDLE_MEMORY_COOLDOWN_MS,
  IDLE_MEMORY_IDLE_THRESHOLD_SECONDS
} from '../shared/displaySettings'

export interface IdleMemorySchedulerOptions {
  getIdleSeconds: () => number
  onOptimize: () => void
  intervalMs?: number
  idleThresholdSeconds?: number
  cooldownMs?: number
  now?: () => number
}

export class IdleMemoryScheduler {
  private timer: ReturnType<typeof setInterval> | null = null
  private readonly now: () => number
  private readonly intervalMs: number
  private readonly idleThresholdSeconds: number
  private readonly cooldownMs: number
  private lastOptimizedAt: number | null = null

  constructor(private readonly options: IdleMemorySchedulerOptions) {
    this.now = options.now ?? Date.now
    this.intervalMs = Math.max(1000, options.intervalMs ?? IDLE_MEMORY_CHECK_INTERVAL_MS)
    this.idleThresholdSeconds = Math.max(
      1,
      options.idleThresholdSeconds ?? IDLE_MEMORY_IDLE_THRESHOLD_SECONDS
    )
    this.cooldownMs = Math.max(0, options.cooldownMs ?? IDLE_MEMORY_COOLDOWN_MS)
  }

  get lastRunAt(): number | null {
    return this.lastOptimizedAt
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => this.tick(), this.intervalMs)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  markOptimized(at = this.now()): void {
    this.lastOptimizedAt = at
  }

  tick(): boolean {
    const now = this.now()
    if (this.lastOptimizedAt !== null && now - this.lastOptimizedAt < this.cooldownMs) {
      return false
    }
    let idleSeconds = 0
    try {
      idleSeconds = this.options.getIdleSeconds()
    } catch {
      return false
    }
    if (!Number.isFinite(idleSeconds) || idleSeconds < this.idleThresholdSeconds) return false
    this.lastOptimizedAt = now
    this.options.onOptimize()
    return true
  }
}
