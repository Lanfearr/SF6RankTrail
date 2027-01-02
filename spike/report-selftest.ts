import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { Repository } from '../electron/db/repository'
import {
  buildBucketStats,
  buildCharacterMatrix,
  buildKlinePoints,
  buildWinRateReport,
  computeStreaks,
  rankBucketLabel,
  validateReportFilter
} from '../shared/report'
import {
  leagueRankFromLp,
  rankBucket,
  rankNameFromLeagueRank,
  rankNameFromLp,
  resolveRankName
} from '../shared/rank'
import { buildReportSummary } from '../src/lib/report'
import type { BattleMode, Match, RatingPoint, ReportFilter } from '../shared/types'

const db = new DatabaseSync(':memory:')
db.exec(readFileSync('electron/db/schema.sql', 'utf8'))
const repo = new Repository(db)

// ---------- filter validation ----------
assert.equal(
  validateReportFilter({ shortId: 'X', from: 0, to: 1000 }),
  null
)
assert.ok(validateReportFilter({ shortId: '', from: 0, to: 1000 }))
assert.ok(validateReportFilter({ shortId: 'X', from: 1000, to: 1000 }))
assert.ok(validateReportFilter({ shortId: 'X', from: 0, to: 366 * 24 * 60 * 60 * 1000 + 1 }))

// ---------- official rank names ----------
assert.equal(rankNameFromLeagueRank(10), 'Iron 5')
assert.equal(rankNameFromLeagueRank(11), 'Bronze 1')
assert.equal(rankNameFromLeagueRank(33), 'Diamond 3')
assert.equal(rankNameFromLeagueRank(34), 'Diamond 4')
assert.equal(rankNameFromLeagueRank(35), 'Diamond 5')
assert.equal(rankNameFromLeagueRank(36, 0), 'Master')
assert.equal(rankNameFromLeagueRank(36, null), 'Master')
assert.equal(rankNameFromLeagueRank(36, 1208), 'Master')
assert.equal(rankNameFromLeagueRank(36, 1600), 'High Master')
assert.equal(rankNameFromLeagueRank(36, 1700), 'Grand Master')
assert.equal(rankNameFromLeagueRank(36, 1800), 'Ultimate Master')
assert.equal(rankNameFromLeagueRank(39, 0), null)
assert.equal(rankNameFromLeagueRank(null, 0), null)
assert.equal(rankNameFromLp(22353), 'Diamond 3')
assert.equal(rankNameFromLp(43870, 1208), 'Master')
assert.equal(rankNameFromLp(25000, 1650), 'High Master')
assert.equal(rankNameFromLp(0), 'Rookie 1')
assert.equal(rankNameFromLp(-1), null)
assert.equal(resolveRankName({ leagueRank: 33, lp: 43870 }), 'Diamond 3')
assert.equal(resolveRankName({ leagueRank: 39, lp: 19000 }), 'Diamond 1')
assert.equal(resolveRankName({ leagueRank: 39, mr: null, lp: null }), null)
assert.equal(leagueRankFromLp(0), 1)
assert.equal(leagueRankFromLp(999), 5)
assert.equal(leagueRankFromLp(1000), 6)
assert.equal(leagueRankFromLp(19000), 31)
assert.equal(leagueRankFromLp(22353), 33)
assert.equal(leagueRankFromLp(24999), 35)
assert.equal(leagueRankFromLp(25000), 36)
assert.equal(leagueRankFromLp(-1), null)
assert.equal(rankBucketLabel(33), 'Diamond 3')
assert.equal(rankBucketLabel(36, 1600), 'High Master')
assert.equal(rankBucketLabel(39), '未定级')
assert.equal(rankBucketLabel(null), '未知段位')
assert.equal(rankBucketLabel(null, 0, 22353), 'Diamond 3')
assert.equal(rankBucketLabel(null, 0, 0), 'Rookie 1')
assert.equal(rankBucketLabel(null, 0, 24999), 'Diamond 5')
assert.equal(rankBucketLabel(null, 0, 25000), 'Master')
assert.equal(rankBucketLabel(null, 1600, null), 'High Master')
assert.equal(rankBucketLabel(null, 1800, 43870), 'Ultimate Master')
assert.equal(rankBucketLabel(null, 0, -1), '未定级')
assert.equal(rankBucketLabel(39, 0, 19000), 'Diamond 1')
assert.equal(rankBucket({ leagueRank: null, mr: 0, lp: 22353 }).key, 'rank:33')
assert.equal(rankBucket({ leagueRank: null, mr: 0, lp: 22353 }).label, 'Diamond 3')
assert.equal(rankBucket({ leagueRank: null, mr: 0, lp: -1 }).key, 'unranked')
assert.equal(rankBucket({ leagueRank: null, mr: 0, lp: null }).key, 'unknown')
assert.equal(rankBucket({ leagueRank: 39, mr: 0, lp: null }).key, 'unranked')
assert.equal(rankBucket({ leagueRank: 39, mr: 0, lp: 19000 }).key, 'rank:31')
assert.equal(rankBucket({ leagueRank: null, mr: 1600, lp: 43870 }).key, 'rank:36:high-master')
assert.equal(rankBucket({ leagueRank: null, mr: 1600, lp: 43870 }).label, 'High Master')

