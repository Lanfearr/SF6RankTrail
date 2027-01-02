import { useEffect, useState } from 'react'
import type { Match, UpdateCheckResult } from '@shared/types'
import { SETTINGS_WINDOW_MODE_KEY, parseSettingsWindowMode } from '@shared/displaySettings'
import { useDisplayExperience } from './lib/display'
import { useRealtime } from './lib/useRealtime'
import { CharactersPage } from './pages/CharactersPage'
import { DiagnosticsPage } from './pages/DiagnosticsPage'
import { ExportPage } from './pages/ExportPage'
import { MatchDetailPage } from './pages/MatchDetailPage'
import { MatchesPage } from './pages/MatchesPage'
import { OpponentDetailPage } from './pages/OpponentDetailPage'
import { OpponentsPage } from './pages/OpponentsPage'
import { OverviewPage } from './pages/OverviewPage'
import { PlayDataPage } from './pages/PlayDataPage'
import { ProgressPage } from './pages/ProgressPage'
import { ReportPage } from './pages/ReportPage'
import { SeasonPage } from './pages/SeasonPage'
import { SessionsPage } from './pages/SessionsPage'
import { SettingsPage } from './pages/SettingsPage'
import { useAppStore } from './store/useAppStore'

type Page =
  | 'overview'
  | 'sessions'
  | 'progress'
  | 'matches'
  | 'detail'
  | 'characters'
  | 'opponents'
  | 'opponent'
  | 'season'
  | 'report'
  | 'playdata'
  | 'export'
  | 'diagnostics'
  | 'settings'

const NAV: Array<{ page: Page; label: string }> = [
  { page: 'overview', label: '概览' },
  { page: 'sessions', label: '会话历史' },
  { page: 'progress', label: '目标与趋势' },
  { page: 'matches', label: '对战记录' },
  { page: 'detail', label: '对战详情' },
  { page: 'characters', label: '角色统计' },
  { page: 'opponents', label: '对手分析' },
  { page: 'season', label: '赛季报告' },
  { page: 'report', label: '报告' },
  { page: 'playdata', label: 'Play Data' },
  { page: 'export', label: '数据导出 / 备份' },
  { page: 'diagnostics', label: '数据同步' },
  { page: 'settings', label: '设置' }
]

