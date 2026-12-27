import { useEffect, useMemo, useState } from 'react'
import type { SeasonStat } from '@shared/types'
import { CharacterIcon } from '../components/CharacterIcon'
import { EmptyState, LoadingBlock, PageHeader, StatCard } from '../components/Page'

interface Props {
  shortId: string | null
  lastEvent: string
}

const formatRange = (start: number | null, end: number | null): string =>
  start === null && end === null
    ? '—'
    : `${start?.toLocaleString() ?? '—'} → ${end?.toLocaleString() ?? '—'}`

export function SeasonPage({ shortId, lastEvent }: Props) {
  const [rows, setRows] = useState<SeasonStat[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!shortId) {
      setRows([])
      return
    }
    let cancelled = false
    setLoading(true)
    void window.api
      .seasonReport(shortId)
      .then((report) => {
        if (!cancelled) setRows(report)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [shortId, lastEvent])

  const summary = useMemo(() => {
    const latestPeriodKey = rows[0]?.periodKey ?? null
    const currentRows =
      latestPeriodKey === null ? [] : rows.filter((row) => row.periodKey === latestPeriodKey)
    const currentMatches = currentRows.reduce((sum, row) => sum + row.matches, 0)
    const currentWins = currentRows.reduce((sum, row) => sum + row.wins, 0)
    const currentLosses = currentRows.reduce((sum, row) => sum + row.losses, 0)
    const totalMatches = rows.reduce((sum, row) => sum + row.matches, 0)
    return {
      latestLabel: rows[0]?.label ?? null,
      currentCharacters: currentRows.length,
      currentMatches,
      currentWins,
      currentLosses,
      currentWinRate: currentMatches > 0 ? currentWins / currentMatches : 0,
      totalMatches,
      periodCount: new Set(rows.map((row) => row.periodKey)).size
    }
  }, [rows])

  return (
    <div className="page">
      <PageHeader title="赛季报告" subtitle="按赛季或月份与角色拆分汇总对局表现" />
      {!shortId ? (
        <EmptyState title="尚未选择账号" detail="请先登录或在设置中添加账号。" />
      ) : loading ? (
        <LoadingBlock />
      ) : rows.length === 0 ? (
        <EmptyState title="暂无赛季数据" detail="同步对局后会在这里生成报告。" />
      ) : (
        <>
          <div className="stat-grid three">
            <StatCard
              label="当前周期"
              value={summary.latestLabel ?? '—'}
              detail={
                summary.latestLabel
                  ? `${summary.currentCharacters} 个角色 · ${summary.currentMatches} 场`
                  : '—'
              }
            />
            <StatCard
              label="当前周期胜率"
              value={summary.latestLabel ? `${Math.round(summary.currentWinRate * 100)}%` : '—'}
              detail={
                summary.latestLabel
                  ? `${summary.currentWins}W ${summary.currentLosses}L`
                  : '—'
              }
              tone={
                summary.latestLabel
                  ? summary.currentWinRate >= 0.5
                    ? 'up'
                    : 'down'
                  : undefined
              }
            />
            <StatCard
              label="累计对局"
              value={summary.totalMatches}
              detail={`${summary.periodCount} 个周期 · ${rows.length} 张角色卡`}
            />
          </div>

          <div className="season-grid">
            {rows.map((row) => (
              <section className="card season-card" key={row.key}>
                <div className="card-header">
                  <div className="season-card-title">
                    <CharacterIcon name={row.character} result="draw" />
                    <div className="season-card-meta">
                      <h2>{row.character ?? '未知角色'}</h2>
                      <span className="muted">{row.label}</span>
                    </div>
                  </div>
                  <span className="badge">{row.matches} 场</span>
                </div>
                <div className="season-winrate">
                  <strong>{Math.round(row.winRate * 100)}%</strong>
                  <span>
                    {row.wins}W {row.losses}L
                  </span>
                </div>
                <div className="rate-bar large">
                  <span style={{ width: `${Math.round(row.winRate * 100)}%` }} />
                </div>
                <div className="kv-list compact">
                  <div>
                    <span>时间范围</span>
                    <strong>
                      {new Date(row.firstPlayedAt).toLocaleDateString()} –{' '}
                      {new Date(row.lastPlayedAt).toLocaleDateString()}
                    </strong>
                  </div>
                  <div>
                    <span>MR 范围</span>
                    <strong>{formatRange(row.startMr, row.endMr)}</strong>
                  </div>
                  <div>
                    <span>LP 范围</span>
                    <strong>{formatRange(row.startLp, row.endLp)}</strong>
                  </div>
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
