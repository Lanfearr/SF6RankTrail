export const RECENT_TARGET_LIMIT = 5
export const RECENT_TARGETS_SETTING_KEY = 'recentTargets'

const normalize = (value: string): string => value.trim().slice(0, 80)

export function parseRecentTargets(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const targets: string[] = []
    for (const entry of parsed) {
      if (typeof entry !== 'string') continue
      const value = normalize(entry)
      if (value && !targets.includes(value)) targets.push(value)
      if (targets.length >= RECENT_TARGET_LIMIT) break
    }
    return targets
  } catch {
    return []
  }
}

export function rememberRecentTarget(existing: string[], value: string): string[] {
  const target = normalize(value)
  if (!target) return existing.slice(0, RECENT_TARGET_LIMIT)
  const rest = existing.filter((entry) => entry !== target)
  return [target, ...rest].slice(0, RECENT_TARGET_LIMIT)
}
