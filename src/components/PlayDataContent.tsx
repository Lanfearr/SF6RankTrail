import { useEffect, useState } from 'react'
import type { PlayerPlayDataResult } from '@shared/types'
import { resolveRankName } from '../../shared/rank'
import { formatPlayDuration, formatPlayPercent } from '../lib/playData'
import { LoadingBlock } from './Page'

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const formatValue = (value: number | null): string =>
  value === null ? '—' : value.toLocaleString('en-US')

interface ContentProps {
  result: PlayerPlayDataResult
}

export function PlayDataContent({ result }: ContentProps) {
  const { data } = result
  const playedLeague = data.leagueCharacters.filter(
    (entry) => entry.isPlayed || (entry.mr ?? 0) > 0 || (entry.lp ?? 0) > 0
  )
  const achievements = data.achievements
  const empty =
    data.playTimes.length === 0 &&
    playedLeague.length === 0 &&
    data.playPoints.length === 0 &&
    data.winRates.length === 0 &&
    data.matchups.length === 0 &&
    !achievements

  return (
    <div
      className="play-data-content"
      data-cached={result.cached ? 'true' : 'false'}
      data-fetched-at={result.fetchedAt}
      data-current-season={data.currentSeasonId ?? ''}
      data-playtime-count={data.playTimes.length}
      data-league-count={playedLeague.length}
      data-points-count={data.playPoints.length}
      data-winrate-count={data.winRates.length}
      data-matchup-count={data.matchups.length}
    >
      <p className="play-data-meta muted small">
        查询于 {new Date(result.fetchedAt).toLocaleString()}
        {result.cached ? ' · 命中 10 分钟缓存' : ' · 实时获取'}
        {data.currentSeasonId !== null ? ` · 当前赛季 S${data.currentSeasonId}` : ''}
        {data.seasonIds.length > 0 ? ` · 历史赛季 ${data.seasonIds.join(' / ')}` : ''}
      </p>

      {empty && <p className="muted">未查询到 Play Data 数据。</p>}

      {data.playTimes.length > 0 && (
        <section className="play-data-section" data-playdata-section="playtimes">
          <h3>游玩时长</h3>
          <div className="play-data-time-grid">
            {data.playTimes.map((entry) => (
              <div className="play-data-time" key={`${entry.contentType ?? 'unknown'}:${entry.name}`}>
                <span>{entry.name}</span>
                <strong>{formatPlayDuration(entry.seconds)}</strong>
              </div>
            ))}
          </div>
        </section>
      )}

      {playedLeague.length > 0 && (
        <section className="play-data-section" data-playdata-section="league">
          <h3>角色段位</h3>
          <div className="play-data-table-wrap">
            <table className="play-data-table league-table">
              <thead>
                <tr>
                  <th>角色</th>
                  <th>段位</th>
                  <th>MR</th>
                  <th>LP</th>
                  <th>MR 排名</th>
                </tr>
              </thead>
              <tbody>
                {playedLeague.map((entry) => (
                  <tr
                    key={entry.character}
                    data-character={entry.character}
                    data-played={entry.isPlayed ? 'true' : 'false'}
                  >
                    <td>{entry.character}</td>
                    <td>
                      {resolveRankName({
                        leagueRank: entry.leagueRank,
                        mr: entry.mr,
                        lp: entry.lp
                      }) ?? '未知段位'}
                    </td>
                    <td>{formatValue(entry.mr)}</td>
                    <td>{formatValue(entry.lp)}</td>
                    <td>{formatValue(entry.masterRatingRanking)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {data.playPoints.length > 0 && (
        <section className="play-data-section" data-playdata-section="playpoints">
          <h3>玩法点数</h3>
          <div className="play-data-table-wrap">
            <table className="play-data-table points-table">
              <thead>
                <tr>
                  <th>角色</th>
                  <th>格斗中心</th>
                  <th>格斗之地</th>
                  <th>世界巡游</th>
                </tr>
              </thead>
              <tbody>
                {data.playPoints.map((entry) => (
                  <tr key={entry.character} data-character={entry.character}>
                    <td>{entry.character}</td>
                    <td>{entry.battleHub.toLocaleString('en-US')}</td>
                    <td>{entry.fightingGround.toLocaleString('en-US')}</td>
                    <td>{entry.worldTour.toLocaleString('en-US')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {data.winRates.length > 0 && (
        <section className="play-data-section" data-playdata-section="winrates">
          <h3>角色胜率</h3>
          <div className="play-data-table-wrap">
            <table className="play-data-table winrate-table">
              <thead>
                <tr>
                  <th>角色</th>
                  <th>场次</th>
                  <th>胜场</th>
                  <th>胜率</th>
                </tr>
              </thead>
              <tbody>
                {data.winRates.map((entry) => (
                  <tr key={entry.character} data-character={entry.character}>
                    <td>{entry.character}</td>
                    <td>{entry.battles.toLocaleString('en-US')}</td>
                    <td>{entry.wins.toLocaleString('en-US')}</td>
                    <td>{entry.battles > 0 ? formatPlayPercent(entry.winRate) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {data.matchups.length > 0 && (
        <section className="play-data-section" data-playdata-section="matchups">
          <h3>角色对位胜率</h3>
          <div className="play-data-table-wrap">
            <table className="play-data-table matchup-table">
              <thead>
                <tr>
                  <th>我方角色</th>
                  <th>对手角色</th>
                  <th>场次</th>
                  <th>胜场</th>
                  <th>胜率</th>
                </tr>
              </thead>
              <tbody>
                {data.matchups.map((entry) => (
                  <tr
                    key={`${entry.myCharacter}:${entry.rivalCharacter}`}
                    data-my-character={entry.myCharacter}
                    data-rival-character={entry.rivalCharacter}
                  >
                    <td>{entry.myCharacter}</td>
                    <td>{entry.rivalCharacter}</td>
                    <td>{entry.battles.toLocaleString('en-US')}</td>
                    <td>{entry.wins.toLocaleString('en-US')}</td>
                    <td>{formatPlayPercent(entry.winRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {achievements && (
        <section className="play-data-section" data-playdata-section="achievements">
          <h3>格斗成就</h3>
          <div className="play-data-time-grid">
            <div className="play-data-time">
              <span>排位赛对战次数</span>
              <strong>{achievements.totals.rankedMatches.toLocaleString('en-US')}</strong>
            </div>
            <div className="play-data-time">
              <span>休闲赛对战次数</span>
              <strong>{achievements.totals.casualMatches.toLocaleString('en-US')}</strong>
            </div>
            <div className="play-data-time">
              <span>比赛间对战次数（1vs1）</span>
              <strong>{achievements.totals.customRoomMatches.toLocaleString('en-US')}</strong>
            </div>
            <div className="play-data-time">
              <span>格斗中心对战次数</span>
              <strong>{achievements.totals.battleHubMatches.toLocaleString('en-US')}</strong>
            </div>
            <div className="play-data-time">
              <span>累计格斗点</span>
              <strong>{achievements.totals.totalFightPoints.toLocaleString('en-US')}</strong>
            </div>
            <div className="play-data-time">
              <span>挑战完成次数</span>
              <strong>{achievements.totals.challengeClearCount.toLocaleString('en-US')}</strong>
            </div>
            <div className="play-data-time">
              <span>V 对手最高达到排位</span>
              <strong>{achievements.rivalAi.highestRank ?? '—'}</strong>
            </div>
            <div className="play-data-time">
              <span>V 对手挑战完成数</span>
              <strong>{achievements.rivalAi.challengeCount.toLocaleString('en-US')}</strong>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}

interface PanelProps {
  shortId: string | null
  title?: string
  compact?: boolean
}

export function PlayDataPanel({ shortId, title = 'Play Data', compact = false }: PanelProps) {
  const [result, setResult] = useState<PlayerPlayDataResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setResult(null)
    setLoading(false)
    setError(null)
  }, [shortId])

  const valid = Boolean(shortId && /^\d{1,12}$/.test(shortId))

  const query = async (force: boolean): Promise<void> => {
    if (!shortId || !valid || loading) return
    setLoading(true)
    setError(null)
    try {
      const next = await window.api.playData(shortId, force)
      setResult(next)
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setLoading(false)
    }
  }

  return (
    <section
      className={compact ? 'card play-data-card compact' : 'card play-data-card'}
      data-playdata-short-id={shortId ?? ''}
      data-playdata-state={result ? 'loaded' : error ? 'error' : loading ? 'loading' : 'idle'}
    >
      <div className="card-header">
        <div>
          <h2>{title}</h2>
          <p className="muted small">手动按需查询，10 分钟内重复查询使用缓存</p>
        </div>
        <div className="button-row">
          {result ? (
            <button
              type="button"
              className="btn playdata-refresh"
              disabled={loading}
              onClick={() => void query(true)}
            >
              {loading ? '查询中…' : '刷新 Play Data'}
            </button>
          ) : (
            <button
              type="button"
              className="btn primary playdata-query"
              disabled={!valid || loading}
              onClick={() => void query(false)}
            >
              {loading ? '查询中…' : '查询 Play Data'}
            </button>
          )}
        </div>
      </div>

      {!valid && <p className="muted">仅支持数字玩家 ID 查询 Buckler Play Data。</p>}
      {loading && <LoadingBlock label="正在查询 Play Data…" />}
      {error && (
        <div className="report-error">
          <span>Play Data 查询失败：{error}</span>
          <button type="button" className="btn small" onClick={() => void query(false)}>
            重试
          </button>
        </div>
      )}
      {valid && !loading && !error && !result && (
        <p className="muted playdata-hint">
          点击“查询 Play Data”从 Buckler 获取游玩时长、角色段位、玩法点数、角色胜率与对位数据。
        </p>
      )}
      {!loading && result && <PlayDataContent result={result} />}
    </section>
  )
}
