import { useEffect, useMemo, useRef, useState } from 'react'
import type { OpponentLeagueInfo, OpponentSeasonSummary } from '@shared/types'
import { BucklerLeagueTable } from './BucklerLeagueTable'
import { LoadingBlock } from './Page'

interface Props {
  shortId: string | null
}

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export function AccountBucklerCard({ shortId }: Props) {
  const [seasons, setSeasons] = useState<OpponentSeasonSummary | null>(null)
  const [selectedSeason, setSelectedSeason] = useState<number | null>(null)
  const [league, setLeague] = useState<OpponentLeagueInfo | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestRef = useRef(0)

  useEffect(() => {
    requestRef.current += 1
    setSeasons(null)
    setSelectedSeason(null)
    setLeague(null)
    setLoading(false)
    setError(null)
  }, [shortId])

  const seasonOptions = useMemo(() => {
    if (!seasons) return []
    const ids = seasons.seasonIds.filter((id) => id !== seasons.currentSeasonId)
    ids.sort((a, b) => b - a)
    return seasons.currentSeasonId === null ? ids : [seasons.currentSeasonId, ...ids]
  }, [seasons])

  const valid = Boolean(shortId && /^\d+$/.test(shortId))

  const queryLeague = async (seasonId: number, force: boolean): Promise<void> => {
    if (!shortId || !valid) return
    const requestId = ++requestRef.current
    setLoading(true)
    setError(null)
    setLeague(null)
    try {
      const data = await window.api.opponentLeagueInfo(shortId, seasonId, force)
      if (requestId !== requestRef.current) return
      setLeague(data)
    } catch (err) {
      if (requestId !== requestRef.current) return
      setError(message(err))
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }

  const queryBuckler = async (): Promise<void> => {
    if (!shortId || !valid || loading) return
    const requestId = ++requestRef.current
    setLoading(true)
    setError(null)
    try {
      const summary = await window.api.opponentSeasons(shortId)
      if (requestId !== requestRef.current) return
      setSeasons(summary)
      const seasonId = summary.currentSeasonId ?? summary.seasonIds[0]
      if (seasonId === undefined) throw new Error('未获取到当前账号的赛季信息')
      setSelectedSeason(seasonId)
      const data = await window.api.opponentLeagueInfo(shortId, seasonId, true)
      if (requestId !== requestRef.current) return
      setLeague(data)
    } catch (err) {
      if (requestId !== requestRef.current) return
      setError(message(err))
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }

  const changeSeason = (value: string): void => {
    const seasonId = Number(value)
    setSelectedSeason(seasonId)
    void queryLeague(seasonId, false)
  }

  const openProfile = (): void => {
    if (!shortId || !valid) return
    setError(null)
    void window.api.openBucklerProfile(shortId).catch((err) => setError(message(err)))
  }

  const historical = selectedSeason === -1

  return (
    <section className="card opponent-card account-buckler-card">
      <div className="card-header">
        <div>
          <h2>当前账号 Buckler</h2>
          <p className="muted small">
            {valid && shortId ? `账号 ID：${shortId}` : '当前账号 ID 无效，无法查询 Buckler'}
          </p>
        </div>
        <div className="button-row">
          <button type="button" className="btn" disabled={!valid} onClick={openProfile}>
            跳转 Buckler
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!valid || loading}
            onClick={() => void queryBuckler()}
          >
            {loading ? '查询中…' : seasons ? '刷新 Buckler' : '查询 Buckler'}
          </button>
        </div>
      </div>

      {!seasons && !loading && !error && (
        <p className="muted small">点击「查询 Buckler」查看当前账号的赛季与角色段位。</p>
      )}
      {error && <p className="opponent-error">{error}</p>}
      {loading && !seasons && <LoadingBlock label="查询 Buckler 段位…" />}

      {seasons && (
        <div className="opponent-section">
          <div className="opponent-section-title">
            <h3>Buckler 段位</h3>
            {league && (
              <span className="muted small">
                查询于 {new Date(league.fetchedAt).toLocaleString()}
                {league.cached ? ' · 缓存' : ''}
              </span>
            )}
          </div>
          <div className="button-row">
            <select
              className="select"
              aria-label="赛季"
              value={selectedSeason ?? ''}
              disabled={loading}
              onChange={(event) => changeSeason(event.target.value)}
            >
              {seasonOptions.map((seasonId) => (
                <option key={seasonId} value={seasonId}>
                  赛季 {seasonId}
                </option>
              ))}
              <option value={-1}>历史最高</option>
            </select>
            <button
              type="button"
              className="btn"
              disabled={selectedSeason === null || loading}
              onClick={() => {
                if (selectedSeason !== null) void queryLeague(selectedSeason, true)
              }}
            >
              刷新
            </button>
          </div>
          {historical && (
            <p className="muted small">
              历史最高口径：MR 取各赛季最高 MR 的最大值，LP 取 Buckler 历史最高 LP；需逐赛季查询，首次较慢。
            </p>
          )}

          {loading && (
            <LoadingBlock
              label={historical ? '查询历史最高段位（逐赛季）…' : '查询 Buckler 段位…'}
            />
          )}
          {!loading && league?.warning && <p className="opponent-warning">{league.warning}</p>}
          {!loading && league && league.characters.length > 0 && (
            <BucklerLeagueTable
              characters={league.characters}
              scope={league.seasonId === -1 ? 'historical' : 'season'}
            />
          )}
          {!loading && league && league.characters.length === 0 && (
            <p className="muted">
              {league.seasonId === -1 ? '没有可用的历史最高段位数据。' : '该赛季没有可用的段位数据。'}
            </p>
          )}
          {!loading && !league && !error && (
            <p className="muted">选择赛季后可查询该账号的公开段位数据。</p>
          )}
        </div>
      )}
    </section>
  )
}
