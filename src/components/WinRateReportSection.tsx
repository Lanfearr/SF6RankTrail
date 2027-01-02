import { useEffect, useState } from 'react'
import type { ReportFilter, WinRateReport } from '@shared/types'
import { buildReportSummary } from '../lib/report'
import { formatWinRate } from '../lib/reportFilter'
import { LoadingBlock, StatCard } from './Page'

interface Props {
  filter: ReportFilter
}

function formatSnapshot(
  snapshot: WinRateReport['latestMr'],
  kind: 'MR' | 'LP'
): { value: string; detail: string } {
  if (!snapshot) return { value: '—', detail: `暂无 ${kind} 快照` }
  return {
    value: snapshot.value.toLocaleString(),
    detail: `${snapshot.character ?? '未知角色'} · ${new Date(snapshot.observedAt).toLocaleString()}`
  }
}

export function WinRateReportSection({ filter }: Props) {
  const [data, setData] = useState<WinRateReport | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setData(null)
    void window.api
      .winRateReport(filter)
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

  if (loading) return <LoadingBlock label="正在计算胜率报告…" />
  if (error) {
    return (
      <div className="report-error">
        <span>胜率报告加载失败：{error}</span>
        <button className="btn small" onClick={() => setReload((value) => value + 1)}>
          重试
        </button>
      </div>
    )
  }
  if (!data) return null

  const streakValue =
    data.currentStreak.kind === 'none'
      ? '—'
      : `${data.currentStreak.kind === 'win' ? '连胜' : '连败'} ${data.currentStreak.length}`
  const streakTone =
    data.currentStreak.kind === 'win'
      ? 'up'
      : data.currentStreak.kind === 'loss'
        ? 'down'
        : 'muted'
  const mr = formatSnapshot(data.latestMr, 'MR')
  const lp = formatSnapshot(data.latestLp, 'LP')
  const summary = buildReportSummary(data)

  return (
    <div
      className="report-section winrate-report"
      data-matches={data.matches}
      data-wins={data.wins}
      data-losses={data.losses}
      data-draws={data.draws}
    >
      <div className="stat-grid">
        <StatCard
          label="对局"
          value={data.matches}
          detail={`${data.wins}W ${data.losses}L${data.draws > 0 ? ` ${data.draws}D` : ''}`}
        />
        <StatCard
          label="胜率"
          value={data.matches > 0 ? formatWinRate(data.winRate) : '—'}
          detail={data.matches > 0 ? `${data.wins} 胜 / ${data.matches} 场` : '所选范围内无对局'}
          tone={data.matches === 0 ? undefined : data.winRate >= 0.5 ? 'up' : 'down'}
        />
        <StatCard
          label="当前连胜 / 连败"
          value={streakValue}
          detail={
            data.currentStreak.kind === 'none' ? '最近一场未分胜负或无对局' : '按所选范围最后结果'
          }
          tone={streakTone}
        />
        <StatCard
          label="最长连胜 / 连败"
          value={`${data.longestWinStreak} / ${data.longestLossStreak}`}
          detail="最长连胜 / 最长连败"
        />
      </div>

      <section
        className="card report-summary-card"
        data-summary-lines={summary.length}
      >
        <div className="card-header">
          <h2>文字总结</h2>
          <span className="badge">自动生成</span>
        </div>
        <ul className="report-summary-list">
          {summary.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      </section>

      <section className="card report-latest-card">
        <div className="card-header">
          <h2>最新分数</h2>
          <span className="badge">当前快照</span>
        </div>
        <div className="kv-list compact">
          <div>
            <span>最新 MR</span>
            <strong>
              {mr.value} <span className="muted">{mr.detail}</span>
            </strong>
          </div>
          <div>
            <span>最新 LP</span>
            <strong>
              {lp.value} <span className="muted">{lp.detail}</span>
            </strong>
          </div>
        </div>
      </section>
    </div>
  )
}