// ---------- streaks ----------
assert.deepEqual(computeStreaks(['win', 'win', 'loss', 'draw', 'loss', 'loss', 'loss', 'win']), {
  currentStreak: { kind: 'win', length: 1 },
  longestWinStreak: 2,
  longestLossStreak: 3
})
assert.deepEqual(computeStreaks(['win', 'loss']), {
  currentStreak: { kind: 'loss', length: 1 },
  longestWinStreak: 1,
  longestLossStreak: 1
})
assert.deepEqual(computeStreaks(['win', 'draw']), {
  currentStreak: { kind: 'none', length: 0 },
  longestWinStreak: 1,
  longestLossStreak: 0
})
assert.deepEqual(computeStreaks([]), {
  currentStreak: { kind: 'none', length: 0 },
  longestWinStreak: 0,
  longestLossStreak: 0
})

// ---------- seed report player ----------
const SID = 'REPORT-SELF'
repo.upsertPlayer({ shortId: SID, cfn: SID, isSelf: true })
const BASE = 1_000_000

interface SeedMatch {
  result: Match['result']
  myChar: string | null
  oppChar: string | null
  myMr: number | null
  oppMr: number | null
  myLp: number | null
  oppLp: number | null
  myRank: number | null
  oppRank: number | null
  mode?: BattleMode
}

const seed: SeedMatch[] = [
  {
    result: 'win',
    myChar: 'Ryu',
    oppChar: 'Ken',
    myMr: 1900,
    oppMr: 1850,
    myLp: 12000,
    oppLp: 11500,
    myRank: 10,
    oppRank: 11
  },
  {
    result: 'win',
    myChar: 'Ryu',
    oppChar: 'Ken',
    myMr: 1905,
    oppMr: 1820,
    myLp: 12100,
    oppLp: 12100,
    myRank: 10,
    oppRank: 12
  },
  {
    result: 'loss',
    myChar: 'Ryu',
    oppChar: 'Ryu',
    myMr: 1910,
    oppMr: 1880,
    myLp: 11900,
    oppLp: null,
    myRank: 11,
    oppRank: 11
  },
  {
    result: 'draw',
    myChar: 'Ryu',
    oppChar: 'Juri',
    myMr: 1900,
    oppMr: 1900,
    myLp: 10000,
    oppLp: 10500,
    myRank: 11,
    oppRank: null
  },
  {
    result: 'loss',
    myChar: 'Ken',
    oppChar: 'Ryu',
    myMr: 1500,
    oppMr: 1490,
    myLp: 12000,
    oppLp: 12000,
    myRank: 12,
    oppRank: 12,
    mode: 'casual'
  },
  {
    result: 'loss',
    myChar: 'Ken',
    oppChar: 'Ryu',
    myMr: 1505,
    oppMr: null,
    myLp: 12000,
    oppLp: 11000,
    myRank: 12,
    oppRank: 10
  },
  {
    result: 'loss',
    myChar: 'Ken',
    oppChar: 'Juri',
    myMr: 1500,
    oppMr: 1600,
    myLp: 11000,
    oppLp: 10000,
    myRank: null,
    oppRank: 13
  },
  {
    result: 'win',
    myChar: 'Ken',
    oppChar: 'Ken',
    myMr: 1510,
    oppMr: 1500,
    myLp: 11500,
    oppLp: 11500,
    myRank: 10,
    oppRank: 10
  }
]

