import type { WinRateReport } from '@shared/types'
import { formatWinRate } from './reportFilter'

const formatValue = (value: number): string => {
  const formatted = Math.abs(value).toLocaleString('en-US')
  return value < 0 ? `-${formatted}` : formatted
}

const formatSnapshotLabel = (
  snapshot: NonNullable<WinRateReport['latestMr']>,
  kind: 'MR' | 'LP'
): string => {
  const character = snapshot.character ? `（${snapshot.character}）` : ''
  return `${kind} ${formatValue(snapshot.value)}${character}`
}

export function buildReportSummary(report: WinRateReport): string[] {
  if (report.matches === 0) return ['所选范围内没有符合条件的对局。']

  const lines: string[] = []
  const drawPart = report.draws > 0 ? ` ${report.draws} 平` : ''
  lines.push(
    `共 ${report.matches} 场对局：${report.wins} 胜 ${report.losses} 负${drawPart}，胜率 ${formatWinRate(report.winRate)}。`
  )

  if (report.currentStreak.kind === 'win') {
    lines.push(`当前 ${report.currentStreak.length} 连胜。`)
  } else if (report.currentStreak.kind === 'loss') {
    lines.push(`当前 ${report.currentStreak.length} 连败。`)
  } else {
    lines.push('最近一场为平局，连胜 / 连败已中断。')
  }

  lines.push(
    `最长连胜 ${report.longestWinStreak} 场，最长连败 ${report.longestLossStreak} 场。`
  )

  const ratings: string[] = []
  if (report.latestMr) ratings.push(formatSnapshotLabel(report.latestMr, 'MR'))
  if (report.latestLp) ratings.push(formatSnapshotLabel(report.latestLp, 'LP'))
  lines.push(ratings.length > 0 ? `最新分数：${ratings.join(' / ')}。` : '暂无最新分数快照。')

  return lines
}
