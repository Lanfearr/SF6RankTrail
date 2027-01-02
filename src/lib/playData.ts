export const PLAY_DATA_CHARACTER_ROSTER = [
  'A.K.I.',
  'Akuma',
  'Alex',
  'Arjun',
  'Blanka',
  'C. Viper',
  'Cammy',
  'Chun-Li',
  'Dee Jay',
  'Dhalsim',
  'Ed',
  'E. Honda',
  'Elena',
  'Guile',
  'Ingrid',
  'Jamie',
  'JP',
  'Juri',
  'Ken',
  'Kimberly',
  'Lily',
  'Luke',
  'M. Bison',
  'Mai',
  'Manon',
  'Marisa',
  'Rashid',
  'Ryu',
  'Sagat',
  'Terry',
  'Yasmine',
  'Zangief'
] as const

export function formatPlayDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 秒'
  const total = Math.floor(seconds)
  if (total < 60) return `${total} 秒`
  const minutes = Math.floor(total / 60)
  if (total < 3600) return `${minutes} 分`
  const hours = Math.floor(minutes / 60)
  if (total < 86400) return `${hours} 小时 ${minutes % 60} 分`
  const days = Math.floor(hours / 24)
  return `${days} 天 ${hours % 24} 小时 ${minutes % 60} 分`
}

export function formatPlayPercent(rate: number): string {
  if (!Number.isFinite(rate)) return '—'
  const value = Math.round(rate * 1000) / 10
  return `${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)}%`
}

export function pickRandomCharacter(
  random: () => number = Math.random,
  pool: readonly string[] = PLAY_DATA_CHARACTER_ROSTER
): string {
  if (pool.length === 0) return ''
  const raw = random()
  const safe = Number.isFinite(raw) ? Math.min(0.999999999, Math.max(0, raw)) : 0
  return pool[Math.floor(safe * pool.length)] ?? pool[0] ?? ''
}
