import { useRealtime } from './lib/useRealtime'
import { useDisplayExperience } from './lib/display'
import { SettingsPage } from './pages/SettingsPage'

export function SettingsWindowApp() {
  useRealtime()
  useDisplayExperience()

  return (
    <div className="settings-window-shell">
      <header className="main-header settings-window-header">
        <div className="main-brand">
          <strong>SF6 RankTrail</strong>
          <span className="muted">设置（独立窗口）</span>
        </div>
        <div className="main-header-actions">
          <button
            className="btn settings-window-close-btn"
            onClick={() => window.api.closeSettingsWindow()}
          >
            关闭窗口
          </button>
        </div>
      </header>
      <main className="settings-window-content">
        <SettingsPage standalone />
      </main>
    </div>
  )
}
