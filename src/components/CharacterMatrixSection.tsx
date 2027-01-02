import { useEffect, useState } from 'react'
import type { CharacterMatrix, ReportFilter } from '@shared/types'
import { formatWinRate } from '../lib/reportFilter'
import { LoadingBlock } from './Page'

interface Props {
  filter: ReportFilter
}

export function CharacterMatrixSection({ filter }: Props) {
  const [matrix, setMatrix] = useState<CharacterMatrix | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setMatrix(null)
    void window.api
      .characterMatrix(filter)
      .then((result) => {
        if (!cancelled) setMatrix(result)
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

  const cellMap = new Map(
    (matrix?.cells ?? []).map((cell) => [
      `${cell.myCharacter}\u0000${cell.oppCharacter}`,
      cell
    ])
  )

  return (
    <section
      className="card report-matrix-card"
      data-my-count={matrix?.myCharacters.length ?? 0}
      data-opp-count={matrix?.oppCharacters.length ?? 0}
    >
      <div className="card-header">
        <h2>角色对位矩阵</h2>
        <span className="badge">我方 → 对手</span>
      </div>
      {loading ? (
        <LoadingBlock label="正在生成角色矩阵…" />
      ) : error ? (
        <div className="report-error">
          <span>角色矩阵加载失败：{error}</span>
          <button className="btn small" onClick={() => setReload((value) => value + 1)}>
            重试
          </button>
        </div>
      ) : !matrix || matrix.myCharacters.length === 0 ? (
        <p className="muted">所选范围内暂无角色对位数据。</p>
      ) : (
        <div className="report-table-wrap">
          <table className="report-matrix-table">
            <thead>
              <tr>
                <th>我方 \ 对手</th>
                {matrix.oppCharacters.map((opp) => (
                  <th key={opp}>{opp}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.myCharacters.map((my) => (
                <tr key={my} data-my-character={my}>
                  <th>{my}</th>
                  {matrix.oppCharacters.map((opp) => {
                    const cell = cellMap.get(`${my}\u0000${opp}`)
                    const tone =
                      !cell || cell.matches === 0
                        ? 'muted'
                        : cell.winRate >= 0.5
                          ? 'up'
                          : 'down'
                    return (
                      <td
                        key={opp}
                        data-my-character={my}
                        data-opp-character={opp}
                        data-matches={cell?.matches ?? 0}
                        data-win-rate={cell ? cell.winRate.toFixed(4) : ''}
                      >
                        {cell ? (
                          <>
                            <strong className={tone}>{formatWinRate(cell.winRate)}</strong>
                            <span className="muted">{cell.matches} 场</span>
                          </>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
