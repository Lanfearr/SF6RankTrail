import { useEffect, useState } from 'react'
import type { KlineBucket, KlineSeries, RatingKind, ReportFilter } from '@shared/types'
import { EmptyState, LoadingBlock } from './Page'
import { KLineChart } from './KLineChart'

interface Props {
  filter: ReportFilter
  character: string | null
  autoSelected: boolean
}

const KIND_OPTIONS: Array<{ value: RatingKind; label: string }> = [
  { value: 'MR', label: 'MR' },
  { value: 'LP', label: 'LP' }
]

const BUCKET_OPTIONS: Array<{ value: KlineBucket; label: string }> = [
  { value: 'day', label: '按天' },
  { value: 'week', label: '按周' },
  { value: 'match', label: '按场次' }
]

export function KLineSection({ filter, character, autoSelected }: Props) {
  const [kind, setKind] = useState<RatingKind>('MR')
  const [bucket, setBucket] = useState<KlineBucket>('day')
  const [series, setSeries] = useState<KlineSeries | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    if (!character) {
      setSeries(null)
      setLoading(false)
      setError(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    setSeries(null)
    void window.api
      .klineSeries(filter, kind, character, bucket)
      .then((result) => {
        if (!cancelled) setSeries(result)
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
  }, [filter, kind, character, bucket, reload])

  if (!character) {
    return (
      <div className="card report-kline-card">
        <EmptyState
          title="请选择角色"
          detail="K 线图按角色展示评分变化，请先在上方筛选栏选择角色。"
        />
      </div>
    )
  }

  const points = series?.points ?? []
  const maxHigh = points.length > 0 ? Math.max(...points.map((point) => point.high)) : null
  const minLow = points.length > 0 ? Math.min(...points.map((point) => point.low)) : null
  const latestClose = points.length > 0 ? points[points.length - 1].close : null

  return (
    <section
      className="card report-kline-card"
      data-kline-character={character}
      data-kline-auto={autoSelected ? 'true' : 'false'}
      data-kind={kind}
      data-bucket={bucket}
    >
      <div className="card-header report-kline-header">
        <h2>K 线图 · {character}</h2>
        <div className="report-kline-controls">
          <div className="pills" role="group" aria-label="分数类型">
            {KIND_OPTIONS.map((entry) => (
              <button
                key={entry.value}
                type="button"
                aria-pressed={kind === entry.value}
                className={kind === entry.value ? 'pill active' : 'pill'}
                onClick={() => setKind(entry.value)}
              >
                {entry.label}
              </button>
            ))}
          </div>
          <div className="pills" role="group" aria-label="K 线分桶">
            {BUCKET_OPTIONS.map((entry) => (
              <button
                key={entry.value}
                type="button"
                aria-pressed={bucket === entry.value}
                className={bucket === entry.value ? 'pill active' : 'pill'}
                onClick={() => setBucket(entry.value)}
              >
                {entry.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {autoSelected && (
        <p className="report-kline-hint muted">
          当前筛选为全部角色，已自动使用最近使用的角色「{character}」，可在上方筛选栏切换角色。
        </p>
      )}
      {loading ? (
        <LoadingBlock label="正在生成 K 线…" />
      ) : error ? (
        <div className="report-error">
          <span>K 线图加载失败：{error}</span>
          <button className="btn small" onClick={() => setReload((value) => value + 1)}>
            重试
          </button>
        </div>
      ) : !series || points.length === 0 ? (
        <p className="muted">所选范围内暂无该角色的评分数据。</p>
      ) : (
        <>
          <div className="report-kline-meta muted">
            <span>共 {points.length} 根 K 线</span>
            <span>最高 {maxHigh?.toLocaleString()}</span>
            <span>最低 {minLow?.toLocaleString()}</span>
            <span>最新收盘 {latestClose?.toLocaleString()}</span>
          </div>
          <div className="report-kline-panel">
            <KLineChart
              points={series.points}
              kind={series.kind}
              character={series.character}
              bucket={series.bucket}
            />
          </div>
        </>
      )}
    </section>
  )
}
