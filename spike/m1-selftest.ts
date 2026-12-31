import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { Repository } from '../electron/db/repository'
import { SyncService, type SyncResult } from '../electron/collector/sync-service'
import type { MatchSource } from '../electron/collector/fetcher'
import { RateLimiter } from '../electron/collector/rate-limiter'
import { isRetryableStatus, parseRetryAfter, retryDelayMs } from '../electron/collector/retry'
import type { Match, ServerEvent } from '../shared/types'

const main = async (): Promise<void> => {
  assert.equal(isRetryableStatus(502), true)
  assert.equal(isRetryableStatus(429), true)
  assert.equal(isRetryableStatus(403), false)
  assert.equal(isRetryableStatus(404), false)
  assert.equal(parseRetryAfter('2'), 2_000)
  assert.equal(parseRetryAfter('not-a-date'), null)
  assert.equal(retryDelayMs(0, null, () => 0), 1_000)
  assert.equal(retryDelayMs(1, null, () => 0), 2_000)
  assert.equal(retryDelayMs(0, 5_000, () => 0), 5_000)
  assert.equal(retryDelayMs(5, 60_000, () => 0), 15_000)

  const limiter = new RateLimiter({ minIntervalMs: 0, maxBackoffMs: 20 })
  assert.equal(limiter.failure(), 20)
  const waitStart = Date.now()
  await limiter.acquire()
  assert.equal(Date.now() - waitStart >= 10, true, 'acquire must honor failure backoff')
  limiter.success()
  assert.equal(limiter.currentBackoff, 0)

  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('electron/db/schema.sql', 'utf8'))
  const repo = new Repository(db)
  repo.upsertPlayer({ shortId: 'SELF', cfn: 'Self', isSelf: true })

  const base = Date.now() - 5 * 60 * 60 * 1000
  let seq = 0

  const makeMatch = (
    offsetMinutes: number,
    result: Match['result'],
    mr: number,
    character = 'Ryu'
  ): Match => {
    seq += 1
    return {
      replayId: `replay-${seq}`,
      shortId: 'SELF',
      opponentId: `OPP-${seq}`,
      opponentName: `Opponent ${seq}`,
      myChar: character,
      oppChar: 'Ken',
      result,
      myMr: mr,
      oppMr: mr - 20,
      myLp: null,
      oppLp: null,
      playedAt: base + offsetMinutes * 60 * 1000,
      season: null,
      createdAt: Date.now()
    }
  }

  const feed: Match[] = [
    makeMatch(0, 'win', 1800),
    makeMatch(5, 'loss', 1810),
    makeMatch(10, 'win', 1800),
    makeMatch(4 * 60, 'win', 1830)
  ]

  const source: MatchSource = {
    async fetchMatches() {
      return feed
    }
  }

  const events: ServerEvent[] = []
  const statuses: string[] = []
  const service = new SyncService(
    repo,
    source,
    (event) => events.push(event),
    (status) => statuses.push(status.state)
  )

  const first = await service.sync('SELF')
  assert.equal(first.fetched, 4)
  assert.equal(first.inserted, 4)
  assert.equal(repo.listMatches({ shortId: 'SELF' }).length, 4)
  assert.equal(repo.listRatings({ shortId: 'SELF', kind: 'MR' }).length, 4)

  const firstFeedMatch = feed[0]!
  firstFeedMatch.opponentName = 'Updated Opponent'
  const backfilled = await service.sync('SELF')
  assert.equal(backfilled.inserted, 0)
  assert.equal(
    repo.listMatches({ shortId: 'SELF' }).find((match) => match.replayId === firstFeedMatch.replayId)
      ?.opponentName,
    'Updated Opponent'
  )

  const sessions = repo.listSessions('SELF')
  assert.equal(sessions.length, 2, 'gap >= 3h should split sessions')
  const latest = repo.getLatestSession('SELF')
  assert.equal(latest?.matches, 1)

  const manualStart = base + 11 * 60 * 1000
  const manual = repo.startSession('SELF', manualStart)
  assert.equal(manual.matches, 1)
  assert.equal(manual.ratingDelta, 0)
  assert.equal(repo.getActiveSession('SELF')?.startedAt, manualStart)

  const second: SyncResult = await service.sync('SELF')
  assert.equal(second.inserted, 0, 're-sync must not duplicate')
  assert.equal(repo.listMatches({ shortId: 'SELF' }).length, 4)
  assert.equal(repo.listRatings({ shortId: 'SELF', kind: 'MR' }).length, 4)

  feed.push(makeMatch(4 * 60 + 15, 'loss', 1820))
  const third = await service.sync('SELF')
  assert.equal(third.inserted, 1)
  assert.equal(repo.listMatches({ shortId: 'SELF' }).length, 5)
  assert.equal(repo.listRatings({ shortId: 'SELF', kind: 'MR' }).length, 5)

  const latestAfter = repo.getLatestSession('SELF')
  assert.equal(latestAfter?.matches, 2)
  assert.equal(latestAfter?.ratingDelta, null, 'no post-session rating means no end rating')

  const manualAfter = repo.getManualSession('SELF')
  assert.equal(manualAfter?.matches, 2)
  assert.equal(manualAfter?.wins, 1)
  assert.equal(manualAfter?.ratingDelta, 1820 - 1830)

  const matchEvents = events.filter((event) => event.type === 'match:new').length
  assert.equal(matchEvents, 5)

  const selfDashboard = repo.getDashboard('SELF')
  assert.equal(selfDashboard?.latestMr?.value, 1820)
  assert.equal(selfDashboard?.latestLp, null)
  assert.equal(selfDashboard?.session?.startedAt, manualStart)
  assert.equal(selfDashboard?.session?.ratingDelta, -10)
  assert.equal(selfDashboard?.session?.lpDelta, null)

  repo.upsertPlayer({ shortId: 'LPUSER', cfn: 'LpUser' })
  const lpMatches: Match[] = [
    { ...makeMatch(60, 'win', 0), shortId: 'LPUSER', myMr: null, myLp: 12000 },
    { ...makeMatch(65, 'win', 0), shortId: 'LPUSER', myMr: null, myLp: 12150 },
    { ...makeMatch(70, 'loss', 0), shortId: 'LPUSER', myMr: null, myLp: 12100 }
  ]
  const lpService = new SyncService(
    repo,
    {
      async fetchMatches() {
        return lpMatches
      }
    },
    (event) => events.push(event),
    (status) => statuses.push(status.state)
  )
  await lpService.sync('LPUSER')

  const lpDashboard = repo.getDashboard('LPUSER')
  assert.equal(lpDashboard?.latestLp?.value, 12100)
  assert.equal(lpDashboard?.latestMr, null)
  assert.equal(lpDashboard?.session?.lpDelta, null)
  assert.equal(repo.listDashboards().length, 2)

  repo.upsertPlayer({ shortId: 'CURRENTUSER', cfn: 'CurrentUser' })
  const currentMatches: Match[] = [
    { ...makeMatch(90, 'win', 1800), shortId: 'CURRENTUSER' },
    { ...makeMatch(95, 'loss', 1810), shortId: 'CURRENTUSER' }
  ]
  const currentService = new SyncService(
    repo,
    {
      async fetchMatches() {
        return currentMatches
      },
      async fetchCurrentRatings() {
        return [{ character: 'Ryu', mr: 1780, lp: null }]
      }
    },
    (event) => events.push(event),
    (status) => statuses.push(status.state)
  )
  await currentService.sync('CURRENTUSER')
  const currentDashboard = repo.getDashboard('CURRENTUSER')
  assert.equal(currentDashboard?.latestMr?.value, 1780)
  assert.equal(currentDashboard?.latestMr?.character, 'Ryu')
  assert.equal(
    currentDashboard?.session?.ratingDelta,
    -20,
    'latest automatic session should use the current snapshot as its end rating'
  )
  assert.equal(
    repo.listRatings({ shortId: 'CURRENTUSER', kind: 'MR' }).filter((point) => point.source === 'snapshot')
      .length,
    1
  )

  const emptySource = new SyncService(
    repo,
    {
      async fetchMatches() {
        return []
      }
    },
    (event) => events.push(event),
    (status) => statuses.push(status.state)
  )
  await emptySource.sync('SELF')
  await emptySource.sync('SELF')
  await emptySource.sync('SELF')
  assert.equal(events.filter((event) => event.type === 'sync:warning').length, 1)

  repo.upsertPlayer({ shortId: 'LEGIT_EMPTY', cfn: 'LegitEmpty' })
  repo.insertMatch({ ...makeMatch(450, 'win', 2000), shortId: 'LEGIT_EMPTY' })
  const legitEmptyEvents: ServerEvent[] = []
  let legitEmptyFullCalls = 0
  const legitEmptyService = new SyncService(
    repo,
    {
      async fetchMatches() {
        return { matches: [], legitimateEmpty: true }
      },
      async fetchAllMatches() {
        legitEmptyFullCalls += 1
        return { matches: [], legitimateEmpty: true }
      }
    },
    (event) => legitEmptyEvents.push(event),
    () => undefined
  )
  const legitEmptyFirst = await legitEmptyService.sync('LEGIT_EMPTY')
  assert.equal(legitEmptyFirst.fullScan, true, 'legitimate empty full scan should complete')
  assert.equal(legitEmptyFirst.fullScanError, undefined)
  for (let i = 0; i < 4; i += 1) await legitEmptyService.sync('LEGIT_EMPTY')
  assert.equal(legitEmptyFullCalls, 1, 'legitimate empty full scan should not retry immediately')
  assert.equal(
    legitEmptyEvents.filter((event) => event.type === 'sync:warning').length,
    0,
    'legitimate empty pages must not trigger data source warnings'
  )

  repo.upsertPlayer({ shortId: 'BROKEN_EMPTY', cfn: 'BrokenEmpty' })
  repo.insertMatch({ ...makeMatch(460, 'win', 2001), shortId: 'BROKEN_EMPTY' })
  const brokenEmptyEvents: ServerEvent[] = []
  const brokenEmptyService = new SyncService(
    repo,
    {
      async fetchMatches() {
        return { matches: [], legitimateEmpty: false }
      }
    },
    (event) => brokenEmptyEvents.push(event),
    () => undefined
  )
  await brokenEmptyService.sync('BROKEN_EMPTY')
  await brokenEmptyService.sync('BROKEN_EMPTY')
  await brokenEmptyService.sync('BROKEN_EMPTY')
  assert.equal(
    brokenEmptyEvents.filter((event) => event.type === 'sync:warning').length,
    1,
    'structurally broken empty pages should still warn after 3 attempts'
  )

  repo.upsertPlayer({ shortId: 'PAGING', cfn: 'Paging' })
  const pagingMatches = Array.from({ length: 7 }, (_, index) => ({
    ...makeMatch(200 + index, 'win', 1900 + index),
    shortId: 'PAGING'
  }))
  for (const match of pagingMatches.slice(0, 4)) repo.insertMatch(match)

  const pageRows = [
    [pagingMatches[6], pagingMatches[5]],
    [pagingMatches[4], pagingMatches[3]],
    [pagingMatches[2], pagingMatches[1]],
    [pagingMatches[0]]
  ]
  const pagingService = new SyncService(
    repo,
    {
      async fetchMatches(_shortId, page = 1) {
        return pageRows[page - 1] ?? []
      }
    },
    () => undefined,
    () => undefined
  )
  const pagingResult = await pagingService.sync('PAGING')
  assert.equal(pagingResult.inserted, 3, 'new matches crossing a page boundary must all be imported')
  assert.equal(pagingResult.fetched, 6)
  assert.equal(repo.listMatches({ shortId: 'PAGING' }).length, 7)

  repo.upsertPlayer({ shortId: 'RECONCILE', cfn: 'Reconcile' })
  const reconcileMatches = Array.from({ length: 3 }, (_, index) => ({
    ...makeMatch(300 + index, 'win', 2100 + index),
    shortId: 'RECONCILE'
  }))
  repo.insertMatch(reconcileMatches[0])
  repo.insertMatch(reconcileMatches[1])
  let reconcileFullCalls = 0
  const reconcileService = new SyncService(
    repo,
    {
      async fetchMatches() {
        return [...reconcileMatches].reverse()
      },
      async fetchAllMatches() {
        reconcileFullCalls += 1
        return [...reconcileMatches].reverse()
      }
    },
    () => undefined,
    () => undefined
  )
  const reconcileFirst = await reconcileService.sync('RECONCILE')
  assert.equal(reconcileFirst.fullScan, true)
  assert.equal(reconcileFirst.inserted, 1, 'full scan must repair a missing historical match')
  assert.equal(reconcileFullCalls, 1)
  assert.equal(repo.getSetting('lastFullScanAt:RECONCILE') !== null, true)

  const reconcileSecond = await reconcileService.sync('RECONCILE')
  assert.equal(reconcileSecond.fullScan, false, 'fresh full scan should reuse incremental sync')
  assert.equal(reconcileSecond.inserted, 0)
  assert.equal(reconcileFullCalls, 1)
  assert.equal(repo.listMatches({ shortId: 'RECONCILE' }).length, 3)

  const reconcileRescan = await reconcileService.rescan('RECONCILE')
  assert.equal(reconcileRescan.fullScan, true, 'manual rescan must force a full scan')
  assert.equal(reconcileFullCalls, 2)
  assert.equal(reconcileRescan.inserted, 0)

  repo.upsertPlayer({ shortId: 'SCANFAIL', cfn: 'ScanFail' })
  const scanFailMatches = Array.from({ length: 2 }, (_, index) => ({
    ...makeMatch(400 + index, 'win', 2200 + index),
    shortId: 'SCANFAIL'
  }))
  repo.insertMatch(scanFailMatches[0])
  let scanFailFullCalls = 0
  const scanFailService = new SyncService(
    repo,
    {
      async fetchMatches() {
        return [...scanFailMatches].reverse()
      },
      async fetchAllMatches() {
        scanFailFullCalls += 1
        throw new Error('Buckler HTTP 502')
      }
    },
    () => undefined,
    () => undefined
  )
  const scanFailResult = await scanFailService.sync('SCANFAIL')
  assert.equal(scanFailResult.fullScan, false)
  assert.equal(scanFailResult.fullScanError, 'Buckler HTTP 502')
  assert.equal(scanFailResult.inserted, 1, 'incremental fallback should still import new matches')
  assert.equal(scanFailResult.oldestFetchedAt, scanFailMatches[0].playedAt)
  assert.equal(scanFailResult.newestFetchedAt, scanFailMatches[1].playedAt)
  assert.equal(scanFailFullCalls, 1)

  repo.upsertPlayer({ shortId: 'BACKFILL', cfn: 'Backfill' })
  const backfillFeed = Array.from({ length: 12 }, (_, index) => ({
    ...makeMatch(120 + index, 'win', 2000 + index),
    shortId: 'BACKFILL'
  }))
  let fetchAllCalls = 0
  const backfillEvents: ServerEvent[] = []
  const backfillService = new SyncService(
    repo,
    {
      async fetchMatches() {
        throw new Error('incremental fetch should not run during backfill')
      },
      async fetchAllMatches() {
        fetchAllCalls += 1
        return backfillFeed
      },
      getPlayerName() {
        return '回填昵称'
      }
    },
    (event) => backfillEvents.push(event),
    () => undefined
  )
  const backfillResult = await backfillService.sync('BACKFILL')
  assert.equal(backfillResult.inserted, 12)
  assert.equal(backfillResult.fullScan, true)
  assert.equal(fetchAllCalls, 1)
  assert.equal(backfillResult.oldestFetchedAt, backfillFeed[0].playedAt)
  assert.equal(backfillResult.newestFetchedAt, backfillFeed[backfillFeed.length - 1].playedAt)
  assert.equal(repo.getSetting('lastFullScanAt:BACKFILL') !== null, true)
  assert.equal(
    repo.listPlayers().find((player) => player.shortId === 'BACKFILL')?.displayName,
    '回填昵称'
  )
  assert.equal(repo.getSetting('backfill:BACKFILL'), '1')
  assert.equal(repo.listRatings({ shortId: 'BACKFILL', kind: 'MR' }).length, 12)
  assert.equal(
    backfillEvents.filter((event) => event.type === 'match:new').length,
    1,
    'bulk backfill should emit only the latest match'
  )

  repo.upsertPlayer({ shortId: 'GOOD', cfn: 'Good' })
  let goodCalls = 0
  const mixedEvents: ServerEvent[] = []
  const mixedService = new SyncService(
    repo,
    {
      async fetchMatches(shortId) {
        if (shortId === 'BROKEN') throw new Error('bad short id')
        goodCalls += 1
        return []
      }
    },
    (event) => mixedEvents.push(event),
    () => undefined
  )
  mixedService.start(['BROKEN', 'GOOD'], 60_000)
  const deadline = Date.now() + 1_000
  while (goodCalls === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  await mixedService.stop()
  assert.equal(goodCalls > 0, true, 'one failing account must not block other accounts')
  assert.equal(
    mixedEvents.filter((event) => event.type === 'sync:warning').length,
    1,
    'a failing account should warn once'
  )

  repo.upsertPlayer({ shortId: 'RANDOMFIX', cfn: 'RandomFix' })
  const randomPlayedAt = base + 24 * 60 * 60 * 1000
  const randomLegacy: Match = {
    ...makeMatch(600, 'win', 2300),
    replayId: 'random-legacy',
    shortId: 'RANDOMFIX',
    myChar: 'Random',
    oppChar: 'Random',
    myMr: 2300,
    playedAt: randomPlayedAt
  }
  repo.insertMatch(randomLegacy)
  repo.insertRating({
    shortId: 'RANDOMFIX',
    character: 'Random',
    kind: 'MR',
    value: 2300,
    source: 'battlelog',
    estimated: false,
    observedAt: randomPlayedAt
  })
  const randomFixed: Match = {
    ...randomLegacy,
    myChar: 'Manon',
    oppChar: 'JP'
  }
  const randomService = new SyncService(
    repo,
    {
      async fetchMatches() {
        return [randomFixed]
      }
    },
    () => undefined,
    () => undefined
  )
  const randomResult = await randomService.sync('RANDOMFIX')
  assert.equal(randomResult.inserted, 0)
  const repaired = repo.listMatches({ shortId: 'RANDOMFIX' })[0]
  assert.equal(repaired?.myChar, 'Manon', 'existing Random my_char should be repaired from battlelog')
  assert.equal(repaired?.oppChar, 'JP', 'existing Random opp_char should be repaired from battlelog')
  const repairedRatings = repo.listRatings({ shortId: 'RANDOMFIX', kind: 'MR' })
  assert.equal(repairedRatings.length, 1)
  assert.equal(repairedRatings[0]?.character, 'Manon')

  console.log('[m1-selftest] OK')
  console.log(
    '  scores  :',
    repo.listRatings({ shortId: 'SELF', kind: 'MR' }).map((point) => point.value)
  )
  console.log(
    '  sessions:',
    sessions.map((session) => `${session.wins}W${session.losses}L`)
  )
  console.log('  latest  :', latestAfter)

  db.close()
}

main().catch((error) => {
  console.error('[m1-selftest] FAILED:', error)
  process.exitCode = 1
})
