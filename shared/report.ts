import type {
  BucketDimension,
  BucketStat,
  CharacterMatrix,
  CharacterMatrixCell,
  KlineBucket,
  KlinePoint,
  Match,
  MatchResult,
  PeriodCharacterDelta,
  PeriodMetrics,
  RatingPoint,
  RatingSnapshot,
  ReportFilter,
  StreakSummary,
  WinRateReport
} from './types'
import {
  UNRANKED_LEAGUE_RANK,
  rankBucketKey,
  rankNameFromLeagueRank,
  rankSortOrder
} from './rank'

export const MAX_REPORT_RANGE_DAYS = 366
export const MAX_REPORT_RANGE_MS = MAX_REPORT_RANGE_DAYS * 24 * 60 * 60 * 1000
export const UNKNOWN_CHARACTER = '未知角色'

export function validateReportFilter(filter: ReportFilter): string | null {
  if (!filter || typeof filter.shortId !== 'string' || !filter.shortId.trim()) {
    return '缺少账号 ID'
  }
  if (!Number.isFinite(filter.from) || !Number.isFinite(filter.to)) return '时间范围无效'
  if (filter.to <= filter.from) return '结束时间必须晚于开始时间'
  if (filter.to - filter.from > MAX_REPORT_RANGE_MS) return '时间范围不能超过 366 天'
  return null
}

export function isKlineBucket(value: unknown): value is KlineBucket {
  return value === 'match' || value === 'day' || value === 'week'
}

export function isBucketDimension(value: unknown): value is BucketDimension {
  return (
    value === 'myRank' || value === 'oppRank' || value === 'mrDiff' || value === 'lpDiff'
  )
}

function summarize(results: readonly MatchResult[]): {
  matches: number
  wins: number
  losses: number
  draws: number
  winRate: number
} {
  let wins = 0
  let losses = 0
  let draws = 0
  for (const result of results) {
    if (result === 'win') wins += 1
    else if (result === 'loss') losses += 1
    else draws += 1
  }
  const matches = wins + losses + draws
  return { matches, wins, losses, draws, winRate: matches > 0 ? wins / matches : 0 }
}

export function summarizeResults(results: readonly MatchResult[]): ReturnType<typeof summarize> {
  return summarize(results)
}

export function computeStreaks(results: readonly MatchResult[]): {
  currentStreak: StreakSummary
  longestWinStreak: number
  longestLossStreak: number
} {
  let longestWinStreak = 0
  let longestLossStreak = 0
  let currentKind: 'win' | 'loss' | 'none' = 'none'
  let currentLength = 0

  for (const result of results) {
    if (result === 'win') {
      currentLength = currentKind === 'win' ? currentLength + 1 : 1
      currentKind = 'win'
      longestWinStreak = Math.max(longestWinStreak, currentLength)
    } else if (result === 'loss') {
      currentLength = currentKind === 'loss' ? currentLength + 1 : 1
      currentKind = 'loss'
      longestLossStreak = Math.max(longestLossStreak, currentLength)
    } else {
      currentKind = 'none'
      currentLength = 0
    }
  }

  return {
    currentStreak: { kind: currentKind, length: currentKind === 'none' ? 0 : currentLength },
    longestWinStreak,
    longestLossStreak
  }
}

export function buildWinRateReport(
  filter: ReportFilter,
  matches: readonly Match[],
  latestMr: RatingSnapshot | null,
  latestLp: RatingSnapshot | null
): WinRateReport {
  const results = matches.map((match) => match.result)
  const summary = summarize(results)
  const streaks = computeStreaks(results)
  return {
    filter,
    ...summary,
    ...streaks,
    latestMr,
    latestLp
  }
}

function sortPoints(points: readonly RatingPoint[]): RatingPoint[] {
  return [...points].sort((a, b) => a.observedAt - b.observedAt || a.id - b.id)
}

function latestInRange(
  points: readonly RatingPoint[],
  kind: RatingPoint['kind'],
  character: string | null,
  predicate: (point: RatingPoint) => boolean
): RatingPoint | null {
  let found: RatingPoint | null = null
  for (const point of points) {
    if (point.kind !== kind || point.character !== character) continue
    if (!predicate(point)) continue
    found = point
  }
  return found
}

