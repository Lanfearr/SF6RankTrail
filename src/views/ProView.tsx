import { useEffect, useMemo, useState } from 'react'
import type { Match, MatchResult, RatingKind, RatingPoint } from '@shared/types'
import {
  PRO_LAYOUT_MODULES,
  PRO_LAYOUT_SETTING_KEY,
  PRO_SIZE_PRESETS,
  defaultProLayout,
  moveProLayoutModule,
  parseProLayout,
  proLayoutDensity,
  serializeProLayout,
  setProLayoutModuleVisible,
  setProLayoutSize,
  visibleProLayoutModules,
  type ProLayoutConfig,
  type ProLayoutModuleId,
  type ProSizePreset
} from '../../shared/proLayout'
import { resolveRankName } from '../../shared/rank'
import { CharacterIcon } from '../components/CharacterIcon'
import { ProStreakView } from '../components/ProStreakView'
import { ProWinRateView } from '../components/ProWinRateView'
import { ShareCardModal } from '../components/ShareCardModal'
import { TrendChart } from '../components/TrendChart'
import { buildSessionShareCard, type ShareCardModel } from '../lib/shareCard'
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
const SIZE_PRESET_ORDER: ProSizePreset[] = ['small', 'medium', 'large']

function resultLabel(result: MatchResult): string {
  return result === 'win' ? '胜' : result === 'loss' ? '负' : '平'
}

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
  const [layout, setLayout] = useState<ProLayoutConfig>(() => defaultProLayout())
  const [layoutOpen, setLayoutOpen] = useState(false)
  const [shareModel, setShareModel] = useState<ShareCardModel | null>(null)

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
      window.api.getSetting('proTheme'),
      window.api.getSetting(PRO_LAYOUT_SETTING_KEY)
    ]).then(([savedMode, savedTheme, savedLayout]) => {
      if (cancelled) return
      setViewMode(parseProViewMode(savedMode))
      setTheme(parseProTheme(savedTheme))
      setLayout(parseProLayout(savedLayout))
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

  const applyLayout = (next: ProLayoutConfig): void => {
    setLayout(next)
    void window.api.setSetting(PRO_LAYOUT_SETTING_KEY, serializeProLayout(next))
  }

  const changeLayoutSize = (size: ProSizePreset): void => {
    applyLayout(setProLayoutSize(layout, size))
    window.api.chartApplySizePreset(size)
  }

  const toggleModule = (id: ProLayoutModuleId): void => {
    const current = layout.modules.find((entry) => entry.id === id)
    applyLayout(setProLayoutModuleVisible(layout, id, !(current?.visible ?? false)))
  }

  const moveModule = (id: ProLayoutModuleId, direction: -1 | 1): void => {
    applyLayout(moveProLayoutModule(layout, id, direction))
  }

  const resetLayout = (): void => {
    const next = defaultProLayout()
    applyLayout(next)
    window.api.chartApplySizePreset(next.size)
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

  const rankSnapshot = kind === 'MR' ? dashboard?.latestMr : dashboard?.latestLp
  const rankName = useMemo(() => {
    if (!rankSnapshot || rankSnapshot.value <= 0) return null
    if (kind === 'MR') return resolveRankName({ mr: rankSnapshot.value })
    return resolveRankName({
      lp: rankSnapshot.value,
      mr: dashboard?.latestMr?.value ?? null
    })
  }, [dashboard?.latestMr?.value, kind, rankSnapshot])

  const latestOpponent = recentMatches[0] ?? null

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

  const openShare = (): void => {
    if (!dashboard) return
    setShareModel(
      buildSessionShareCard({
        accountName:
          dashboard.player.displayName ??
          dashboard.player.cfn ??
          dashboard.player.shortId ??
          '未选择账号',
        kind,
        rating: rankSnapshot?.value ?? stats.current ?? null,
        character: rankSnapshot?.character ?? recentCharacter,
        session,
        rankName,
        recent: {
          matches: recentSummary.matches,
          wins: recentSummary.wins,
          losses: recentSummary.losses,
          winRate: recentSummary.winRate,
          longestWinStreak: recentSummary.longestWinStreak,
          longestLossStreak: recentSummary.longestLossStreak
        }
      })
    )
  }

  const visibleModules = useMemo(() => visibleProLayoutModules(layout), [layout])
  const density = proLayoutDensity(layout)

  const renderModule = (id: ProLayoutModuleId) => {
    switch (id) {
      case 'summary':
        return (
          <div className="session-summary" data-pro-module="summary" key={id}>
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
        )
      case 'rating':
        return (
          <div className="toolbar chart-controls" data-pro-module="rating" key={id}>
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
        )
      case 'viewControls':
        return (
          <div className="pro-view-controls" data-pro-module="viewControls" key={id}>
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
        )
      case 'stats':
        return (
          <div className="stats-inline chart-stats" data-pro-module="stats" key={id}>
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
        )
      case 'rank':
        return (
          <div className="pro-extra-module pro-rank-module" data-pro-module="rank" key={id}>
            <div className="pro-module-title">段位/排名</div>
            {rankName ? (
              <div className="pro-module-body">
                <strong className="pro-rank-name">{rankName}</strong>
                <span className="muted">
                  {kind} {rankSnapshot?.value.toLocaleString() ?? '—'}
                  {rankSnapshot?.character ? ` · ${rankSnapshot.character}` : ''}
                </span>
              </div>
            ) : (
              <span className="muted">暂无段位数据</span>
            )}
          </div>
        )
      case 'opponent':
        return (
          <div className="pro-extra-module pro-opponent-module" data-pro-module="opponent" key={id}>
            <div className="pro-module-title">最近对手</div>
            {latestOpponent ? (
              <div className="pro-module-body pro-opponent-body">
                <CharacterIcon name={latestOpponent.oppChar} result={latestOpponent.result} />
                <div className="pro-opponent-meta">
                  <strong>
                    {latestOpponent.opponentName ?? latestOpponent.opponentId ?? '未知对手'}
                  </strong>
                  <span className="muted">
                    {latestOpponent.oppChar ?? '—'} · {resultLabel(latestOpponent.result)}
                    {latestOpponent.oppMr && latestOpponent.oppMr > 0
                      ? ` · MR ${latestOpponent.oppMr.toLocaleString()}`
                      : latestOpponent.oppLp && latestOpponent.oppLp > 0
                        ? ` · LP ${latestOpponent.oppLp.toLocaleString()}`
                        : ''}
                  </span>
                </div>
              </div>
            ) : (
              <span className="muted">暂无对局</span>
            )}
          </div>
        )
      case 'status':
        return (
          <div className="chart-status" data-pro-module="status" key={id}>
            <span className="status">
              {sync.state}
              {sync.message ? ` · ${sync.message}` : ''}
            </span>
            <span className="muted">{shortId ?? '未选择账号'}</span>
          </div>
        )
    }
  }

  return (
    <div
      className={`pro pro-chart pro-size-${layout.size}`}
      data-pro-view={viewMode}
      data-pro-theme={theme}
      data-pro-layout-size={layout.size}
      data-pro-layout-density={density}
    >
      <main className="main-panel chart-layout">
        <aside className="session-hero chart-sidebar">
          {visibleModules.map(renderModule)}
          <div className="pro-sidebar-footer">
            <button className="chip session-refresh" disabled={!shortId || busy} onClick={refresh}>
              刷新
            </button>
            <button
              className="chip pro-share-session"
              type="button"
              disabled={!dashboard}
              onClick={openShare}
            >
              分享
            </button>
            <button
              className={layoutOpen ? 'chip pro-layout-toggle active' : 'chip pro-layout-toggle'}
              type="button"
              aria-expanded={layoutOpen}
              onClick={() => setLayoutOpen((open) => !open)}
            >
              布局
            </button>
          </div>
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

      {layoutOpen && (
        <div className="pro-layout-panel" role="dialog" aria-label="Pro 布局设置">
          <div className="pro-layout-header">
            <strong>Pro 布局</strong>
            <button className="chip" type="button" onClick={() => setLayoutOpen(false)}>
              完成
            </button>
          </div>

          <div className="pro-layout-section">
            <span className="pro-layout-label">尺寸预设</span>
            <div className="pills pro-layout-size-pills" role="group" aria-label="Pro 尺寸预设">
              {SIZE_PRESET_ORDER.map((preset) => {
                const active = layout.size === preset
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    className={active ? 'pill active' : 'pill'}
                    data-size-preset={preset}
                    onClick={() => changeLayoutSize(preset)}
                  >
                    {PRO_SIZE_PRESETS[preset].label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="pro-layout-section">
            <span className="pro-layout-label">模块</span>
            <ul className="pro-layout-module-list">
              {layout.modules.map((module, index) => {
                const meta = PRO_LAYOUT_MODULES.find((entry) => entry.id === module.id)
                const label = meta?.label ?? module.id
                return (
                  <li key={module.id} data-layout-module={module.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={module.visible}
                        onChange={() => toggleModule(module.id)}
                      />
                      <span>{label}</span>
                    </label>
                    <div className="pro-layout-move">
                      <button
                        type="button"
                        className="chip"
                        disabled={index === 0}
                        aria-label={`上移${label}`}
                        onClick={() => moveModule(module.id, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="chip"
                        disabled={index === layout.modules.length - 1}
                        aria-label={`下移${label}`}
                        onClick={() => moveModule(module.id, 1)}
                      >
                        ↓
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>

          <button className="btn small pro-layout-reset" type="button" onClick={resetLayout}>
            重置默认布局
          </button>
        </div>
      )}

      {shareModel && (
        <ShareCardModal model={shareModel} theme={theme} onClose={() => setShareModel(null)} />
      )}
    </div>
  )
}
