import { useEffect, useMemo, useState } from 'react'
import type { Match, RatingKind, RatingPoint } from '@shared/types'
import { ProStreakView } from '../components/ProStreakView'
import { ProWinRateView } from '../components/ProWinRateView'
import { TrendChart } from '../components/TrendChart'
import {
  DEFAULT_PRO_THEME,
  DEFAULT_PRO_VIEW_MODE,
  PRO_THEMES,
  PRO_THEME_OPTIONS,
  PRO_VIEW_MODES,
  buildProStreakSummary,
  parseProTheme,
  parseProViewMode,
  type ProTheme,
  type ProViewMode
} from '../lib/proView'
import { buildChartPoints, buildRatingDeltas } from '../lib/ratings'
import { useAppStore } from '../store/useAppStore'

const RECENT_MATCH_LIMIT = 20

export function ProView() {
  const dashboards = useAppStore((state) => state.dashboards)
  const activeShortId = useAppStore((state) => state.activeShortId)
  const sync = useAppStore((state) => state.sync)
  const lastEvent = useAppStore((state) => state.lastEvent)
  const refreshSession = useAppStore((state) => state.refreshSession)

  const [kind, setKind] = useState<RatingKind>('MR')
  const [character, setCharacter] = useState<string | null>(null)
  const [points, setPoints] = useState<RatingPoint[]>([])
  const [matches, setMatches] = useState<Match[]>([])
  const [busy, setBusy] = useState(false)
  const [viewMode, setViewMode] = useState<ProViewMode>(DEFAULT_PRO_VIEW_MODE)
  const [theme, setTheme] = useState<ProTheme>(DEFAULT_PRO_THEME)

  const dashboard = useMemo(
    () =>
      dashboards.find((entry) => entry.player.shortId === activeShortId) ?? dashboards[0] ?? null,
    [dashboards, activeShortId]
  )
  const shortId = dashboard?.player.shortId ?? null

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      window.api.getSetting('proViewMode'),
      window.api.getSetting('proTheme')
    ]).then(([savedMode, savedTheme]) => {
      if (cancelled) return
      setViewMode(parseProViewMode(savedMode))
      setTheme(parseProTheme(savedTheme))
    })
    return () => {
      cancelled = true
    }
  }, [])

  const changeViewMode = (next: ProViewMode): void => {
    setViewMode(next)
    void window.api.setSetting('proViewMode', next)
  }

  const changeTheme = (next: ProTheme): void => {
    setTheme(next)
    void window.api.setSetting('proTheme', next)
  }

  useEffect(() => {
    if (!shortId) {
      setPoints([])
      setMatches([])
      return
    }

    let cancelled = false
    void (async () => {
      const [series, recent] = await Promise.all([
        window.api.ratingSeries({ shortId, kind }),
        window.api.listMatches({ shortId, limit: 100 })
      ])
      if (!cancelled) {
        setPoints(series)
        setMatches(recent)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [shortId, kind, lastEvent])

  useEffect(() => {
    setCharacter(null)
  }, [shortId])

  const recentMatches = useMemo(() => matches.slice(0, RECENT_MATCH_LIMIT), [matches])
  const windowStart =
    recentMatches.length === RECENT_MATCH_LIMIT
      ? (recentMatches[recentMatches.length - 1]?.playedAt ?? null)
      : null

  const windowPoints = useMemo(
    () =>
      windowStart === null ? points : points.filter((point) => point.observedAt >= windowStart),
    [points, windowStart]
  )

  const characters = useMemo(
    () => [
      ...new Set(
        windowPoints
          .filter((point) => point.source === 'battlelog')
          .map((point) => point.character)
          .filter((value): value is string => Boolean(value))
      )
    ],
    [windowPoints]
  )

  const recentCharacter =
    recentMatches[0]?.myChar ?? windowPoints[windowPoints.length - 1]?.character ?? null
  const selectedCharacter = character ?? recentCharacter ?? 'all'
  const effectiveCharacter =
    selectedCharacter === 'all' || characters.includes(selectedCharacter)
      ? selectedCharacter
      : 'all'

  const filtered = useMemo(
    () =>
      effectiveCharacter === 'all'
        ? windowPoints
        : windowPoints.filter((point) => point.character === effectiveCharacter),
    [windowPoints, effectiveCharacter]
  )

  const chartPoints = useMemo(() => buildChartPoints(filtered, matches), [filtered, matches])

  const stats = useMemo(() => {
    const values = filtered.map((point) => point.value)
    return {
      current: values.length ? values[values.length - 1] : null,
      high: values.length ? Math.max(...values) : null,
      low: values.length ? Math.min(...values) : null,
      count: filtered.length
    }
  }, [filtered])

  const ratingDeltas = useMemo(() => buildRatingDeltas(points), [points])
  const recentSummary = useMemo(
    () => buildProStreakSummary(recentMatches, effectiveCharacter),
    [recentMatches, effectiveCharacter]
  )

  const session = dashboard?.session ?? null
  const sessionDelta = session ? (kind === 'LP' ? session.lpDelta : session.ratingDelta) : null
  const sessionDeltaClass =
    sessionDelta === null ? '' : sessionDelta > 0 ? 'up' : sessionDelta < 0 ? 'down' : ''
  const sessionDeltaText =
    sessionDelta === null ? '—' : `${sessionDelta > 0 ? '+' : ''}${sessionDelta.toLocaleString()}`

  const refresh = (): void => {
    if (!shortId) return
    setBusy(true)
    void refreshSession(shortId).finally(() => setBusy(false))
  }

  return (
    <div
      className="pro pro-chart"
      data-pro-view={viewMode}
      data-pro-theme={theme}
    >
      <main className="main-panel chart-layout">
        <aside className="session-hero chart-sidebar">
          <div className="session-summary">
            <div className="session-line">
              <div className={`session-gain ${sessionDeltaClass}`}>{sessionDeltaText}</div>
              <span className="session-kind">{kind}</span>
              <span className="session-label">本次会话净上分</span>
            </div>
            <div className="session-meta">
              {session
                ? `${session.matches} 场 · ${session.wins}W ${session.losses}L`
                : '0 场 · 0W 0L'}
            </div>
          </div>

          <div className="toolbar chart-controls">
            <div className="pills">
              {(['MR', 'LP'] as const).map((value) => (
                <button
                  key={value}
                  className={kind === value ? 'pill active' : 'pill'}
                  onClick={() => setKind(value)}
                >
                  {value}
                </button>
              ))}
            </div>
            <select
              className="select chart-character-select"
              value={effectiveCharacter}
              onChange={(event) => setCharacter(event.target.value)}
            >
              <option value="all">全部角色</option>
              {characters.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="pro-view-controls">
            <div className="pills pro-view-pills" role="group" aria-label="Pro 视图">
              {PRO_VIEW_MODES.map((entry) => (
                <button
                  key={entry.value}
                  type="button"
                  aria-pressed={viewMode === entry.value}
                  className={viewMode === entry.value ? 'pill active' : 'pill'}
                  onClick={() => changeViewMode(entry.value)}
                >
                  {entry.label}
                </button>
              ))}
            </div>
            <div className="pills pro-theme-pills" role="group" aria-label="图表配色">
              {PRO_THEME_OPTIONS.map((entry) => {
                const active = theme === entry.value
                return (
                  <button
                    key={entry.value}
                    type="button"
                    aria-pressed={active}
                    className={active ? 'pill active' : 'pill'}
                    style={
                      active
                        ? {
                            borderColor: PRO_THEMES[entry.value].accent,
                            color: PRO_THEMES[entry.value].accent
                          }
                        : undefined
                    }
                    title={`${entry.label}配色`}
                    onClick={() => changeTheme(entry.value)}
                  >
                    <span
                      className="pro-theme-dot"
                      style={{ backgroundColor: PRO_THEMES[entry.value].accent }}
                    />
                    {entry.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="stats-inline chart-stats">
            {viewMode === 'trend' ? (
              <>
                <div className="chart-stat">
                  <span>最近场次</span>
                  <strong>{Math.min(RECENT_MATCH_LIMIT, matches.length)} 场</strong>
                </div>
                <div className="chart-stat">
                  <span>当前</span>
                  <strong>{stats.current?.toLocaleString() ?? '—'}</strong>
                </div>
                <div className="chart-stat">
                  <span>最高</span>
                  <strong>{stats.high?.toLocaleString() ?? '—'}</strong>
                </div>
                <div className="chart-stat">
                  <span>最低</span>
                  <strong>{stats.low?.toLocaleString() ?? '—'}</strong>
                </div>
              </>
            ) : viewMode === 'winrate' ? (
              <>
                <div className="chart-stat">
                  <span>最近场次</span>
                  <strong>{recentSummary.matches} 场</strong>
                </div>
                <div className="chart-stat">
                  <span>胜率</span>
                  <strong>
                    {recentSummary.matches > 0
                      ? `${Math.round(recentSummary.winRate * 100)}%`
                      : '—'}
                  </strong>
                </div>
                <div className="chart-stat">
                  <span>最长连胜</span>
                  <strong>{recentSummary.longestWinStreak}</strong>
                </div>
                <div className="chart-stat">
                  <span>最长连败</span>
                  <strong>{recentSummary.longestLossStreak}</strong>
                </div>
              </>
            ) : (
              <>
                <div className="chart-stat">
                  <span>最近场次</span>
                  <strong>{recentSummary.matches} 场</strong>
                </div>
                <div className="chart-stat">
                  <span>当前</span>
                  <strong>
                    {recentSummary.currentStreak.kind === 'win'
                      ? `${recentSummary.currentStreak.length} 连胜`
                      : recentSummary.currentStreak.kind === 'loss'
                        ? `${recentSummary.currentStreak.length} 连败`
                        : '—'}
                  </strong>
                </div>
                <div className="chart-stat">
                  <span>最长连胜</span>
                  <strong>{recentSummary.longestWinStreak}</strong>
                </div>
                <div className="chart-stat">
                  <span>最长连败</span>
                  <strong>{recentSummary.longestLossStreak}</strong>
                </div>
              </>
            )}
          </div>

          <div className="chart-status">
            <span className="status">
              {sync.state}
              {sync.message ? ` · ${sync.message}` : ''}
            </span>
            <span className="muted">{shortId ?? '未选择账号'}</span>
          </div>

          <button className="chip session-refresh" disabled={!shortId || busy} onClick={refresh}>
            刷新
          </button>
        </aside>

        <section className="chart-column">
          {viewMode === 'trend' ? (
            <TrendChart
              points={chartPoints}
              kind={kind}
              matches={matches}
              deltas={ratingDeltas}
              theme={theme}
              onSelectMatch={(match) => window.api.openMatchDetail(match)}
            />
          ) : viewMode === 'winrate' ? (
            <ProWinRateView
              matches={recentMatches}
              character={effectiveCharacter}
              theme={theme}
            />
          ) : (
            <ProStreakView matches={recentMatches} character={effectiveCharacter} />
          )}
        </section>
      </main>
    </div>
  )
}