function characterDeltas(
  characters: Array<string | null>,
  matchCounts: Map<string | null, number>,
  points: readonly RatingPoint[],
  from: number,
  to: number
): PeriodCharacterDelta[] {
  const sorted = sortPoints(points)
  const inRange = (point: RatingPoint): boolean =>
    point.observedAt >= from && point.observedAt < to

  const build = (kind: RatingPoint['kind'], character: string | null): {
    start: number | null
    end: number | null
    delta: number | null
  } => {
    const baseline = latestInRange(
      sorted,
      kind,
      character,
      (point) => point.observedAt < from
    )
    let first: RatingPoint | null = null
    let last: RatingPoint | null = null
    for (const point of sorted) {
      if (point.kind !== kind || point.character !== character || !inRange(point)) continue
      if (!first) first = point
      last = point
    }
    const startPoint = baseline ?? first
    const endPoint = last
    const start = startPoint?.value ?? null
    const end = endPoint?.value ?? null
    return { start, end, delta: start !== null && end !== null ? end - start : null }
  }

  return characters
    .map((character) => {
      const mr = build('MR', character)
      const lp = build('LP', character)
      return {
        character,
        mrDelta: mr.delta,
        mrStart: mr.start,
        mrEnd: mr.end,
        lpDelta: lp.delta,
        lpStart: lp.start,
        lpEnd: lp.end
      }
    })
    .sort((a, b) => {
      const countDiff = (matchCounts.get(b.character) ?? 0) - (matchCounts.get(a.character) ?? 0)
      if (countDiff !== 0) return countDiff
      if (a.character === null) return 1
      if (b.character === null) return -1
      return a.character.localeCompare(b.character)
    })
}

export function computePeriodMetrics(
  from: number,
  to: number,
  matches: readonly Match[],
  points: readonly RatingPoint[]
): PeriodMetrics {
  const periodMatches = matches.filter(
    (match) => match.playedAt >= from && match.playedAt < to
  )
  const summary = summarize(periodMatches.map((match) => match.result))

  const characters = new Set<string | null>()
  const matchCounts = new Map<string | null, number>()
  for (const match of periodMatches) {
    const character = match.myChar ?? null
    characters.add(character)
    matchCounts.set(character, (matchCounts.get(character) ?? 0) + 1)
  }
  for (const point of points) {
    if (point.observedAt >= from && point.observedAt < to) characters.add(point.character)
  }

  return {
    from,
    to,
    ...summary,
    characters: characterDeltas([...characters], matchCounts, points, from, to)
  }
}

const MR_DIFF_BUCKETS: Array<{ id: string; min: number | null; max: number | null; label: string }> = [
  { id: 'mr:lt-100', min: null, max: -100, label: '< -100' },
  { id: 'mr:-100--50', min: -100, max: -50, label: '-100 ~ -50' },
  { id: 'mr:-50-0', min: -50, max: 0, label: '-50 ~ 0' },
  { id: 'mr:0-50', min: 0, max: 50, label: '0 ~ 50' },
  { id: 'mr:50-100', min: 50, max: 100, label: '50 ~ 100' },
  { id: 'mr:gte100', min: 100, max: null, label: '≥ 100' }
]

const LP_DIFF_BUCKETS: Array<{ id: string; min: number | null; max: number | null; label: string }> = [
  { id: 'lp:lt-500', min: null, max: -500, label: '< -500' },
  { id: 'lp:-500--200', min: -500, max: -200, label: '-500 ~ -200' },
  { id: 'lp:-200-0', min: -200, max: 0, label: '-200 ~ 0' },
  { id: 'lp:0-200', min: 0, max: 200, label: '0 ~ 200' },
  { id: 'lp:200-500', min: 200, max: 500, label: '200 ~ 500' },
  { id: 'lp:gte500', min: 500, max: null, label: '≥ 500' }
]

function makeBucketStat(
  bucket: string,
  label: string,
  matches: readonly Match[]
): BucketStat {
  const summary = summarize(matches.map((match) => match.result))
  return { bucket, label, ...summary }
}

export function rankBucketLabel(rank: number | null, mr?: number | null): string {
  const name = rankNameFromLeagueRank(rank, mr)
  if (name) return name
  return rank === UNRANKED_LEAGUE_RANK ? '未定级' : '未知段位'
}

export function buildBucketStats(
  matches: readonly Match[],
  dimension: BucketDimension
): BucketStat[] {
  if (dimension === 'myRank' || dimension === 'oppRank') {
    const groups = new Map<
      string,
      { rank: number | null; mr: number | null; matches: Match[] }
    >()
    for (const match of matches) {
      const rank = dimension === 'myRank' ? match.myRank ?? null : match.oppRank ?? null
      const mr = dimension === 'myRank' ? match.myMr ?? null : match.oppMr ?? null
      const key = rankBucketKey(rank, mr)
      const group = groups.get(key)
      if (group) {
        group.matches.push(match)
      } else {
        groups.set(key, { rank, mr, matches: [match] })
      }
    }
    const sorted = [...groups.entries()].sort(([keyA, groupA], [keyB, groupB]) => {
      const order = rankSortOrder(groupA.rank, groupA.mr) - rankSortOrder(groupB.rank, groupB.mr)
      return order !== 0 ? order : keyA.localeCompare(keyB)
    })
    return sorted.map(([key, group]) =>
      makeBucketStat(key, rankBucketLabel(group.rank, group.mr), group.matches)
    )
  }

  const buckets = dimension === 'mrDiff' ? MR_DIFF_BUCKETS : LP_DIFF_BUCKETS
  const groups = new Map<string, Match[]>()
  const unknown: Match[] = []
  for (const match of matches) {
    const mine = dimension === 'mrDiff' ? match.myMr : match.myLp
    const theirs = dimension === 'mrDiff' ? match.oppMr : match.oppLp
    if (mine === null || theirs === null || !Number.isFinite(mine) || !Number.isFinite(theirs)) {
      unknown.push(match)
      continue
    }
    const diff = mine - theirs
    const bucket = buckets.find(
      (entry) =>
        (entry.min === null || diff >= entry.min) && (entry.max === null || diff < entry.max)
    )
    if (!bucket) {
      unknown.push(match)
      continue
    }
    const list = groups.get(bucket.id)
    if (list) list.push(match)
    else groups.set(bucket.id, [match])
  }

  const result: BucketStat[] = []
  for (const bucket of buckets) {
    const grouped = groups.get(bucket.id)
    if (grouped && grouped.length > 0) {
      result.push(makeBucketStat(bucket.id, bucket.label, grouped))
    }
  }
  if (unknown.length > 0) {
    result.push(makeBucketStat('unknown', '未知', unknown))
  }
  return result
}

