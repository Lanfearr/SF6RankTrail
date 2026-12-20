import type { OpponentLeagueCharacter } from '@shared/types'

export type BucklerLeagueSortKey = 'character' | 'mr' | 'lp'
export type BucklerLeagueSortDirection = 'asc' | 'desc'

export interface BucklerLeagueSort {
  key: BucklerLeagueSortKey
  direction: BucklerLeagueSortDirection
}

export const DEFAULT_BUCKLER_LEAGUE_SORT: BucklerLeagueSort = {
  key: 'mr',
  direction: 'desc'
}

const compareNullableNumber = (
  a: number | null,
  b: number | null,
  direction: BucklerLeagueSortDirection
): number => {
  if (a === null && b === null) return 0
  if (a === null) return 1
  if (b === null) return -1
  return direction === 'asc' ? a - b : b - a
}

export function sortBucklerCharacters(
  characters: OpponentLeagueCharacter[],
  sort: BucklerLeagueSort
): OpponentLeagueCharacter[] {
  return [...characters].sort((a, b) => {
    let difference = 0
    if (sort.key === 'character') {
      difference = a.character.localeCompare(b.character)
      if (difference !== 0) difference = sort.direction === 'asc' ? difference : -difference
    } else if (sort.key === 'mr') {
      difference = compareNullableNumber(a.mr, b.mr, sort.direction)
    } else {
      difference = compareNullableNumber(a.lp, b.lp, sort.direction)
    }

    if (difference !== 0) return difference
    return a.character.localeCompare(b.character)
  })
}
