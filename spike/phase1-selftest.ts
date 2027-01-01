import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { Repository } from '../electron/db/repository'
import type { Match } from '../shared/types'

const db = new DatabaseSync(':memory:')
db.exec(readFileSync('electron/db/schema.sql', 'utf8'))
const repo = new Repository(db)
repo.upsertPlayer({ shortId: 'SELF', cfn: 'Self', isSelf: true })

const base: Omit<Match, 'replayId' | 'playedAt' | 'mode'> = {
  shortId: 'SELF',
  opponentId: 'OPP-1',
  opponentName: 'Alpha Player',
  myChar: 'Ryu',
  oppChar: 'Ken',
  result: 'win',
  myMr: 1800,
  oppMr: 1750,
  myLp: 12000,
  oppLp: 11900,
  season: null,
  createdAt: 1
}

repo.insertMatch({ ...base, replayId: 'r1', playedAt: 1000, mode: 'rank' })
repo.insertMatch({
  ...base,
  replayId: 'r2',
  playedAt: 2000,
  mode: 'casual',
  opponentId: 'OPP-2',
  opponentName: 'Beta Player',
  result: 'loss',
  myMr: 1810,
  myLp: 12100,
  roundResults: { my: [0, 0], opp: [1, 1] }
})
repo.insertMatch({ ...base, replayId: 'r3', playedAt: 3000, mode: 'custom', myMr: null })

const r2 = repo.listMatches({ shortId: 'SELF', limit: 10 }).find((m) => m.replayId === 'r2')
assert.ok(r2, 'r2 must be stored')
assert.equal(r2?.mode, 'casual')
assert.deepEqual(r2?.roundResults, { my: [0, 0], opp: [1, 1] })
assert.equal(r2?.myRank, null)

assert.equal(repo.setFavorite('SELF', 'r2', true), true)
assert.equal(repo.isFavorite('SELF', 'r2'), true)
assert.equal(repo.listMatches({ shortId: 'SELF', favorite: true }).length, 1)
assert.equal(repo.listMatches({ shortId: 'SELF', favorite: true })[0]?.favorite, true)
assert.equal(repo.listMatches({ shortId: 'SELF', favorite: false }).length, 2)

assert.equal(repo.addMatchTag('SELF', 'r2', '总被投'), true)
assert.equal(repo.addMatchTag('SELF', 'r2', '总被投'), false)
assert.equal(repo.addMatchTag('SELF', 'r1', '乱按'), true)
assert.deepEqual(repo.listMatchTags('SELF', 'r2'), ['总被投'])
assert.deepEqual(
  repo.getTagStats('SELF').map((entry) => entry.tag),
  ['乱按', '总被投']
)

assert.equal(repo.listMatches({ shortId: 'SELF', mode: 'casual' }).length, 1)
assert.equal(repo.listMatches({ shortId: 'SELF', tag: '总被投' }).length, 1)
assert.equal(repo.listMatches({ shortId: 'SELF', opponent: 'opp-2' }).length, 1)
assert.equal(repo.listMatches({ shortId: 'SELF', opponent: 'beta' }).length, 1)
assert.equal(
  repo.listMatches({ shortId: 'SELF', kind: 'MR', ratingMin: 1805, ratingMax: 1815 }).length,
  1
)
assert.equal(repo.listMatches({ shortId: 'SELF', mode: 'rank', result: 'win' }).length, 1)

repo.removeMatchTag('SELF', 'r2', '总被投')
assert.deepEqual(repo.listMatchTags('SELF', 'r2'), [])

assert.equal(repo.deletePlayer('SELF'), true)
const leftovers = db
  .prepare('SELECT COUNT(*) AS total FROM match_tags UNION ALL SELECT COUNT(*) FROM match_favorites')
  .all() as Array<{ total: number }>
assert.deepEqual(
  leftovers.map((row) => Number(row.total)),
  [0, 0]
)

console.log('[phase1-selftest] repo OK')
