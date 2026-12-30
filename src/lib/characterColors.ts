import { characterSlug } from './characterIcons'

const UNKNOWN_COLOR = '#9ca3af'

const hueFor = (slug: string): number => {
  let hash = 0
  for (let index = 0; index < slug.length; index += 1) {
    hash = (hash * 31 + slug.charCodeAt(index)) >>> 0
  }
  return hash % 360
}

export function characterColor(name: string | null): string {
  const slug = characterSlug(name)
  if (!slug) return UNKNOWN_COLOR
  return `hsl(${hueFor(slug)} 70% 62%)`
}
