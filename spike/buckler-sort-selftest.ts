import assert from 'node:assert'
import type { OpponentLeagueCharacter } from '../shared/types'
import {
  DEFAULT_BUCKLER_LEAGUE_SORT,
  sortBucklerCharacters,
  type BucklerLeagueSort
} from '../src/lib/bucklerSort'

const characters: OpponentLeagueCharacter[] = [
  { character: 'Zangief', mr: null, lp: 18000 },
  { character: 'Cammy', mr: 1820, lp: 82000 },
  { character: 'Ken', mr: 1800, lp: null },
  { character: 'Ryu', mr: 1820, lp: 80000 },
  { character: 'Luke', mr: null, lp: 16000 }
]

const names = (sort: BucklerLeagueSort): string[] =>
  sortBucklerCharacters(characters, sort).map((row) => row.character)

assert.deepEqual(names(DEFAULT_BUCKLER_LEAGUE_SORT), ['Cammy', 'Ryu', 'Ken', 'Luke', 'Zangief'])
assert.deepEqual(names({ key: 'mr', direction: 'asc' }), ['Ken', 'Cammy', 'Ryu', 'Luke', 'Zangief'])
assert.deepEqual(names({ key: 'lp', direction: 'desc' }), ['Cammy', 'Ryu', 'Zangief', 'Luke', 'Ken'])
assert.deepEqual(names({ key: 'lp', direction: 'asc' }), ['Luke', 'Zangief', 'Ryu', 'Cammy', 'Ken'])
assert.deepEqual(names({ key: 'character', direction: 'asc' }), ['Cammy', 'Ken', 'Luke', 'Ryu', 'Zangief'])
assert.deepEqual(names({ key: 'character', direction: 'desc' }), ['Zangief', 'Ryu', 'Luke', 'Ken', 'Cammy'])
assert.equal(characters[0]?.character, 'Zangief', 'sorting must not mutate the source array')

console.log('[buckler-sort-selftest] OK')
