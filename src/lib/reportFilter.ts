import type { BattleMode, ReportFilter } from '@shared/types'

export type ReportPreset = '7d' | '30d' | 'custom'

export const REPORT_PRESETS: Array<{ value: ReportPreset; label: string }> = [
  { value: '7d', label: '最近 7 天' },
  { value: '30d', label: '最近 30 天' },
  { value: 'custom', label: '自定义' }
]

export const REPORT_DAY_MS = 24 * 60 * 60 * 1000
export const MAX_CUSTOM_REPORT_DAYS = 30

export interface ReportFilterInput {
  shortId: string | null
  preset: ReportPreset
  fromDate: string
  toDate: string
  mode: BattleMode | 'all'
  character: string
  now: number
}

export interface ReportFilterResult {
  filter: ReportFilter | null
  error: string | null
  label: string
}

export function buildReportFilter(input: ReportFilterInput): ReportFilterResult {
  const { shortId, preset, fromDate, toDate, mode, character, now } = input
  if (!shortId) return { filter: null, error: null, label: '' }

  const modeFilter = mode === 'all' ? null : mode
  const characterFilter = character && character !== 'all' ? character : null

  if (preset === '7d' || preset === '30d') {
    const days = preset === '7d' ? 7 : 30
    return {
      filter: {
        shortId,
        from: now - days * REPORT_DAY_MS,
        to: now,
        mode: modeFilter,
        character: characterFilter
      },
      error: null,
      label: `最近 ${days} 天`
    }
  }

  if (!fromDate || !toDate) {
    return { filter: null, error: '请选择开始和结束日期', label: '自定义' }
  }
  const from = new Date(`${fromDate}T00:00:00`).getTime()
  const toDay = new Date(`${toDate}T00:00:00`).getTime()
  if (!Number.isFinite(from) || !Number.isFinite(toDay)) {
    return { filter: null, error: '日期格式无效', label: '自定义' }
  }
  if (from > toDay) {
    return { filter: null, error: '结束日期不能早于开始日期', label: '自定义' }
  }
  const to = toDay + REPORT_DAY_MS
  if (to - from > MAX_CUSTOM_REPORT_DAYS * REPORT_DAY_MS) {
    return { filter: null, error: `自定义范围不能超过 ${MAX_CUSTOM_REPORT_DAYS} 天`, label: '自定义' }
  }
  return {
    filter: {
      shortId,
      from,
      to,
      mode: modeFilter,
      character: characterFilter
    },
    error: null,
    label: `${fromDate} ~ ${toDate}`
  }
}

export function formatWinRate(rate: number): string {
  return `${Math.round(rate * 100)}%`
}

export function formatWinRateDelta(delta: number): string {
  const points = delta * 100
  return `${points > 0 ? '+' : ''}${points.toFixed(1)} pt`
}
