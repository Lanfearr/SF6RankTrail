import type { BattleMode } from '@shared/types'
import { REPORT_PRESETS, type ReportPreset } from '../lib/reportFilter'

interface Props {
  preset: ReportPreset
  onPresetChange: (preset: ReportPreset) => void
  fromDate: string
  toDate: string
  onFromDateChange: (value: string) => void
  onToDateChange: (value: string) => void
  mode: BattleMode | 'all'
  onModeChange: (mode: BattleMode | 'all') => void
  character: string
  onCharacterChange: (character: string) => void
  characters: string[]
}

const MODE_OPTIONS: Array<{ value: BattleMode | 'all'; label: string }> = [
  { value: 'rank', label: '排位' },
  { value: 'casual', label: '休闲' },
  { value: 'custom', label: '自定义' },
  { value: 'all', label: '全部模式' }
]

export function ReportFilterBar({
  preset,
  onPresetChange,
  fromDate,
  toDate,
  onFromDateChange,
  onToDateChange,
  mode,
  onModeChange,
  character,
  onCharacterChange,
  characters
}: Props) {
  return (
    <div className="filter-bar report-filter-bar">
      <div className="pills report-preset-pills" role="group" aria-label="时间范围">
        {REPORT_PRESETS.map((entry) => (
          <button
            key={entry.value}
            type="button"
            className={preset === entry.value ? 'pill active' : 'pill'}
            aria-pressed={preset === entry.value}
            onClick={() => onPresetChange(entry.value)}
          >
            {entry.label}
          </button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="report-date-range">
          <input
            type="date"
            aria-label="开始日期"
            value={fromDate}
            onChange={(event) => onFromDateChange(event.target.value)}
          />
          <span className="muted">至</span>
          <input
            type="date"
            aria-label="结束日期"
            value={toDate}
            onChange={(event) => onToDateChange(event.target.value)}
          />
        </div>
      )}
      <label className="report-filter-field">
        <span>模式</span>
        <select
          aria-label="模式"
          value={mode}
          onChange={(event) => onModeChange(event.target.value as BattleMode | 'all')}
        >
          {MODE_OPTIONS.map((entry) => (
            <option key={entry.value} value={entry.value}>
              {entry.label}
            </option>
          ))}
        </select>
      </label>
      <label className="report-filter-field">
        <span>角色</span>
        <select
          aria-label="角色"
          value={character}
          onChange={(event) => onCharacterChange(event.target.value)}
        >
          <option value="all">全部角色</option>
          {characters.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
