import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { Repository } from '../electron/db/repository'
import {
  mergeTagOptions,
  parseReviewTagOptions,
  PRESET_REVIEW_TAGS,
  serializeReviewTagOptions
} from '../src/lib/reviewTags'
import { ratingKindForMatch } from '../src/lib/ratings'
import {
  formatRawRoundResults,
  formatRoundResults,
  roundResultLabel
} from '../src/lib/roundResults'
import type { Match } from '../shared/types'

assert.equal(ratingKindForMatch({ myMr: 1200 }), 'MR')
assert.equal(ratingKindForMatch({ myMr: 0 }), 'LP')
assert.equal(ratingKindForMatch({ myMr: null }), 'LP')
assert.equal(ratingKindForMatch(null), 'LP')

assert.equal(roundResultLabel(1, 0), '胜')
assert.equal(roundResultLabel(2, 0), '胜（削血）')
assert.equal(roundResultLabel(3, 0), '胜（时间到）')
assert.equal(roundResultLabel(4, 4), '平')
assert.equal(roundResultLabel(5, 0), '胜（Overdrive）')
assert.equal(roundResultLabel(6, 0), '胜（Super Art）')
assert.equal(roundResultLabel(7, 0), '胜（Critical Art）')
assert.equal(roundResultLabel(8, 0), '胜（Perfect）')
assert.equal(roundResultLabel(0, 1), '负')
assert.equal(roundResultLabel(0, 7), '负（对手 Critical Art）')
assert.equal(roundResultLabel(9, 0), '未知（代码 9）')
assert.equal(formatRoundResults(null), '—')
assert.equal(formatRoundResults({ my: [], opp: [] }), '—')
assert.equal(
  formatRoundResults({ my: [0, 1, 0], opp: [1, 0, 7] }),
  '负 · 胜 · 负（对手 Critical Art）'
)
assert.equal(
  formatRoundResults({ my: [1, 0, 1], opp: [0, 6, 0] }),
  '胜 · 负（对手 Super Art） · 胜'
)
assert.equal(
  formatRoundResults({ my: [2, 3, 4, 5, 6], opp: [0, 0, 4, 0, 0] }),
  '胜（削血） · 胜（时间到） · 平 · 胜（Overdrive） · 胜（Super Art）'
)
assert.equal(
  formatRawRoundResults({ my: [0, 1, 0], opp: [1, 0, 7] }),
  '我方 [0, 1, 0] / 对手 [1, 0, 7]'
)
assert.equal(formatRawRoundResults(null), '')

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

// Import preserves favorites/tags and is idempotent.
const importPlayer = repo.upsertPlayer({ shortId: 'IMP', cfn: 'Import', isSelf: false })
const importMatch: Match = {
  ...base,
  shortId: 'IMP',
  replayId: 'imp-1',
  opponentId: 'OPP-9',
  opponentName: 'Gamma',
  playedAt: 4000,
  mode: 'casual',
  roundResults: { my: [0, 1], opp: [2, 0] },
  myRank: 12,
  oppRank: 20
}
const firstImport = repo.importPlayerData({
  player: importPlayer,
  matches: [importMatch],
  ratings: [],
  favorites: ['imp-1'],
  tags: [{ replayId: 'imp-1', tag: '总被投' }]
})
assert.equal(firstImport.favorites, 1)
assert.equal(firstImport.tags, 1)
assert.equal(repo.isFavorite('IMP', 'imp-1'), true)
assert.deepEqual(repo.listMatchTags('IMP', 'imp-1'), ['总被投'])
const imported = repo.listMatches({ shortId: 'IMP' })[0]
assert.equal(imported?.mode, 'casual')
assert.deepEqual(imported?.roundResults, { my: [0, 1], opp: [2, 0] })
assert.equal(imported?.myRank, 12)
assert.equal(imported?.oppRank, 20)

const secondImport = repo.importPlayerData({
  player: importPlayer,
  matches: [importMatch],
  ratings: [],
  favorites: ['imp-1'],
  tags: [{ replayId: 'imp-1', tag: '总被投' }]
})
assert.equal(secondImport.favorites, 0)
assert.equal(secondImport.tags, 0)
assert.equal(secondImport.skippedMatches, 1)
assert.equal(repo.listMatches({ shortId: 'IMP' }).length, 1)
assert.equal(repo.deletePlayer('IMP'), true)

// Review tag option helpers.
assert.deepEqual(parseReviewTagOptions(null), PRESET_REVIEW_TAGS)
assert.deepEqual(parseReviewTagOptions('bad json'), PRESET_REVIEW_TAGS)
assert.deepEqual(parseReviewTagOptions('[]'), [])
assert.deepEqual(
  parseReviewTagOptions(serializeReviewTagOptions([' 乱按 ', '乱按', '', '新标签'])),
  ['乱按', '新标签']
)
assert.deepEqual(mergeTagOptions(PRESET_REVIEW_TAGS, ['乱按', '新标签']), [
  ...PRESET_REVIEW_TAGS,
  '新标签'
])

console.log('[phase1-selftest] repo OK')
