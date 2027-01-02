import { useEffect, useState } from 'react'
import type { BucketDimension, BucketStat, ReportFilter } from '@shared/types'
import { formatWinRate } from '../lib/reportFilter'
import { LoadingBlock } from './Page'

interface Props {
  filter: ReportFilter
}

const DIMENSIONS: Array<{ value: BucketDimension; label: string }> = [
  { value: 'mrDiff', label: 'MR 分差' },
  { value: 'lpDiff', label: 'LP 分差' },
  { value: 'myRank', label: '我方段位' },
  { value: 'oppRank', label: '对手段位' }
]

export function BucketStatsSection({ filter }: Props) {
  const [dimension, setDimension] = useState<BucketDimension>('mrDiff')
  const [rows, setRows] = useState<BucketStat[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setRows([])
    void window.api
      .bucketStats(filter, dimension)
      .then((result) => {
        if (!cancelled) setRows(result)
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
  }, [filter, dimension, reload])

  return (
    <section className="card bucket-stats" data-dimension={dimension} data-row-count={rows.length}>
      <div className="card-header">
        <h2>分差 / 段位分布</h2>
        <div className="pills bucket-dimension-pills" role="group" aria-label="统计维度">
          {DIMENSIONS.map((entry) => (
            <button
              key={entry.value}
              type="button"
              aria-pressed={dimension === entry.value}
              className={dimension === entry.value ? 'pill active' : 'pill'}
              onClick={() => setDimension(entry.value)}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>
      {loading ? (
        <LoadingBlock label="正在统计分布…" />
      ) : error ? (
        <div className="report-error">
          <span>分布统计加载失败：{error}</span>
          <button className="btn small" onClick={() => setReload((value) => value + 1)}>
            重试
          </button>
        </div>
      ) : rows.length === 0 ? (
        <p className="muted">所选范围内暂无分布数据。</p>
      ) : (
        <div className="stats-table bucket-table">
          <div className="stats-table-head">
            <span>区间 / 段位</span>
            <span>场次</span>
            <span>胜 / 负 / 平</span>
            <span>胜率</span>
          </div>
          {rows.map((row) => (
            <div
              className="stats-table-row bucket-row"
              key={row.bucket}
              data-bucket={row.bucket}
              data-matches={row.matches}
              data-wins={row.wins}
              data-losses={row.losses}
              data-draws={row.draws}
            >
              <span>
                <strong>{row.label}</strong>
              </span>
              <span>{row.matches}</span>
              <span>
                {row.wins}W {row.losses}L{row.draws > 0 ? ` ${row.draws}D` : ''}
              </span>
              <span className="rate-cell">
                <span className="rate-bar">
                  <span style={{ width: `${Math.round(row.winRate * 100)}%` }} />
                </span>
                <strong>{formatWinRate(row.winRate)}</strong>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
