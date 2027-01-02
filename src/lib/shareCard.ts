import type { Match, MatchResult, RatingKind, SessionSummary } from '@shared/types'
import { formatDelta } from './format'
import { modeLabel } from './modes'
import { ratingKindForMatch } from './ratings'
import { formatRoundResults } from './roundResults'

export type ShareCardTone = 'win' | 'loss' | 'draw' | 'neutral'

export interface ShareCardSide {
  label: string
  name: string
  character: string
}

export interface ShareCardStat {
  label: string
  value: string
  tone?: 'up' | 'down' | 'neutral'
}

export interface ShareCardModel {
  title: string
  subtitle: string
  badge: string
  badgeTone: ShareCardTone
  mode: string
  playedAt: string
  left: ShareCardSide
  right: ShareCardSide
  stats: ShareCardStat[]
  tags: string[]
  footer: string
  replayId: string | null
  roundText: string | null
}

export interface MatchShareOptions {
  myPlayer?: string | null
  kind?: RatingKind
  delta?: number | null
  tags?: string[]
}

export const SHARE_CARD_TITLE = 'SF6 RankTrail'

export function shareResultLabel(result: MatchResult): string {
  return result === 'win' ? '胜利' : result === 'loss' ? '失败' : '平局'
}

export function formatShareDate(timestamp: number): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`
}

export function buildMatchShareCard(match: Match, options: MatchShareOptions = {}): ShareCardModel {
  const kind = options.kind ?? ratingKindForMatch(match)
  const myRating = kind === 'MR' ? match.myMr : match.myLp
  const oppRating = kind === 'MR' ? match.oppMr : match.oppLp
  const delta = options.delta ?? null
  const resultTone: ShareCardTone =
    match.result === 'win' ? 'win' : match.result === 'loss' ? 'loss' : 'draw'
  const formattedRounds = formatRoundResults(match.roundResults)

  return {
    title: SHARE_CARD_TITLE,
    subtitle: '对战战绩',
    badge: shareResultLabel(match.result),
    badgeTone: resultTone,
    mode: modeLabel(match.mode),
    playedAt: formatShareDate(match.playedAt),
    left: {
      label: '我方',
      name: options.myPlayer?.trim() || match.shortId,
      character: match.myChar ?? '未知角色'
    },
    right: {
      label: '对手',
      name: match.opponentName?.trim() || match.opponentId || '未知对手',
      character: match.oppChar ?? '未知角色'
    },
    stats: [
      { label: `赛前 ${kind}`, value: myRating?.toLocaleString() ?? '—' },
      {
        label: '分数变化',
        value: delta === null ? '—' : formatDelta(delta),
        tone: delta === null ? 'neutral' : delta > 0 ? 'up' : delta < 0 ? 'down' : 'neutral'
      },
      { label: `对手 ${kind}`, value: oppRating?.toLocaleString() ?? '—' }
    ],
    tags: (options.tags ?? []).filter((tag) => tag.trim().length > 0).slice(0, 5),
    footer: '本地战绩生成 · 仅展示公开对局信息',
    replayId: match.replayId,
    roundText: formattedRounds && formattedRounds !== '—' ? formattedRounds : null
  }
}

export interface SessionShareInput {
  accountName: string
  kind: RatingKind
  rating: number | null
  character?: string | null
  session: SessionSummary | null
  rankName?: string | null
  recent?: {
    matches: number
    wins: number
    losses: number
    winRate: number
    longestWinStreak: number
    longestLossStreak: number
  }
}

export function buildSessionShareCard(input: SessionShareInput): ShareCardModel {
  const session = input.session
  const delta = session ? (input.kind === 'LP' ? session.lpDelta : session.ratingDelta) : null
  const wins = session?.wins ?? input.recent?.wins ?? 0
  const losses = session?.losses ?? input.recent?.losses ?? 0
  const matches = session?.matches ?? input.recent?.matches ?? wins + losses
  const winRate =
    matches > 0 ? Math.round((wins / matches) * 100) : Math.round((input.recent?.winRate ?? 0) * 100)
  const tone: ShareCardTone = delta === null ? 'neutral' : delta > 0 ? 'win' : delta < 0 ? 'loss' : 'neutral'
  const badge =
    delta === null
      ? '本会话'
      : `${input.kind} ${formatDelta(delta)}`
  const character = input.character || session?.character || '—'

  return {
    title: SHARE_CARD_TITLE,
    subtitle: '会话战绩',
    badge,
    badgeTone: tone,
    mode: input.kind,
    playedAt: session?.startedAt ? formatShareDate(session.startedAt) : formatShareDate(Date.now()),
    left: {
      label: '账号',
      name: input.accountName.trim() || '未选择账号',
      character
    },
    right: {
      label: '当前段位',
      name: input.rankName || '—',
      character: `${input.kind} ${input.rating?.toLocaleString() ?? '—'}`
    },
    stats: [
      { label: '场次', value: `${matches}` },
      { label: '战绩', value: `${wins}W ${losses}L` },
      { label: '胜率', value: matches > 0 ? `${winRate}%` : '—' },
      {
        label: '净上分',
        value: delta === null ? '—' : formatDelta(delta),
        tone: delta === null ? 'neutral' : delta > 0 ? 'up' : delta < 0 ? 'down' : 'neutral'
      }
    ],
    tags: [],
    footer: '本地战绩生成 · 仅展示公开对局信息',
    replayId: null,
    roundText: null
  }
}
