import { characterIconSrc } from './characterIcons'
import { PRO_THEMES, type ProTheme } from './proView'
import type { ShareCardModel, ShareCardTone } from './shareCard'

export const SHARE_CARD_WIDTH = 1200
export const SHARE_CARD_HEIGHT = 675

const BG = '#121218'
const TEXT = '#f4f4f5'
const MUTED = '#a1a1aa'
const FONT_STACK = '"Microsoft YaHei", "PingFang SC", system-ui, sans-serif'

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let result = text
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1)
  }
  return `${result}…`
}

function loadImage(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null)
  return new Promise((resolve) => {
    const image = new Image()
    let settled = false
    const timer = window.setTimeout(() => finish(null), 2500)
    const finish = (value: HTMLImageElement | null): void => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(value)
    }
    image.onload = () => finish(image)
    image.onerror = () => finish(null)
    image.src = src
  })
}

function drawAvatar(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement | null,
  cx: number,
  cy: number,
  radius: number,
  fallback: string,
  accent: string
): void {
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.closePath()
  ctx.clip()
  if (image) {
    const size = Math.min(image.naturalWidth, image.naturalHeight)
    const sx = (image.naturalWidth - size) / 2
    const sy = (image.naturalHeight - size) / 2
    ctx.drawImage(image, sx, sy, size, size, cx - radius, cy - radius, radius * 2, radius * 2)
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
    ctx.fillStyle = MUTED
    ctx.font = `700 ${Math.round(radius * 0.9)}px ${FONT_STACK}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(fallback.slice(0, 2).toUpperCase() || '?', cx, cy)
  }
  ctx.restore()
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.strokeStyle = accent
  ctx.lineWidth = 4
  ctx.stroke()
}

const TONE_COLORS: Record<ShareCardTone, string> = {
  win: '#34d399',
  loss: '#f87171',
  draw: '#a1a1aa',
  neutral: '#f59e0b'
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  model: ShareCardModel,
  theme: ProTheme,
  images: [HTMLImageElement | null, HTMLImageElement | null]
): void {
  const palette = PRO_THEMES[theme] ?? PRO_THEMES.amber
  const accent = palette.accent

  const background = ctx.createLinearGradient(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT)
  background.addColorStop(0, BG)
  background.addColorStop(1, '#1b1b27')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT)

  const glow = ctx.createRadialGradient(980, 100, 0, 980, 100, 520)
  glow.addColorStop(0, palette.area)
  glow.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT)

  // Header
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = TEXT
  ctx.font = `800 30px ${FONT_STACK}`
  ctx.fillText(model.title, 64, 74)
  ctx.fillStyle = MUTED
  ctx.font = `500 16px ${FONT_STACK}`
  ctx.fillText(`${model.subtitle} · ${model.mode} · ${model.playedAt}`, 64, 102)

  // Result badge
  const badgeColor = TONE_COLORS[model.badgeTone]
  ctx.font = `700 20px ${FONT_STACK}`
  const badgeText = truncateText(ctx, model.badge, 200)
  const badgeWidth = Math.max(110, ctx.measureText(badgeText).width + 44)
  const badgeX = SHARE_CARD_WIDTH - 64 - badgeWidth
  roundedRect(ctx, badgeX, 42, badgeWidth, 48, 24)
  ctx.fillStyle = `${badgeColor}26`
  ctx.fill()
  ctx.strokeStyle = `${badgeColor}88`
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = badgeColor
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(badgeText, badgeX + badgeWidth / 2, 67)

  // Side panels
  const panelY = 146
  const panelHeight = 330
  const panelWidth = 472
  const sides = [
    { side: model.left, x: 64, image: images[0] },
    { side: model.right, x: SHARE_CARD_WIDTH - 64 - panelWidth, image: images[1] }
  ]

  for (const entry of sides) {
    roundedRect(ctx, entry.x, panelY, panelWidth, panelHeight, 18)
    ctx.fillStyle = 'rgba(255,255,255,0.035)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.09)'
    ctx.lineWidth = 1.5
    ctx.stroke()

    const cx = entry.x + panelWidth / 2
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = MUTED
    ctx.font = `600 15px ${FONT_STACK}`
    ctx.fillText(entry.side.label, cx, panelY + 38)

    drawAvatar(
      ctx,
      entry.image,
      cx,
      panelY + 136,
      86,
      entry.side.character,
      accent
    )

    ctx.fillStyle = TEXT
    ctx.font = `700 34px ${FONT_STACK}`
    ctx.fillText(truncateText(ctx, entry.side.character, panelWidth - 48), cx, panelY + 258)
    ctx.fillStyle = MUTED
    ctx.font = `500 19px ${FONT_STACK}`
    ctx.fillText(truncateText(ctx, entry.side.name, panelWidth - 48), cx, panelY + 294)
  }

  // VS marker
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = accent
  ctx.font = `800 30px ${FONT_STACK}`
  ctx.fillText('VS', SHARE_CARD_WIDTH / 2, panelY + panelHeight / 2)

  // Stats
  const stats = model.stats.slice(0, 4)
  if (stats.length > 0) {
    const gap = 14
    const totalWidth = SHARE_CARD_WIDTH - 128
    const boxWidth = (totalWidth - gap * (stats.length - 1)) / stats.length
    stats.forEach((stat, index) => {
      const x = 64 + index * (boxWidth + gap)
      roundedRect(ctx, x, 500, boxWidth, 82, 14)
      ctx.fillStyle = 'rgba(255,255,255,0.04)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = MUTED
      ctx.font = `500 14px ${FONT_STACK}`
      ctx.fillText(stat.label, x + 18, 524)
      ctx.fillStyle =
        stat.tone === 'up' ? '#34d399' : stat.tone === 'down' ? '#f87171' : TEXT
      ctx.font = `700 25px ${FONT_STACK}`
      ctx.fillText(truncateText(ctx, stat.value, boxWidth - 36), x + 18, 560)
    })
  }

  // Footer
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = MUTED
  ctx.font = `500 13px ${FONT_STACK}`
  const footerParts = [model.roundText, model.tags.length ? model.tags.map((tag) => `#${tag}`).join(' ') : null].filter(
    (part): part is string => Boolean(part)
  )
  const footerText = footerParts.length > 0 ? footerParts.join(' · ') : model.footer
  ctx.fillText(truncateText(ctx, footerText, 760), 64, 632)
  if (model.replayId) {
    ctx.textAlign = 'right'
    ctx.fillText(`Replay ${model.replayId}`, SHARE_CARD_WIDTH - 64, 632)
  }
}

export async function renderShareCardPng(
  model: ShareCardModel,
  theme: ProTheme = 'amber'
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  canvas.width = SHARE_CARD_WIDTH
  canvas.height = SHARE_CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')

  const [myImage, oppImage] = await Promise.all([
    loadImage(characterIconSrc(model.left.character)),
    loadImage(characterIconSrc(model.right.character))
  ])

  drawCard(ctx, model, theme, [myImage, oppImage])

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('生成图片失败')
  return new Uint8Array(await blob.arrayBuffer())
}