seed.forEach((entry, index) => {
  repo.insertMatch({
    replayId: `report-${index}`,
    shortId: SID,
    opponentId: `opp-${index}`,
    opponentName: `Opponent ${index}`,
    result: entry.result,
    playedAt: BASE + index * 1000,
    season: null,
    createdAt: BASE + index * 1000,
    mode: entry.mode ?? 'rank',
    roundResults: null,
    myChar: entry.myChar,
    oppChar: entry.oppChar,
    myMr: entry.myMr,
    oppMr: entry.oppMr,
    myLp: entry.myLp,
    oppLp: entry.oppLp,
    myRank: entry.myRank,
    oppRank: entry.oppRank
  })
})

const allFilter: ReportFilter = { shortId: SID, from: BASE, to: BASE + 8000 }

// ---------- win rate report ----------
const allReport = repo.getWinRateReport(allFilter)
assert.equal(allReport.matches, 8)
assert.equal(allReport.wins, 3)
assert.equal(allReport.losses, 4)
assert.equal(allReport.draws, 1)
assert.equal(allReport.winRate, 3 / 8)
assert.deepEqual(allReport.currentStreak, { kind: 'win', length: 1 })
assert.equal(allReport.longestWinStreak, 2)
assert.equal(allReport.longestLossStreak, 3)

const rankReport = repo.getWinRateReport({ ...allFilter, mode: 'rank' })
assert.equal(rankReport.matches, 7)
assert.equal(rankReport.wins, 3)
assert.equal(rankReport.losses, 3)
assert.equal(rankReport.draws, 1)
assert.equal(rankReport.winRate, 3 / 7)
assert.equal(rankReport.longestLossStreak, 2)

const ryuReport = repo.getWinRateReport({ ...allFilter, character: 'Ryu' })
assert.equal(ryuReport.matches, 4)
assert.equal(ryuReport.winRate, 0.5)
assert.deepEqual(ryuReport.currentStreak, { kind: 'none', length: 0 })

// half-open range: from inclusive, to exclusive
const boundary = repo.getWinRateReport({ shortId: SID, from: BASE + 1000, to: BASE + 3000 })
assert.equal(boundary.matches, 2)

// latest snapshot on filtered character
repo.insertRating({
  shortId: SID,
  character: 'Ryu',
  kind: 'MR',
  value: 2000,
  source: 'snapshot',
  estimated: false,
  observedAt: BASE + 100_000
})
repo.insertRating({
  shortId: SID,
  character: 'Ken',
  kind: 'MR',
  value: 1600,
  source: 'snapshot',
  estimated: false,
  observedAt: BASE + 100_100
})
const withSnapshot = repo.getWinRateReport(allFilter)
assert.equal(withSnapshot.latestMr?.value, 1600)
assert.equal(withSnapshot.latestLp, null)
const ryuSnapshot = repo.getWinRateReport({ ...allFilter, character: 'Ryu' })
assert.equal(ryuSnapshot.latestMr?.value, 2000)

// ---------- report summary ----------
assert.deepEqual(buildReportSummary(withSnapshot), [
  '共 8 场对局：3 胜 4 负 1 平，胜率 38%。',
  '当前 1 连胜。',
  '最长连胜 2 场，最长连败 3 场。',
  '最新分数：MR 1,600（Ken）。'
])
const ryuSummary = buildReportSummary(ryuSnapshot)
assert.ok(ryuSummary[0]?.includes('4 场对局'))
assert.equal(ryuSummary[1], '最近一场为平局，连胜 / 连败已中断。')
assert.equal(ryuSummary[3], '最新分数：MR 2,000（Ryu）。')
assert.deepEqual(
  buildReportSummary(buildWinRateReport({ shortId: 'NONE', from: 0, to: 1 }, [], null, null)),
  ['所选范围内没有符合条件的对局。']
)
assert.deepEqual(
  buildReportSummary({
    filter: { shortId: 'X', from: 0, to: 1 },
    matches: 2,
    wins: 0,
    losses: 2,
    draws: 0,
    winRate: 0,
    currentStreak: { kind: 'loss', length: 2 },
    longestWinStreak: 0,
    longestLossStreak: 2,
    latestMr: null,
    latestLp: {
      kind: 'LP',
      value: 12000,
      character: null,
      observedAt: 0
    }
  }),
  [
    '共 2 场对局：0 胜 2 负，胜率 0%。',
    '当前 2 连败。',
    '最长连胜 0 场，最长连败 2 场。',
    '最新分数：LP 12,000。'
  ]
)