export function buildCharacterMatrix(matches: readonly Match[]): CharacterMatrix {
  const normalize = (value: string | null | undefined): string => {
    const trimmed = value?.trim()
    return trimmed ? trimmed : UNKNOWN_CHARACTER
  }
  const myTotals = new Map<string, number>()
  const oppTotals = new Map<string, number>()
  const cells = new Map<string, { myCharacter: string; oppCharacter: string; matches: number; wins: number }>()

  for (const match of matches) {
    const myCharacter = normalize(match.myChar)
    const oppCharacter = normalize(match.oppChar)
    myTotals.set(myCharacter, (myTotals.get(myCharacter) ?? 0) + 1)
    oppTotals.set(oppCharacter, (oppTotals.get(oppCharacter) ?? 0) + 1)
    const key = `${myCharacter}\u0000${oppCharacter}`
    const cell = cells.get(key)
    if (cell) {
      cell.matches += 1
      if (match.result === 'win') cell.wins += 1
    } else {
      cells.set(key, {
        myCharacter,
        oppCharacter,
        matches: 1,
        wins: match.result === 'win' ? 1 : 0
      })
    }
  }

  const sortCharacters = (totals: Map<string, number>): string[] =>
    [...totals.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([character]) => character)

  const myCharacters = sortCharacters(myTotals)
  const oppCharacters = sortCharacters(oppTotals)
  const myOrder = new Map(myCharacters.map((character, index) => [character, index]))
  const oppOrder = new Map(oppCharacters.map((character, index) => [character, index]))

  const orderedCells: CharacterMatrixCell[] = [...cells.values()]
    .map((cell) => ({
      ...cell,
      winRate: cell.matches > 0 ? cell.wins / cell.matches : 0
    }))
    .sort(
      (a, b) =>
        (myOrder.get(a.myCharacter) ?? 0) - (myOrder.get(b.myCharacter) ?? 0) ||
        (oppOrder.get(a.oppCharacter) ?? 0) - (oppOrder.get(b.oppCharacter) ?? 0)
    )

  return { myCharacters, oppCharacters, cells: orderedCells }
}

function startOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function startOfLocalWeek(timestamp: number): number {
  const dayStart = startOfLocalDay(timestamp)
  const date = new Date(dayStart)
  const offset = (date.getDay() + 6) % 7
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset).getTime()
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function formatMonthDay(timestamp: number): string {
  const date = new Date(timestamp)
  return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function buildKlinePoints(
  points: readonly RatingPoint[],
  matches: readonly Match[],
  bucket: KlineBucket
): KlinePoint[] {
  const sorted = sortPoints(points)
  if (sorted.length === 0) return []

  if (bucket === 'match') {
    return sorted.map((point, index) => {
      const previousClose = index > 0 ? sorted[index - 1].value : null
      const open = previousClose ?? point.value
      const close = point.value
      return {
        bucketStart: index,
        label: `#${index + 1}`,
        open,
        high: Math.max(open, close),
        low: Math.min(open, close),
        close,
        volume: point.source === 'snapshot' ? 0 : 1
      }
    })
  }

  const bucketStartOf = bucket === 'day' ? startOfLocalDay : startOfLocalWeek
  const buckets = new Map<number, KlinePoint>()
  for (const point of sorted) {
    const start = bucketStartOf(point.observedAt)
    const existing = buckets.get(start)
    if (existing) {
      existing.high = Math.max(existing.high, point.value)
      existing.low = Math.min(existing.low, point.value)
      existing.close = point.value
    } else {
      buckets.set(start, {
        bucketStart: start,
        label: bucket === 'week' ? `${formatMonthDay(start)} 周` : formatMonthDay(start),
        open: point.value,
        high: point.value,
        low: point.value,
        close: point.value,
        volume: 0
      })
    }
  }

  for (const match of matches) {
    const target = buckets.get(bucketStartOf(match.playedAt))
    if (target) target.volume += 1
  }

  return [...buckets.values()].sort((a, b) => a.bucketStart - b.bucketStart)
}
