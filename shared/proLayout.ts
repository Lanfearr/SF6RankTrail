export const PRO_LAYOUT_SETTING_KEY = 'proLayout'

export const PRO_LAYOUT_VERSION = 1

export type ProLayoutModuleId =
  | 'summary'
  | 'rating'
  | 'viewControls'
  | 'stats'
  | 'rank'
  | 'opponent'
  | 'status'

export type ProSizePreset = 'small' | 'medium' | 'large'

export type ProLayoutDensity = 'compact' | 'standard' | 'large'

export interface ProLayoutModule {
  id: ProLayoutModuleId
  visible: boolean
}

export interface ProLayoutConfig {
  version: typeof PRO_LAYOUT_VERSION
  size: ProSizePreset
  modules: ProLayoutModule[]
}

export interface ProSizePresetInfo {
  label: string
  density: ProLayoutDensity
  window: { width: number; height: number }
}

export const PRO_LAYOUT_MODULES: ReadonlyArray<{ id: ProLayoutModuleId; label: string }> = [
  { id: 'summary', label: '会话净上分' },
  { id: 'rating', label: '分数与角色筛选' },
  { id: 'viewControls', label: '视图与配色' },
  { id: 'stats', label: '数据统计' },
  { id: 'rank', label: '段位/排名' },
  { id: 'opponent', label: '最近对手' },
  { id: 'status', label: '同步状态' }
]

export const DEFAULT_PRO_LAYOUT_MODULE_IDS: readonly ProLayoutModuleId[] = [
  'summary',
  'rating',
  'viewControls',
  'stats',
  'rank',
  'opponent',
  'status'
]

const DEFAULT_VISIBLE_MODULES = new Set<ProLayoutModuleId>([
  'summary',
  'rating',
  'viewControls',
  'stats',
  'status'
])

export const PRO_SIZE_PRESETS: Record<ProSizePreset, ProSizePresetInfo> = {
  small: {
    label: '小',
    density: 'compact',
    window: { width: 820, height: 560 }
  },
  medium: {
    label: '中',
    density: 'standard',
    window: { width: 960, height: 660 }
  },
  large: {
    label: '大',
    density: 'large',
    window: { width: 1180, height: 780 }
  }
}

const MODULE_IDS = new Set<string>(PRO_LAYOUT_MODULES.map((entry) => entry.id))

function normalizeSize(value: unknown): ProSizePreset {
  return value === 'small' || value === 'large' ? value : 'medium'
}

function defaultModules(): ProLayoutModule[] {
  return DEFAULT_PRO_LAYOUT_MODULE_IDS.map((id) => ({
    id,
    visible: DEFAULT_VISIBLE_MODULES.has(id)
  }))
}

export function defaultProLayout(): ProLayoutConfig {
  return {
    version: PRO_LAYOUT_VERSION,
    size: 'medium',
    modules: defaultModules()
  }
}

function normalizeModules(raw: unknown): ProLayoutModule[] {
  const ordered: ProLayoutModule[] = []
  const seen = new Set<ProLayoutModuleId>()

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue
      const record = entry as { id?: unknown; visible?: unknown }
      if (typeof record.id !== 'string' || !MODULE_IDS.has(record.id)) continue
      const id = record.id as ProLayoutModuleId
      if (seen.has(id)) continue
      seen.add(id)
      ordered.push({ id, visible: record.visible !== false })
    }
  }

  for (const id of DEFAULT_PRO_LAYOUT_MODULE_IDS) {
    if (seen.has(id)) continue
    ordered.push({ id, visible: DEFAULT_VISIBLE_MODULES.has(id) })
  }

  return ordered
}

export function normalizeProLayout(raw: unknown): ProLayoutConfig {
  if (!raw || typeof raw !== 'object') return defaultProLayout()
  const record = raw as { size?: unknown; modules?: unknown }
  return {
    version: PRO_LAYOUT_VERSION,
    size: normalizeSize(record.size),
    modules: normalizeModules(record.modules)
  }
}

export function parseProLayout(value: string | null | undefined): ProLayoutConfig {
  if (!value) return defaultProLayout()
  try {
    return normalizeProLayout(JSON.parse(value))
  } catch {
    return defaultProLayout()
  }
}

export function serializeProLayout(config: ProLayoutConfig): string {
  return JSON.stringify(normalizeProLayout(config))
}

export function proLayoutDensity(config: ProLayoutConfig): ProLayoutDensity {
  return PRO_SIZE_PRESETS[normalizeSize(config.size)].density
}

export function proWindowSizeForPreset(value: unknown): { width: number; height: number } | null {
  if (value !== 'small' && value !== 'medium' && value !== 'large') return null
  return { ...PRO_SIZE_PRESETS[value].window }
}

export function visibleProLayoutModules(config: ProLayoutConfig): ProLayoutModuleId[] {
  return config.modules.filter((entry) => entry.visible).map((entry) => entry.id)
}

export function setProLayoutModuleVisible(
  config: ProLayoutConfig,
  id: ProLayoutModuleId,
  visible: boolean
): ProLayoutConfig {
  return {
    ...config,
    modules: config.modules.map((entry) => (entry.id === id ? { ...entry, visible } : entry))
  }
}

export function moveProLayoutModule(
  config: ProLayoutConfig,
  id: ProLayoutModuleId,
  direction: -1 | 1
): ProLayoutConfig {
  const index = config.modules.findIndex((entry) => entry.id === id)
  if (index < 0) return config
  const nextIndex = index + direction
  if (nextIndex < 0 || nextIndex >= config.modules.length) return config
  const modules = config.modules.map((entry) => ({ ...entry }))
  const [item] = modules.splice(index, 1)
  if (!item) return config
  modules.splice(nextIndex, 0, item)
  return { ...config, modules }
}

export function setProLayoutSize(
  config: ProLayoutConfig,
  size: ProSizePreset
): ProLayoutConfig {
  return { ...config, size: normalizeSize(size) }
}
