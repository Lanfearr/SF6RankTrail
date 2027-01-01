import type { BattleMode } from '@shared/types'

export const MODE_OPTIONS: Array<{ value: BattleMode; label: string }> = [
  { value: 'rank', label: '排位' },
  { value: 'casual', label: '休闲' },
  { value: 'custom', label: '自定义' },
  { value: 'hub', label: '战斗大厅' },
  { value: 'tournament', label: '锦标赛' },
  { value: 'unknown', label: '未知模式' }
]

export function modeLabel(mode: BattleMode | null | undefined): string {
  if (!mode) return '排位'
  return MODE_OPTIONS.find((entry) => entry.value === mode)?.label ?? mode
}

export function modeShortLabel(mode: BattleMode | null | undefined): string {
  if (!mode || mode === 'rank') return '排位'
  if (mode === 'casual') return '休闲'
  if (mode === 'custom') return '自定义'
  if (mode === 'hub') return '大厅'
  if (mode === 'tournament') return '锦标赛'
  return '未知'
}
