import { useMemo, useState, type ReactNode } from 'react'
import type { OpponentLeagueCharacter } from '@shared/types'
import {
  DEFAULT_BUCKLER_LEAGUE_SORT,
  sortBucklerCharacters,
  type BucklerLeagueSort,
  type BucklerLeagueSortKey
} from '../lib/bucklerSort'

interface Props {
  characters: OpponentLeagueCharacter[]
  scope?: 'season' | 'historical'
}

const number = (value: number | null): string =>
  value === null ? '—' : value.toLocaleString()

export function BucklerLeagueTable({ characters, scope = 'season' }: Props) {
  const [sort, setSort] = useState<BucklerLeagueSort>(DEFAULT_BUCKLER_LEAGUE_SORT)
  const rows = useMemo(() => sortBucklerCharacters(characters, sort), [characters, sort])
  const mrLabel = scope === 'historical' ? '历史最高 MR' : 'MR'
  const lpLabel = scope === 'historical' ? '历史最高 LP' : 'LP'

  const toggleSort = (key: BucklerLeagueSortKey): void => {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: key === 'character' ? 'asc' : 'desc' }
    )
  }

  const sortHeader = (key: BucklerLeagueSortKey, label: string): ReactNode => (
    <button
      type="button"
      className="sort-header"
      aria-label={`按${label}排序`}
      onClick={() => toggleSort(key)}
    >
      <span>{label}</span>
      <span className="sort-indicator" aria-hidden="true">
        {sort.key === key ? (sort.direction === 'asc' ? '↑' : '↓') : '↕'}
      </span>
    </button>
  )

  const ariaSort = (key: BucklerLeagueSortKey): 'ascending' | 'descending' | 'none' =>
    sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'

  return (
    <div className="stats-table opponent-league-table">
      <div className="stats-table-head" role="row">
        <span role="columnheader" aria-sort={ariaSort('character')}>
          {sortHeader('character', '角色')}
        </span>
        <span role="columnheader" aria-sort={ariaSort('mr')}>
          {sortHeader('mr', mrLabel)}
        </span>
        <span role="columnheader" aria-sort={ariaSort('lp')}>
          {sortHeader('lp', lpLabel)}
        </span>
      </div>
      {rows.map((character) => (
        <div className="stats-table-row" key={character.character}>
          <span>{character.character}</span>
          <span>{number(character.mr)}</span>
          <span>{number(character.lp)}</span>
        </div>
      ))}
    </div>
  )
}
