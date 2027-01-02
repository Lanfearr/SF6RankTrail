import type { Match, MatchResult, StreakSummary } from '@shared/types'
import { computeStreaks, summarizeResults } from '../../shared/report'

export type ProViewMode = 'trend' | 'winrate' | 'streak'
export type ProTheme = 'amber' | 'ocean' | 'violet'

export interface ProThemePalette {
  label: string
  accent: string
  area: string
  series: string[]
}

export const PRO_VIEW_MODES: Array<{ value: ProViewMode; label: string }> = [
  { value: 'trend', label: '分数趋势' },
  { value: 'winrate', label: '胜率' },
  { value: 'streak', label: '连胜连败' }
]

export const PRO_THEME_OPTIONS: Array<{ value: ProTheme; label: string }> = [
  { value: 'amber', label: '琥珀' },
  { value: 'ocean', label: '海洋' },
  { value: 'violet', label: '霓虹' }
]

export const PRO_THEMES: Record<ProTheme, ProThemePalette> = {
  amber: {
    label: '琥珀',
    accent: '#f59e0b',
    area: 'rgba(245, 158, 11, 0.16)',
    series: [
      '#f59e0b',
      '#38bdf8',
      '#a78bfa',
      '#fb7185',
      '#34d399',
      '#facc15',
      '#22d3ee',
      '#f472b6',
      '#a3e635',
      '#fb923c'
    ]
  },
  ocean: {
    label: '海洋',
    accent: '#38bdf8',
    area: 'rgba(56, 189, 248, 0.16)',
    series: [
      '#38bdf8',
      '#22d3ee',
      '#2dd4bf',
      '#60a5fa',
      '#818cf8',
      '#34d399',
      '#0ea5e9',
      '#5eead4',
      '#93c5fd',
      '#a5b4fc'
    ]
  },
  violet: {
    label: '霓虹',
    accent: '#a78bfa',
    area: 'rgba(167, 139, 250, 0.16)',
    series: [
      '#a78bfa',
      '#c084fc',
      '#e879f9',
      '#f472b6',
      '#fb7185',
      '#818cf8',
      '#8b5cf6',
      '#d946ef',
      '#f9a8d4',
      '#c4b5fd'
    ]
  }
}

export const DEFAULT_PRO_VIEW_MODE: ProViewMode = 'trend'
export const DEFAULT_PRO_THEME: ProTheme = 'amber'

export function parseProViewMode(value: string | null | undefined): ProViewMode {
  return value === 'winrate' || value === 'streak' ? value : DEFAULT_PRO_VIEW_MODE
}

export function parseProTheme(value: string | null | undefined): ProTheme {
  return value === 'ocean' || value === 'violet' ? value : DEFAULT_PRO_THEME
}

function filterAndOrderMatches(matches: readonly Match[], character: string): Match[] {
  const filtered =
    character === 'all' ? [...matches] : matches.filter((match) => match.myChar === character)
  return filtered.sort(
    (a, b) => a.playedAt - b.playedAt || a.replayId.localeCompare(b.replayId)
  )
}

export interface ProWinRatePoint {
  index: number
  label: string
  replayId: string
  result: MatchResult
  character: string | null
  oppCharacter: string | null
  playedAt: number
  matches: number
  wins: number
  losses: number
  draws: number
  winRate: number
}

export function buildProWinRateSeries(
  recentMatches: readonly Match[],
  character: string
): ProWinRatePoint[] {
  const ordered = filterAndOrderMatches(recentMatches, character)
  let wins = 0
  let losses = 0
  let draws = 0
  return ordered.map((match, index) => {
    if (match.result === 'win') wins += 1
    else if (match.result === 'loss') losses += 1
    else draws += 1
    const matches = wins + losses + draws
    return {
      index: index + 1,
      label: `#${index + 1}`,
      replayId: match.replayId,
      result: match.result,
      character: match.myChar,
      oppCharacter: match.oppChar,
      playedAt: match.playedAt,
      matches,
      wins,
      losses,
      draws,
      winRate: matches > 0 ? wins / matches : 0
    }
  })
}

export interface ProStreakResult {
  replayId: string
  result: MatchResult
  character: string | null
  oppCharacter: string | null
  playedAt: number
}

export interface ProStreakSummary {
  matches: number
  wins: number
  losses: number
  draws: number
  winRate: number
  currentStreak: StreakSummary
  longestWinStreak: number
  longestLossStreak: number
  results: ProStreakResult[]
}

export function buildProStreakSummary(
  recentMatches: readonly Match[],
  character: string
): ProStreakSummary {
  const ordered = filterAndOrderMatches(recentMatches, character)
  const results = ordered.map((match) => ({
    replayId: match.replayId,
    result: match.result,
    character: match.myChar,
    oppCharacter: match.oppChar,
    playedAt: match.playedAt
  }))
  const outcome = summarizeResults(results.map((entry) => entry.result))
  const streaks = computeStreaks(results.map((entry) => entry.result))
  return {
    ...outcome,
    ...streaks,
    results
  }
}
