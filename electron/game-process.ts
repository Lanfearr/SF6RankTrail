import { execFile } from 'node:child_process'

export const GAME_PROCESS_NAME = 'StreetFighter6.exe'
export const GAME_PROCESS_POLL_MS = 3000

export function parseTasklistOutput(output: string, processName = GAME_PROCESS_NAME): boolean {
  const target = processName.trim().toLowerCase()
  if (!target) return false
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (/^INFO:/i.test(trimmed)) continue
    const csvMatch = trimmed.match(/^"([^"]+)"/)
    if (csvMatch) {
      if (csvMatch[1]?.trim().toLowerCase() === target) return true
      continue
    }
    const firstColumn = trimmed.split(',')[0]?.replace(/^"|"$/g, '').trim()
    if (firstColumn?.toLowerCase() === target) return true
  }
  return false
}

export type GameProcessDetector = () => Promise<boolean>

export function createTasklistDetector(processName = GAME_PROCESS_NAME): GameProcessDetector {
  return () => {
    if (process.platform !== 'win32') return Promise.resolve(false)
    return new Promise((resolve, reject) => {
      execFile(
        'tasklist',
        ['/FI', `IMAGENAME eq ${processName}`, '/NH', '/FO', 'CSV'],
        { windowsHide: true, timeout: 5000 },
        (error, stdout) => {
          if (error) {
            reject(error)
            return
          }
          resolve(parseTasklistOutput(stdout, processName))
        }
      )
    })
  }
}

export interface GameProcessMonitorOptions {
  detect: GameProcessDetector
  onChange: (running: boolean) => void
  onError?: (error: unknown) => void
  intervalMs?: number
}

export class GameProcessMonitor {
  private timer: ReturnType<typeof setInterval> | null = null
  private polling = false
  private stopped = false
  private lastRunning: boolean | null = null

  constructor(private readonly options: GameProcessMonitorOptions) {}

  get running(): boolean | null {
    return this.lastRunning
  }

  start(): void {
    if (this.timer) return
    this.stopped = false
    void this.poll()
    this.timer = setInterval(
      () => void this.poll(),
      this.options.intervalMs ?? GAME_PROCESS_POLL_MS
    )
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.stopped = true
    this.lastRunning = null
    this.polling = false
  }

  async poll(): Promise<boolean | null> {
    if (this.polling) return this.lastRunning
    this.polling = true
    try {
      const running = await this.options.detect()
      if (this.stopped) return this.lastRunning
      const changed = this.lastRunning !== running
      this.lastRunning = running
      if (changed) this.options.onChange(running)
      return running
    } catch (error) {
      if (!this.stopped) this.options.onError?.(error)
      return this.lastRunning
    } finally {
      this.polling = false
    }
  }
}