// ---------- buckets ----------
const mrBuckets = repo.getBucketStats(allFilter, 'mrDiff')
assert.deepEqual(
  mrBuckets.map((bucket) => `${bucket.label}:${bucket.matches}`),
  ['-100 ~ -50:1', '0 ~ 50:4', '50 ~ 100:2', '未知:1']
)
const mid = mrBuckets.find((bucket) => bucket.bucket === 'mr:0-50')
assert.ok(mid)
assert.equal(mid?.wins, 1)
assert.equal(mid?.losses, 2)
assert.equal(mid?.draws, 1)
assert.equal(mid?.winRate, 0.25)

const myRankBuckets = repo.getBucketStats(allFilter, 'myRank')
assert.deepEqual(
  myRankBuckets.map((bucket) => bucket.bucket),
  ['rank:10', 'rank:11', 'rank:12', 'rank:36:master']
)
assert.deepEqual(
  myRankBuckets.map((bucket) => bucket.label),
  ['Iron 5', 'Bronze 1', 'Bronze 2', 'Master']
)
assert.equal(myRankBuckets[3]?.matches, 1)

const lpBuckets = repo.getBucketStats(allFilter, 'lpDiff')
assert.equal(lpBuckets.find((bucket) => bucket.bucket === 'lp:gte500')?.matches, 3)
assert.equal(lpBuckets.find((bucket) => bucket.bucket === 'lp:-500--200')?.matches, 1)

// pure boundary tests
const fakeMatch = (myMr: number | null, oppMr: number | null): Match => ({
  replayId: Math.random().toString(36),
  shortId: SID,
  opponentId: null,
  opponentName: null,
  myChar: 'Ryu',
  oppChar: 'Ken',
  result: 'win',
  myMr,
  oppMr,
  myLp: null,
  oppLp: null,
  playedAt: 0,
  season: null,
  createdAt: 0,
  myRank: null,
  oppRank: null
})
const boundaryBuckets = buildBucketStats(
  [
    fakeMatch(-101, 0),
    fakeMatch(-100, 0),
    fakeMatch(-50, 0),
    fakeMatch(0, 0),
    fakeMatch(99, 0),
    fakeMatch(100, 0),
    fakeMatch(null, 0)
  ].map((match, index) => ({ ...match, replayId: `b-${index}` })),
  'mrDiff'
)
assert.deepEqual(
  boundaryBuckets.map((bucket) => `${bucket.bucket}:${bucket.matches}`),
  ['mr:lt-100:1', 'mr:-100--50:1', 'mr:-50-0:1', 'mr:0-50:1', 'mr:50-100:1', 'mr:gte100:1', 'unknown:1']
)

const masterBuckets = buildBucketStats(
  [
    { ...fakeMatch(1208, 0), replayId: 'm-1', myRank: 36 },
    { ...fakeMatch(1600, 0), replayId: 'm-2', myRank: 36 },
    { ...fakeMatch(1700, 0), replayId: 'm-3', myRank: 36 },
    { ...fakeMatch(1800, 0), replayId: 'm-4', myRank: 36 }
  ],
  'myRank'
)
assert.deepEqual(
  masterBuckets.map((bucket) => `${bucket.bucket}:${bucket.label}:${bucket.matches}`),
  [
    'rank:36:master:Master:1',
    'rank:36:high-master:High Master:1',
    'rank:36:grand-master:Grand Master:1',
    'rank:36:ultimate-master:Ultimate Master:1'
  ]
)

const inferredBuckets = buildBucketStats(
  [
    {
      ...fakeMatch(0, 0),
      replayId: 'legacy-diamond',
      myRank: null,
      myLp: 22353
    },
    {
      ...fakeMatch(0, 0),
      replayId: 'new-diamond',
      myRank: 33,
      myLp: 22353
    },
    {
      ...fakeMatch(1650, 0),
      replayId: 'legacy-high-master',
      myRank: null,
      myLp: 43870
    },
    {
      ...fakeMatch(1650, 0),
      replayId: 'new-high-master',
      myRank: 36,
      myLp: 43870
    },
    { ...fakeMatch(0, 0), replayId: 'unranked-sentinel', myRank: 39, myLp: -1 },
    { ...fakeMatch(0, 0), replayId: 'unranked-lp', myRank: null, myLp: -1 },
    { ...fakeMatch(0, 0), replayId: 'unknown', myRank: null, myLp: null }
  ],
  'myRank'
)
assert.deepEqual(
  inferredBuckets.map((bucket) => `${bucket.bucket}:${bucket.label}:${bucket.matches}`),
  [
    'rank:33:Diamond 3:2',
    'rank:36:high-master:High Master:2',
    'unranked:未定级:2',
    'unknown:未知段位:1'
  ]
)

