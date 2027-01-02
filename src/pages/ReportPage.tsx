import { useEffect, useMemo, useState } from 'react'
import type { BattleMode } from '@shared/types'
import { BucketStatsSection } from '../components/BucketStatsSection'
import { CharacterMatrixSection } from '../components/CharacterMatrixSection'
import { EmptyState, LoadingBlock, PageHeader } from '../components/Page'
import { PeriodReportSection } from '../components/PeriodReportSection'
import { ReportFilterBar } from '../components/ReportFilterBar'
import { WinRateReportSection } from '../components/WinRateReportSection'
import { buildReportFilter, type ReportPreset } from '../lib/reportFilter'

interface Props {
  shortId: string | null
  lastEvent: string
}

type ReportTab = 'period' | 'winrate' | 'kline'

const TABS: Array<{ id: ReportTab; label: string }> = [
  { id: 'period', label: '周期报告' },
  { id: 'winrate', label: '胜率报告' },
  { id: 'kline', label: 'K 线图' }
]

export function ReportPage({ shortId, lastEvent }: Props) {
  const [tab, setTab] = useState<ReportTab>('period')
  const [preset, setPreset] = useState<ReportPreset>('7d')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [mode, setMode] = useState<BattleMode | 'all'>('rank')
  const [character, setCharacter] = useState('all')
  const [characters, setCharacters] = useState<string[]>([])
  const [clock, setClock] = useState(() => Date.now())

  useEffect(() => {
    setPreset('7d')
    setFromDate('')
    setToDate('')
    setMode('rank')
    setCharacter('all')
    setClock(Date.now())
  }, [shortId])

  useEffect(() => {
    setClock(Date.now())
  }, [lastEvent])

  useEffect(() => {
    if (!shortId) {
      setCharacters([])
      return
    }
    let cancelled = false
    void window.api
      .characterStats(shortId)
      .then((rows) => {
        if (!cancelled) setCharacters(rows.map((row) => row.character))
      })
      .catch(() => {
        if (!cancelled) setCharacters([])
      })
    return () => {
      cancelled = true
    }
  }, [shortId, lastEvent])

  const { filter, error, label } = useMemo(
    () =>
      buildReportFilter({
        shortId,
        preset,
        fromDate,
        toDate,
        mode,
        character,
        now: clock
      }),
    [shortId, preset, fromDate, toDate, mode, character, clock]
  )

  return (
    <div className="page report-page">
      <PageHeader title="报告" subtitle="周期对比、胜率分析与 K 线趋势" />
      {!shortId ? (
        <EmptyState title="尚未选择账号" detail="请先登录或在设置中添加账号。" />
      ) : (
        <>
          <ReportFilterBar
            preset={preset}
            onPresetChange={(value) => {
              setPreset(value)
              if (value !== 'custom') setClock(Date.now())
            }}
            fromDate={fromDate}
            toDate={toDate}
            onFromDateChange={setFromDate}
            onToDateChange={setToDate}
            mode={mode}
            onModeChange={setMode}
            character={character}
            onCharacterChange={setCharacter}
            characters={characters}
          />
          <div className="report-range-summary muted">
            {error ? '筛选条件待修正' : `统计范围：${label}`}
          </div>
          {error ? (
            <div className="report-error">
              <span>{error}</span>
            </div>
          ) : (
            <>
              <div className="pills report-tabs" role="tablist" aria-label="报告类型">
                {TABS.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === entry.id}
                    className={tab === entry.id ? 'pill active' : 'pill'}
                    onClick={() => setTab(entry.id)}
                  >
                    {entry.label}
                  </button>
                ))}
              </div>
              <div className="report-tab-body" data-tab={tab}>
                {tab === 'period' && filter && <PeriodReportSection filter={filter} />}
                {tab === 'winrate' && filter && (
                  <>
                    <WinRateReportSection filter={filter} />
                    <BucketStatsSection filter={filter} />
                    <CharacterMatrixSection filter={filter} />
                  </>
                )}
                {tab === 'kline' && (
                  <div className="card report-placeholder">
                    <LoadingBlock label="K 线图将在后续步骤接入" />
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
