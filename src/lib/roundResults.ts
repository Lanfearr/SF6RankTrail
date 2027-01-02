import type { RoundResults } from '@shared/types'

const WIN_REASONS: Record<number, string> = {
  2: '削血',
  3: '时间到',
  5: 'Overdrive',
  6: 'Super Art',
  7: 'Critical Art',
  8: 'Perfect'
}

export function roundResultLabel(
  myCode: number | null | undefined,
  oppCode: number | null | undefined
): string {
  if (myCode === 4 || oppCode === 4) return '平'
  if (myCode === 1) return '胜'
  if (myCode !== null && myCode !== undefined && WIN_REASONS[myCode]) {
    return `胜（${WIN_REASONS[myCode]}）`
  }
  if (myCode === 0) {
    if (oppCode !== null && oppCode !== undefined && oppCode !== 1 && WIN_REASONS[oppCode]) {
      return `负（对手 ${WIN_REASONS[oppCode]}）`
    }
    return '负'
  }
  if (myCode === null || myCode === undefined) return oppCode === 0 ? '胜' : '—'
  return `未知（代码 ${myCode}）`
}

export function formatRoundResults(results: RoundResults | null | undefined): string {
  if (!results) return '—'
  const my = results.my ?? []
  const opp = results.opp ?? []
  const length = Math.max(my.length, opp.length)
  if (length === 0) return '—'
  return Array.from({ length }, (_, index) => roundResultLabel(my[index], opp[index])).join(' · ')
}

export function formatRawRoundResults(results: RoundResults | null | undefined): string {
  if (!results) return ''
  return `我方 [${(results.my ?? []).join(', ')}] / 对手 [${(results.opp ?? []).join(', ')}]`
}