// ---------- character matrix ----------
const matrix = repo.getCharacterMatrix(allFilter)
assert.deepEqual(matrix.myCharacters, ['Ken', 'Ryu'])
assert.deepEqual(matrix.oppCharacters, ['Ken', 'Ryu', 'Juri'])
const cellOf = (my: string, opp: string): (typeof matrix.cells)[number] | undefined =>
  matrix.cells.find((cell) => cell.myCharacter === my && cell.oppCharacter === opp)
assert.equal(cellOf('Ryu', 'Ken')?.matches, 2)
assert.equal(cellOf('Ryu', 'Ken')?.wins, 2)
assert.equal(cellOf('Ryu', 'Ken')?.winRate, 1)
assert.equal(cellOf('Ryu', 'Juri')?.matches, 1)
assert.equal(cellOf('Ryu', 'Juri')?.winRate, 0)
assert.equal(cellOf('Ken', 'Ryu')?.matches, 2)
assert.equal(cellOf('Ken', 'Ryu')?.wins, 0)
assert.equal(cellOf('Ken', 'Ken')?.winRate, 1)

const unknownMatrix = buildCharacterMatrix([{ ...fakeMatch(1, 1), myChar: null, oppChar: ' ' }])
assert.deepEqual(unknownMatrix.myCharacters, ['未知角色'])
assert.deepEqual(unknownMatrix.oppCharacters, ['未知角色'])
assert.equal(unknownMatrix.cells[0]?.matches, 1)

// ---------- period report ----------
const PSID = 'REPORT-PERIOD'
repo.upsertPlayer({ shortId: PSID, cfn: PSID, isSelf: true })
const P_BASE = 2_000_000
const LEN = 10_000

const periodMatch = (
  id: string,
  playedAt: number,
  result: Match['result'],
  character: string
): void => {
  repo.insertMatch({
    replayId: id,
    shortId: PSID,
    opponentId: null,
    opponentName: null,
    myChar: character,
    oppChar: 'Ken',
    result,
    myMr: null,
    oppMr: null,
    myLp: null,
    oppLp: null,
    playedAt,
    season: null,
    createdAt: playedAt,
    mode: 'rank'
  })
}
periodMatch('prev-1', P_BASE - 5000, 'win', 'Ryu')
periodMatch('prev-2', P_BASE - 3000, 'loss', 'Ryu')
periodMatch('cur-1', P_BASE + 500, 'win', 'Ryu')
periodMatch('cur-2', P_BASE + 3000, 'loss', 'Ryu')
periodMatch('cur-3', P_BASE + 4500, 'win', 'Ken')
periodMatch('cur-4', P_BASE + 6000, 'loss', 'Ryu')
periodMatch('cur-5', P_BASE + 7000, 'draw', 'Ryu')
periodMatch('outside', P_BASE + LEN, 'win', 'Ryu')

const addPoint = (
  character: string,
  kind: RatingPoint['kind'],
  value: number,
  observedAt: number,
  source: RatingPoint['source'] = 'battlelog'
): void => {
  repo.insertRating({
    shortId: PSID,
    character,
    kind,
    value,
    source,
    estimated: false,
    observedAt
  })
}
addPoint('Ryu', 'MR', 1800, P_BASE - 1000)
addPoint('Ryu', 'LP', 12000, P_BASE - 1000)
addPoint('Ryu', 'MR', 1850, P_BASE + 1000)
addPoint('Ryu', 'MR', 1880, P_BASE + 5000)
addPoint('Ryu', 'MR', 1880, P_BASE + 9000, 'snapshot')
addPoint('Ryu', 'LP', 12200, P_BASE + 1000)
addPoint('Ryu', 'LP', 12100, P_BASE + 5000)
addPoint('Ken', 'MR', 1500, P_BASE + 2000)
addPoint('Ken', 'MR', 1530, P_BASE + 6500)

