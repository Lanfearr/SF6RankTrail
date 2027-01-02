import { useEffect, useState } from 'react'
import type { PeriodCharacterDelta, PeriodReport, ReportFilter } from '@shared/types'
import { formatDelta } from '../lib/format'
import { formatWinRate, formatWinRateDelta } from '../lib/reportFilter'
import { CharacterIcon } from './CharacterIcon'
import { LoadingBlock, StatCard } from './Page'

interface Props {
  filter: ReportFilter
}

const deltaTone = (value: number | null): string => {
  if (value === null || value === 0) return 'muted'
  return value > 0 ? 'up' : 'down'
}

const formatRange = (start: number | null, end: number | null): string =>
  start === null && end === null
    ? '—'
    : `${start?.toLocaleString() ?? '—'} → ${end?.toLocaleString() ?? '—'}`

function CharacterDeltaCard({ entry }: { entry: PeriodCharacterDelta }) {
  return (
    <div className="report-character-card" data-character={entry.character ?? 'unknown'}>
      <div className="report-character-title">
        <CharacterIcon name={entry.character} result="draw" />
        <strong>{entry.character ?? '未知角色'}</strong>
      </div>
      <div className="report-character-deltas">
        <div>
          <span>MR</span>
          <strong className={deltaTone(entry.mrDelta)}>
            {entry.mrDelta === null ? '—' : formatDelta(entry.mrDelta)}
          </strong>
          <span className="muted">{formatRange(entry.mrStart, entry.mrEnd)}</span>
        </div>
        <div>
          <span>LP</span>
          <strong className={deltaTone(entry.lpDelta)}>
            {entry.lpDelta === null ? '—' : formatDelta(entry.lpDelta)}
          </strong>
          <span className="muted">{formatRange(entry.lpStart, entry.lpEnd)}</span>
        </div>
      </div>
    </div>
  )
}

export function PeriodReportSection({ filter }: Props) {
  const [data, setData] = useState<PeriodReport | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setData(null)
    void window.api
      .periodReport(filter)
      .then((result) => {
        if (!cancelled) setData(result)
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [filter, reload])

  if (loading) return <LoadingBlock label="正在计算周期报告…" />
  if (error) {
    return (
      <div className="report-error">
        <span>周期报告加载失败：{error}</span>
        <button className="btn small" onClick={() => setReload((value) => value + 1)}>
          重试
        </button>
      </div>
    )
  }
  if (!data) return null

  const { current, previous, deltas } = data
  const rateTone =
    current.matches === 0 ? undefined : current.winRate >= 0.5 ? 'up' : 'down'
  const rateDeltaTone = deltas.winRate === 0 ? 'muted' : deltas.winRate > 0 ? 'up' : 'down'
  const countDeltaTone = deltas.matches === 0 ? 'muted' : deltas.matches > 0 ? 'up' : 'down'

  return (
    <div
      className="report-section period-report"
      data-matches={current.matches}
      data-prev-matches={previous.matches}
    >
      <div className="stat-grid">
        <StatCard
          label="本期对局"
          value={current.matches}
          detail={`${current.wins}W ${current.losses}L${current.draws > 0 ? ` ${current.draws}D` : ''}`}
        />
        <StatCard
          label="本期胜率"
          value={current.matches > 0 ? formatWinRate(current.winRate) : '—'}
          detail={`上期 ${previous.matches > 0 ? formatWinRate(previous.winRate) : '—'}（${previous.matches} 场）`}
          tone={rateTone}
        />
        <StatCard
          label="对局变化"
          value={current.matches === 0 && previous.matches === 0 ? '—' : formatDelta(deltas.matches)}
          detail={`上期 ${previous.matches} 场`}
          tone={countDeltaTone}
        />
        <StatCard
          label="胜率变化"
          value={
            current.matches === 0 && previous.matches === 0
              ? '—'
              : formatWinRateDelta(deltas.winRate)
          }
          detail="本期 − 上期"
          tone={rateDeltaTone}
        />
      </div>

      <section className="card report-net-card">
        <div className="card-header">
          <h2>角色净分变化</h2>
          <span className="badge">本期 {current.matches} 场</span>
        </div>
        {current.characters.length === 0 ? (
          <p className="muted">本期暂无角色评分变化。</p>
        ) : (
          <div className="report-character-grid">
            {current.characters.map((entry) => (
              <CharacterDeltaCard
                key={entry.character ?? 'unknown'}
                entry={entry}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
