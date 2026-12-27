import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { Repository } from '../electron/db/repository'
import type { Match } from '../shared/types'

const db = new DatabaseSync(':memory:')
db.exec(readFileSync('electron/db/schema.sql', 'utf8'))
const repo = new Repository(db)
const shortId = 'SEASON-SELF'
repo.upsertPlayer({ shortId, cfn: shortId, isSelf: true })

let seq = 0
const addMatch = (
  season: string,
  playedAt: number,
  myChar: string | null,
  result: Match['result'],
  myMr: number | null,
  myLp: number | null
): void => {
  seq += 1
  repo.insertMatch({
    replayId: `season-${seq}`,
    shortId,
    opponentId: null,
    opponentName: null,
    myChar,
    oppChar: 'Ken',
    result,
    myMr,
    oppMr: null,
    myLp,
    oppLp: null,
    playedAt,
    season,
    createdAt: playedAt
  })
}

addMatch('2025-s3', 1_000, 'Ryu', 'win', 1900, 14000)
addMatch('2026-s1', 2_000, 'Ryu', 'win', 1800, 15000)
addMatch('2026-s1', 3_000, 'Ken', 'loss', 1600, 14000)
addMatch('2026-s1', 4_000, 'Ryu', 'win', 1850, 15200)
addMatch('2026-s1', 5_000, 'Ken', 'win', 1550, 13800)
addMatch('2026-s1', 6_000, 'Ryu', 'loss', 1820, 15100)
addMatch('2026-s1', 7_000, null, 'draw', null, 9000)

const rows = repo.getSeasonReport(shortId)
assert.deepEqual(
  rows.map((row) => `${row.periodKey}/${row.character ?? '未知角色'}`),
  ['season:2026-s1/Ryu', 'season:2026-s1/Ken', 'season:2026-s1/未知角色', 'season:2025-s3/Ryu']
)
assert.equal(new Set(rows.map((row) => row.key)).size, rows.length)

const [ryu, ken, unknown, older] = rows
assert.ok(ryu && ken && unknown && older)

assert.equal(ryu.matches, 3)
assert.equal(ryu.wins, 2)
assert.equal(ryu.losses, 1)
assert.equal(ryu.winRate, 2 / 3)
assert.equal(ryu.startMr, 1800)
assert.equal(ryu.endMr, 1820)
assert.equal(ryu.startLp, 15000)
assert.equal(ryu.endLp, 15100)

assert.equal(ken.matches, 2)
assert.equal(ken.wins, 1)
assert.equal(ken.losses, 1)
assert.equal(ken.winRate, 0.5)
assert.equal(ken.startMr, 1600)
assert.equal(ken.endMr, 1550)
assert.equal(ken.startLp, 14000)
assert.equal(ken.endLp, 13800)

assert.equal(unknown.matches, 1)
assert.equal(unknown.wins, 0)
assert.equal(unknown.losses, 0)
assert.equal(unknown.winRate, 0)
assert.equal(unknown.startMr, null)
assert.equal(unknown.endMr, null)
assert.equal(unknown.startLp, 9000)
assert.equal(unknown.endLp, 9000)

assert.equal(older.label, '赛季 2025-s3')
assert.equal(older.matches, 1)
assert.equal(older.startMr, 1900)
assert.equal(older.endMr, 1900)
assert.equal(older.startLp, 14000)
assert.equal(older.endLp, 14000)

console.log('[season-selftest] OK')
