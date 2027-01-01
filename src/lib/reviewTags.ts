export const PRESET_REVIEW_TAGS = ['乱按', '总被投', '对斗气迸放无反应']
export const REVIEW_TAG_OPTIONS_KEY = 'reviewTagOptions'

const normalize = (value: string): string => value.trim().slice(0, 40)

export function parseReviewTagOptions(raw: string | null | undefined): string[] {
  if (raw === null || raw === undefined || raw.trim() === '') return [...PRESET_REVIEW_TAGS]
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return [...PRESET_REVIEW_TAGS]
    const tags: string[] = []
    for (const entry of parsed) {
      if (typeof entry !== 'string') continue
      const tag = normalize(entry)
      if (tag && !tags.includes(tag)) tags.push(tag)
    }
    return tags.length > 0 ? tags : [...PRESET_REVIEW_TAGS]
  } catch {
    return [...PRESET_REVIEW_TAGS]
  }
}

export function mergeTagOptions(primary: string[], extra: string[]): string[] {
  const merged = [...primary]
  for (const value of extra) {
    const tag = normalize(value)
    if (tag && !merged.includes(tag)) merged.push(tag)
  }
  return merged
}

export function serializeReviewTagOptions(tags: string[]): string {
  const normalized: string[] = []
  for (const value of tags) {
    const tag = normalize(value)
    if (tag && !normalized.includes(tag)) normalized.push(tag)
  }
  return JSON.stringify(normalized)
}
