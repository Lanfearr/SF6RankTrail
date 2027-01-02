import { useMemo } from 'react'
import type { Match, MatchResult } from '@shared/types'
import { buildProStreakSummary } from '../lib/proView'

interface Props {
  matches: Match[]
  character: string
}

const resultLabel = (result: MatchResult): string =>
  result === 'win' ? '胜' : result === 'loss' ? '负' : '平'

export function ProStreakView({ matches, character }: Props) {
  const summary = useMemo(
    () => buildProStreakSummary(matches, character),
    [matches, character]
  )
  const currentText =
    summary.currentStreak.kind === 'win'
      ? `${summary.currentStreak.length} 连胜`
      : summary.currentStreak.kind === 'loss'
        ? `${summary.currentStreak.length} 连败`
        : '无'

  return (
    <div
      className="pro-mode-view pro-streak-view"
      data-pro-view="streak"
      data-match-count={summary.matches}
      data-current-kind={summary.currentStreak.kind}
      data-current-length={summary.currentStreak.length}
      data-longest-win={summary.longestWinStreak}
      data-longest-loss={summary.longestLossStreak}
      data-win-rate={summary.matches > 0 ? summary.winRate.toFixed(4) : ''}
    >
      {summary.results.length === 0 ? (
        <p className="pro-empty">最近场次中没有符合条件的对局。</p>
      ) : (
        <>
          <div className="pro-streak-cards">
            <div className={`pro-streak-card current ${summary.currentStreak.kind}`}>
              <span>当前</span>
              <strong>{currentText}</strong>
            </div>
            <div className="pro-streak-card">
              <span>最长连胜</span>
              <strong>{summary.longestWinStreak}</strong>
            </div>
            <div className="pro-streak-card">
              <span>最长连败</span>
              <strong>{summary.longestLossStreak}</strong>
            </div>
            <div className="pro-streak-card">
              <span>近期胜率</span>
              <strong>{summary.matches > 0 ? `${Math.round(summary.winRate * 100)}%` : '—'}</strong>
            </div>
          </div>
          <div className="pro-streak-blocks" aria-label="最近对局结果">
            {summary.results.map((entry, index) => {
              const inCurrentRun =
                summary.currentStreak.kind !== 'none' &&
                index >= summary.results.length - summary.currentStreak.length
              return (
                <div
                  key={`${entry.replayId}-${index}`}
                  className={`pro-streak-block ${entry.result}${inCurrentRun ? ' current-run' : ''}`}
                  data-result={entry.result}
                  title={`第 ${index + 1} 场 · ${entry.character ?? '未知角色'} vs ${entry.oppCharacter ?? '未知角色'} · ${resultLabel(entry.result)}`}
                >
                  <span>{resultLabel(entry.result)}</span>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