export default function App() {
  useRealtime()
  useDisplayExperience()

  const players = useAppStore((state) => state.players)
  const activeShortId = useAppStore((state) => state.activeShortId)
  const sync = useAppStore((state) => state.sync)
  const lastEvent = useAppStore((state) => state.lastEvent)
  const warning = useAppStore((state) => state.warning)
  const setActive = useAppStore((state) => state.setActive)
  const clearWarning = useAppStore((state) => state.clearWarning)

  const [page, setPage] = useState<Page>('overview')
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null)
  const [selectedOpponent, setSelectedOpponent] = useState<{
    id: string
    name: string | null
  } | null>(null)
  const [matchesTagPreset, setMatchesTagPreset] = useState<string | null>(null)
  const [version, setVersion] = useState('')
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null)
  const [updateDismissed, setUpdateDismissed] = useState(false)

  useEffect(() => {
    void window.api.getVersion().then(setVersion)
  }, [])

  useEffect(() => {
    void window.api.getUpdateState().then((state) => {
      if (state?.available) setUpdateInfo(state)
    })
    return window.api.onUpdateAvailable((result) => {
      if (!result.available) return
      setUpdateInfo(result)
      setUpdateDismissed(false)
    })
  }, [])

  const navigate = (next: Page): void => {
    if (next === 'matches') setMatchesTagPreset(null)
    if (next === 'settings') {
      void window.api.getSetting(SETTINGS_WINDOW_MODE_KEY).then((value) => {
        if (parseSettingsWindowMode(value) === 'separate') {
          window.api.openSettingsWindow()
        } else {
          setPage('settings')
        }
      })
      return
    }
    setPage(next)
  }

  const openMatch = (match: Match): void => {
    setSelectedMatch(match)
    setPage('detail')
  }

  const openOpponent = (opponentId: string, opponentName: string | null): void => {
    setSelectedOpponent({ id: opponentId, name: opponentName })
    setPage('opponent')
  }

  const openTag = (tag: string): void => {
    setMatchesTagPreset(tag)
    setPage('matches')
  }

  useEffect(() => {
    setSelectedOpponent(null)
  }, [activeShortId])

  useEffect(
    () =>
      window.api.onMatchOpen((match) => {
        setSelectedMatch(match)
        setPage('detail')
      }),
    []
  )

  const renderPage = () => {
    switch (page) {
      case 'overview':
        return <OverviewPage onSelectMatch={openMatch} />
      case 'sessions':
        return <SessionsPage shortId={activeShortId} lastEvent={lastEvent} />
      case 'progress':
        return <ProgressPage shortId={activeShortId} lastEvent={lastEvent} />
      case 'matches':
        return (
          <MatchesPage
            shortId={activeShortId}
            onSelectMatch={openMatch}
            onOpenOpponent={openOpponent}
            initialTag={matchesTagPreset}
            onTagConsumed={() => setMatchesTagPreset(null)}
          />
        )
      case 'detail':
        return (
          <MatchDetailPage
            shortId={activeShortId}
            selectedMatch={selectedMatch}
            onOpenTag={openTag}
            onOpenOpponent={openOpponent}
          />
        )
      case 'characters':
        return <CharactersPage shortId={activeShortId} lastEvent={lastEvent} />
      case 'opponents':
        return (
          <OpponentsPage
            shortId={activeShortId}
            lastEvent={lastEvent}
            onSelectOpponent={openOpponent}
          />
        )
      case 'opponent':
        return (
          <OpponentDetailPage
            shortId={activeShortId}
            opponent={selectedOpponent}
            onBack={() => setPage('opponents')}
          />
        )
      case 'season':
        return <SeasonPage shortId={activeShortId} lastEvent={lastEvent} />
      case 'report':
        return <ReportPage shortId={activeShortId} lastEvent={lastEvent} />
      case 'playdata':
        return <PlayDataPage shortId={activeShortId} />
      case 'export':
        return <ExportPage shortId={activeShortId} />
      case 'diagnostics':
        return <DiagnosticsPage shortId={activeShortId} lastEvent={lastEvent} />
      case 'settings':
        return <SettingsPage />
    }
  }

  return (
    <div className="main-shell">
      <header className="main-header">
        <div className="main-brand">
          <strong>SF6 RankTrail</strong>
          <span className="muted">Street Fighter 6 战绩面板</span>
        </div>
        <div className="main-header-actions">
          <label className="account-select">
            <span>账号</span>
            <select
              value={activeShortId ?? ''}
              onChange={(event) => setActive(event.target.value)}
              disabled={players.length === 0}
            >
              {players.length === 0 && <option value="">未添加账号</option>}
              {players.map((player) => (
                <option key={player.shortId} value={player.shortId}>
                  {player.displayName ?? player.cfn ?? player.shortId}
                </option>
              ))}
            </select>
          </label>
          <span className={sync.state === 'error' ? 'sync-pill error' : 'sync-pill'}>
            <span className="sync-dot" />
            {sync.state}
          </span>
          <button className="btn primary" onClick={() => window.api.openChart()}>
            打开图表
          </button>
        </div>
      </header>

      {warning && (
        <div className="banner">
          <span>{warning}</span>
          <button className="btn small" onClick={clearWarning}>
            忽略
          </button>
        </div>
      )}

      {updateInfo?.available && !updateDismissed && (
        <div className="banner update-banner">
          <span>
            发现新版本 v{updateInfo.latestVersion}（当前 v{updateInfo.currentVersion}）
          </span>
          <div className="button-row">
            <button className="btn small primary" onClick={() => setPage('settings')}>
              查看更新
            </button>
            <button className="btn small" onClick={() => setUpdateDismissed(true)}>
              忽略
            </button>
          </div>
        </div>
      )}

      <div className="main-body">
        <nav className="main-nav">
          {NAV.map((item) => (
            <button
              key={item.page}
              className={
                page === item.page || (page === 'opponent' && item.page === 'opponents')
                  ? 'nav-item active'
                  : 'nav-item'
              }
              onClick={() => navigate(item.page)}
            >
              {item.label}
            </button>
          ))}
          <div className="nav-footer">
            <span className="muted small">最近事件</span>
            <span>{lastEvent}</span>
            {version && <span className="app-version">v{version}</span>}
          </div>
        </nav>
        <main className="main-content">{renderPage()}</main>
      </div>
    </div>
  )
}
