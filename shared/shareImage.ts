export const MAX_SHARE_IMAGE_BYTES = 15 * 1024 * 1024

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const

export function isPngBytes(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIGNATURE.length) return false
  return PNG_SIGNATURE.every((value, index) => bytes[index] === value)
}

const INVALID_FILENAME_CHARS = '<>:"/\\|?*'

export function normalizeShareFilename(input: string | undefined): string {
  const raw = (input ?? '').trim()
  let sanitized = ''
  for (const char of raw) {
    const code = char.charCodeAt(0)
    sanitized += code < 32 || INVALID_FILENAME_CHARS.includes(char) ? '-' : char
  }
  const base = sanitized.replace(/[. ]+$/g, '').trim()
  const withoutExt = base.toLowerCase().endsWith('.png') ? base.slice(0, -4) : base
  const safeBase = withoutExt.slice(0, 80).trim() || 'sf6-share'
  return `${safeBase}.png`
}