const period = repo.getPeriodReport({ shortId: PSID, from: P_BASE, to: P_BASE + LEN })
assert.equal(period.current.matches, 5)
assert.equal(period.current.wins, 2)
assert.equal(period.current.losses, 2)
assert.equal(period.current.draws, 1)
assert.equal(period.current.winRate, 2 / 5)
assert.equal(period.previous.matches, 2)
assert.equal(period.previous.winRate, 0.5)
assert.equal(period.deltas.matches, 3)
assert.ok(Math.abs(period.deltas.winRate + 0.1) < 1e-9)

const ryuDelta = period.current.characters.find((entry) => entry.character === 'Ryu')
assert.ok(ryuDelta)
assert.equal(ryuDelta?.mrDelta, 80)
assert.equal(ryuDelta?.mrStart, 1800)
assert.equal(ryuDelta?.mrEnd, 1880)
assert.equal(ryuDelta?.lpDelta, 100)
const kenDelta = period.current.characters.find((entry) => entry.character === 'Ken')
assert.ok(kenDelta)
assert.equal(kenDelta?.mrStart, 1500)
assert.equal(kenDelta?.mrEnd, 1530)
assert.equal(kenDelta?.mrDelta, 30)

const ryuPeriod = repo.getPeriodReport({
  shortId: PSID,
  from: P_BASE,
  to: P_BASE + LEN,
  character: 'Ryu'
})
assert.equal(ryuPeriod.current.matches, 4)
assert.equal(ryuPeriod.current.characters.length, 1)
assert.equal(ryuPeriod.current.characters[0]?.character, 'Ryu')

// ---------- k-line ----------
const kline = repo.getKlineSeries(
  { shortId: PSID, from: P_BASE, to: P_BASE + LEN },
  'MR',
  'Ryu',
  'match'
)
assert.equal(kline.character, 'Ryu')
assert.equal(kline.points.length, 3)
assert.deepEqual(
  kline.points.map((point) => [point.label, point.open, point.close, point.volume]),
  [
    ['#1', 1850, 1850, 1],
    ['#2', 1850, 1880, 1],
    ['#3', 1880, 1880, 0]
  ]
)

const klineKen = repo.getKlineSeries(
  { shortId: PSID, from: P_BASE, to: P_BASE + LEN },
  'MR',
  'Ken',
  'match'
)
assert.equal(klineKen.points.length, 2)

const dayPoints: RatingPoint[] = [
  point(1, new Date(2026, 0, 5, 23, 30).getTime(), 1800),
  point(2, new Date(2026, 0, 6, 0, 30).getTime(), 1810),
  point(3, new Date(2026, 0, 6, 10, 0).getTime(), 1790),
  point(4, new Date(2026, 0, 7, 9, 0).getTime(), 1830)
]
const dayMatches: Match[] = [
  { ...fakeMatch(1800, 1800), playedAt: new Date(2026, 0, 6, 12, 0).getTime() }
]
const dayKline = buildKlinePoints(dayPoints, dayMatches, 'day')
assert.equal(dayKline.length, 3)
assert.deepEqual(
  dayKline.map((bucket) => [bucket.label, bucket.open, bucket.high, bucket.low, bucket.close, bucket.volume]),
  [
    ['01-05', 1800, 1800, 1800, 1800, 0],
    ['01-06', 1810, 1810, 1790, 1790, 1],
    ['01-07', 1830, 1830, 1830, 1830, 0]
  ]
)

const weekPoints: RatingPoint[] = [
  point(5, new Date(2026, 0, 4, 12, 0).getTime(), 1700),
  point(6, new Date(2026, 0, 5, 0, 0).getTime(), 1750)
]
const weekKline = buildKlinePoints(weekPoints, [], 'week')
assert.equal(weekKline.length, 2)
assert.equal(weekKline[0]?.bucketStart, new Date(2025, 11, 29).getTime())
assert.equal(weekKline[1]?.bucketStart, new Date(2026, 0, 5).getTime())

assert.deepEqual(buildKlinePoints([], [], 'day'), [])

function point(id: number, observedAt: number, value: number): RatingPoint {
  return {
    id,
    shortId: 'TEST',
    character: 'Ryu',
    kind: 'MR',
    value,
    source: 'battlelog',
    estimated: false,
    observedAt
  }
}

console.log('[report-selftest] OK')
