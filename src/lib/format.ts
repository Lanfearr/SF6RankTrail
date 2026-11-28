import type { SessionSummary } from '@shared/types'

export const formatDelta = (value: number): string => `${value > 0 ? '+' : ''}${value}`

export const formatSessionRange = (session: SessionSummary): string | null => {
  if (session.startRating !== null && session.endRating !== null) {
    return `MR ${session.startRating.toLocaleString()} → ${session.endRating.toLocaleString()}`
  }
  if (session.startLp !== null && session.endLp !== null) {
    return `LP ${session.startLp.toLocaleString()} → ${session.endLp.toLocaleString()}`
  }
  return null
}
