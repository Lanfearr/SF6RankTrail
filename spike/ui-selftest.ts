import assert from 'node:assert'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { _electron as electron } from 'playwright'
import { Repository } from '../electron/db/repository'
import { useAppStore } from '../src/store/useAppStore'

const main = async (): Promise<void> => {
  const userData = mkdtempSync(join(tmpdir(), 'sf6-ui-selftest-'))
  const shortId = '1713108118'
  const bulkId = 'bulk-account'
  const start = Date.now() - 10 * 60 * 1000
  const seed = new DatabaseSync(join(userData, 'sf6scorer.db'))
  seed.exec('PRAGMA foreign_keys = ON')
  seed.exec(readFileSync('electron/db/schema.sql', 'utf8'))
  const seedRepo = new Repository(seed)
  seedRepo.upsertPlayer({
    shortId,
    cfn: shortId,
    displayName: '测试账号',
    isSelf: true
  })
  seedRepo.insertRating({
    shortId,
    character: 'Ryu',
    kind: 'MR',
    value: 1800,
    source: 'battlelog',
    estimated: false,
    observedAt: start
  })
  seedRepo.insertRating({
    shortId,
    character: 'Ryu',
    kind: 'LP',
    value: 12000,
    source: 'battlelog',
    estimated: false,
    observedAt: start
  })
  seedRepo.insertRating({
    shortId,
    character: 'Ken',
    kind: 'MR',
    value: 1795,
    source: 'battlelog',
    estimated: false,
    observedAt: start
  })
  seedRepo.insertRating({
    shortId,
    character: 'Ken',
    kind: 'LP',
    value: 12050,
    source: 'battlelog',
    estimated: false,
    observedAt: start
  })
  seedRepo.insertRating({
    shortId,
    character: 'Cammy',
    kind: 'MR',
    value: 1815,
    source: 'battlelog',
    estimated: false,
    observedAt: start
  })
  seedRepo.insertRating({
    shortId,
    character: 'Cammy',
    kind: 'LP',
    value: 12075,
    source: 'battlelog',
    estimated: false,
    observedAt: start
  })
  seedRepo.startSession(shortId, start)
  const seedMatches = [
    {
      replayId: 'ui-1',
      myChar: 'Ryu',
      oppChar: 'Ken',
      result: 'win' as const,
      mr: 1800,
      lp: 12000
    },
    {
      replayId: 'ui-2',
      myChar: 'Ken',
      oppChar: 'Edmond Honda',
      result: 'loss' as const,
      mr: 1795,
      lp: 12050
    },
    {
      replayId: 'ui-3',
      myChar: 'Cammy',
      oppChar: 'A.K.I.',
      result: 'win' as const,
      mr: 1815,
      lp: 12075
    },
    {
      replayId: 'ui-4',
      myChar: 'Ryu',
      oppChar: 'JP',
      result: 'loss' as const,
      mr: 1810,
      lp: 12025
    },
    {
      replayId: 'ui-5',
      myChar: 'Cammy',
      oppChar: 'M. Bison',
      result: 'win' as const,
      mr: 1830,
      lp: 12125
    }
  ]
  seedMatches.forEach((match, index) => {
    const at = start + (index + 1) * 60 * 1000
    seedRepo.insertMatch({
      replayId: match.replayId,
      shortId,
      opponentId: `opp-${index}`,
      opponentName: `对手 ${index + 1}`,
      myChar: match.myChar,
      oppChar: match.oppChar,
      result: match.result,
      myMr: match.mr,
      oppMr: 1800,
      myLp: match.lp,
      oppLp: 11950,
      playedAt: at,
      season: null,
      createdAt: at,
      roundResults:
        index === seedMatches.length - 1 ? { my: [1, 0, 1], opp: [0, 6, 0] } : null
    })
    seedRepo.insertRating({
      shortId,
      character: match.myChar,
      kind: 'MR',
      value: match.mr,
      source: 'battlelog',
      estimated: false,
      observedAt: at
    })
    seedRepo.insertRating({
      shortId,
      character: match.myChar,
      kind: 'LP',
      value: match.lp,
      source: 'battlelog',
      estimated: false,
      observedAt: at
    })
  })
  const currentAt = start + 12 * 60 * 1000
  for (const point of [
    { character: 'Ryu', kind: 'MR' as const, value: 1785 },
    { character: 'Ryu', kind: 'LP' as const, value: 11985 },
    { character: 'Ken', kind: 'MR' as const, value: 1775 },
    { character: 'Ken', kind: 'LP' as const, value: 12010 },
    { character: 'Cammy', kind: 'MR' as const, value: 1850 },
    { character: 'Cammy', kind: 'LP' as const, value: 12175 }
  ]) {
    seedRepo.insertRating({
      shortId,
      character: point.character,
      kind: point.kind,
      value: point.value,
      source: 'snapshot',
      estimated: false,
      observedAt: currentAt
    })
  }

  seedRepo.rebuildSessions(shortId)
  seedRepo.upsertPlayer({
    shortId: bulkId,
    cfn: bulkId,
    displayName: '批量账号'
  })
  seedRepo.insertRating({
    shortId: bulkId,
    character: 'Cammy',
    kind: 'MR',
    value: 2000,
    source: 'battlelog',
    estimated: false,
    observedAt: start
  })
  seedRepo.insertRating({
    shortId: bulkId,
    character: 'Cammy',
    kind: 'LP',
    value: 13000,
    source: 'battlelog',
    estimated: false,
    observedAt: start
  })
  for (let index = 1; index <= 25; index += 1) {
    const at = start + index * 60 * 1000
    const mr = 2000 + index * 2
    const lp = 13000 + index * 3
    seedRepo.insertMatch({
      replayId: `bulk-${index}`,
      shortId: bulkId,
      opponentId: `bulk-opp-${index}`,
      opponentName: `Bulk Opponent ${index}`,
      myChar: 'Cammy',
      oppChar: index % 2 === 0 ? 'Ryu' : 'Ken',
      result: index % 3 === 0 ? 'loss' : 'win',
      myMr: mr,
      oppMr: 2000,
      myLp: lp,
      oppLp: 12950,
      playedAt: at,
      season: null,
      createdAt: at
    })
    seedRepo.insertRating({
      shortId: bulkId,
      character: 'Cammy',
      kind: 'MR',
      value: mr,
      source: 'battlelog',
      estimated: false,
      observedAt: at
    })
    seedRepo.insertRating({
      shortId: bulkId,
      character: 'Cammy',
      kind: 'LP',
      value: lp,
      source: 'battlelog',
      estimated: false,
      observedAt: at
    })
  }
  seedRepo.insertRating({
    shortId: bulkId,
    character: 'Cammy',
    kind: 'MR',
    value: 2100,
    source: 'snapshot',
    estimated: false,
    observedAt: start + 26 * 60 * 1000
  })
  seedRepo.insertRating({
    shortId: bulkId,
    character: 'Cammy',
    kind: 'LP',
    value: 13100,
    source: 'snapshot',
    estimated: false,
    observedAt: start + 26 * 60 * 1000
  })
  seed.close()

  useAppStore.setState({ lastEvent: '新对局 胜 · Ryu' })
  useAppStore.getState().applyEvent({
    type: 'session:update',
    payload: {
      shortId,
      startedAt: start,
      endedAt: start + 60_000,
      character: 'Ryu',
      matches: 1,
      wins: 1,
      losses: 0,
      ratingDelta: 10,
      lpDelta: 20,
      startRating: 1820,
      endRating: 1830,
      startLp: 13100,
      endLp: 13120
    }
  })
  assert.equal(useAppStore.getState().lastEvent, '新对局 胜 · Ryu')

  const rangeMatch = {
    replayId: 'selftest-range',
    shortId,
    opponentId: null,
    opponentName: null,
    myChar: 'Ryu',
    oppChar: 'Ken',
    result: 'win' as const,
    myMr: 1820,
    oppMr: 1800,
    myLp: 13100,
    oppLp: 13000,
    playedAt: start + 120_000,
    season: null,
    createdAt: start + 120_000
  }

  useAppStore.getState().applyEvent({ type: 'match:new', payload: rangeMatch })
  useAppStore.getState().applyEvent({
    type: 'session:update',
    payload: {
      shortId,
      startedAt: start,
      endedAt: start + 120_000,
      character: 'Ryu',
      matches: 2,
      wins: 2,
      losses: 0,
      ratingDelta: 30,
      lpDelta: 140,
      startRating: 1820,
      endRating: 1850,
      startLp: 13100,
      endLp: 13240
    }
  })
  assert.equal(useAppStore.getState().lastEvent, '新对局 胜 · Ryu · MR 1,820 → 1,850')

  useAppStore.getState().applyEvent({
    type: 'match:new',
    payload: { ...rangeMatch, replayId: 'selftest-range-lp' }
  })
  useAppStore.getState().applyEvent({
    type: 'session:update',
    payload: {
      shortId,
      startedAt: start,
      endedAt: start + 180_000,
      character: 'Ryu',
      matches: 3,
      wins: 3,
      losses: 0,
      ratingDelta: null,
      lpDelta: 140,
      startRating: null,
      endRating: null,
      startLp: 13100,
      endLp: 13240
    }
  })
  assert.equal(useAppStore.getState().lastEvent, '新对局 胜 · Ryu · LP 13,100 → 13,240')

  useAppStore.getState().applyEvent({
    type: 'session:update',
    payload: {
      shortId,
      startedAt: start,
      endedAt: start + 240_000,
      character: 'Ryu',
      matches: 3,
      wins: 3,
      losses: 0,
      ratingDelta: null,
      lpDelta: 140,
      startRating: 1820,
      endRating: 1850,
      startLp: 13100,
      endLp: 13240
    }
  })
  assert.equal(useAppStore.getState().lastEvent, '新对局 胜 · Ryu · LP 13,100 → 13,240')

  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userData}`],
    env: {
      ...process.env,
      SF6_SCORER_DISABLE_SINGLE_INSTANCE: '1',
      SF6_SCORER_DISABLE_TRAY: '1',
      SF6_SCORER_DISABLE_LOGIN_ITEM: '1',
      SF6_SCORER_DISABLE_GAME_DETECT: '1',
      SF6_SCORER_DISABLE_PROXY: '1',
      SF6_SCORER_DISABLE_IDLE_MEMORY: '1',
      SF6_SCORER_NETWORK_TEST_MOCK: 'ok'
    }
  })
  try {
    const window = await app.firstWindow()
    await window.waitForSelector('.main-shell', { timeout: 15_000 })
    assert.equal(await window.textContent('.main-brand strong'), 'SF6 RankTrail')

    const nav = await window.locator('.nav-item').allTextContents()
    assert.deepEqual(nav, [
      '概览',
      '会话历史',
      '目标与趋势',
      '对战记录',
      '对战详情',
      '角色统计',
      '对手分析',
      '赛季报告',
      '报告',
      'Play Data',
      '数据导出 / 备份',
      '数据同步',
      '设置'
    ])
    assert.equal(nav[nav.length - 1], '设置')
    assert.equal(await window.textContent('.page-title'), '概览')
    await window.waitForFunction(
      () => document.querySelector('.stat-value')?.textContent === '1,850',
      undefined,
      { timeout: 5_000 }
    )
    await window.waitForSelector('.overview-chart-panel .chart-wrap', { timeout: 8_000 })
    assert.equal(
      await window.locator('.overview-chart-panel .chart-wrap').getAttribute('data-point-count'),
      '5'
    )
    assert.equal(
      await window.locator('.overview-chart-panel .chart-wrap').getAttribute('data-axis-mode'),
      'date'
    )
    assert.equal(
      await window.locator('.overview-chart-panel .chart-wrap').getAttribute('data-zoom-slider'),
      'true'
    )
    await window.waitForFunction(
      () => document.querySelectorAll('.overview-chart-panel .chart-icon').length > 0,
      undefined,
      { timeout: 5_000 }
    )
    await window.locator('.overview-chart-panel .chart-icon').first().click()
    await window.waitForSelector('.detail-grid', { timeout: 5_000 })
    assert.equal(await window.textContent('.page-title'), '对战详情')
    await window.waitForSelector('.opponent-card', { timeout: 5_000 })
    await window.waitForSelector('.opponent-table .stats-table-row', { timeout: 5_000 })
    assert.equal(await window.locator('.opponent-table .stats-table-row').count(), 1)

    await window.click('.nav-item:has-text("概览")')
    await window.waitForSelector('.overview-chart-panel .chart-wrap', { timeout: 8_000 })

    await window.click('.nav-item:has-text("会话历史")')
    await window.waitForSelector('.session-table .stats-table-row', { timeout: 5_000 })
    assert.equal(await window.locator('.session-table .stats-table-row').count(), 5)
    assert.equal(await window.locator('.session-table .stats-table-head span').count(), 9)
    assert.equal(
      await window
        .locator('.session-table .stats-table-row')
        .first()
        .locator(':scope > span')
        .count(),
      9
    )
    assert.ok(
      (await window.textContent('.session-table .stats-table-head'))?.includes('LP 范围')
    )

    await window.click('.nav-item:has-text("目标与趋势")')
    await window.waitForSelector('.calendar-card', { timeout: 5_000 })
    assert.equal(await window.locator('.heatmap .heatmap-cell').count(), 84)
    await window.locator('.goal-inputs input').first().fill('1900')
    await window.click('.goal-inputs button:has-text("保存目标")')
    await window.waitForSelector('.toast', { timeout: 5_000 })
    assert.equal(await window.textContent('.toast'), '目标已保存')

    await window.click('.nav-item:has-text("对手分析")')
    await window.waitForSelector('.matchup-table .stats-table-row', { timeout: 5_000 })
    assert.equal(await window.locator('.matchup-table .stats-table-row').count(), 5)
    assert.equal(await window.locator('.rival-table .stats-table-row').count(), 5)
    const hondaRow = window.locator('.matchup-table .stats-table-row', {
      hasText: 'Edmond Honda'
    })
    assert.match(
      (await hondaRow.locator('img').getAttribute('src')) ?? '',
      /\/characters\/e-honda\.png$/
    )
    assert.equal(
      await window.locator('.rival-row .rival-player strong').first().textContent(),
      '对手 5'
    )
    assert.equal(await window.locator('.rival-row .rival-id').first().textContent(), 'opp-4')
    await window.locator('.rival-row').first().click()
    await window.waitForSelector('.opponent-card', { timeout: 5_000 })
    assert.equal(await window.textContent('.page-title'), '对手详情')
    assert.equal(await window.textContent('.page-subtitle'), '玩家 ID：opp-4')
    assert.equal(await window.textContent('.opponent-card h2'), '对手 5')
    assert.equal(
      await window.locator('.play-data-card.compact').getAttribute('data-playdata-short-id'),
      'opp-4'
    )
    assert.equal(await window.locator('.play-data-card.compact .playdata-query').isDisabled(), true)
    await window.click('.page-actions button:has-text("返回对手分析")')
    await window.waitForSelector('.matchup-table .stats-table-row', { timeout: 5_000 })
    await window.click('.matchup-table .sort-header:has-text("角色")')
    await window.waitForFunction(
      () =>
        document.querySelector('.matchup-table .stats-table-row .char-cell strong')?.textContent ===
        'A.K.I.',
      undefined,
      { timeout: 5_000 }
    )
    await window.click('.matchup-table .sort-header:has-text("角色")')
    await window.waitForFunction(
      () =>
        document.querySelector('.matchup-table .stats-table-row .char-cell strong')?.textContent ===
        'M. Bison',
      undefined,
      { timeout: 5_000 }
    )

    await window.click('.nav-item:has-text("对战记录")')
    await window.waitForSelector('.match-table-row', { timeout: 5_000 })
    assert.equal(await window.locator('.match-table-row').count(), 5)
    assert.equal(await window.locator('.match-table-row .result').first().textContent(), '胜')
    await window.locator('.filter-bar .pills .pill', { hasText: 'LP' }).click()
    await window.waitForFunction(
      () => document.querySelector('.filter-bar .pill.active')?.textContent === 'LP'
    )
    await window.waitForSelector('.match-table-row', { timeout: 5_000 })
    assert.ok((await window.locator('.match-table-row').first().textContent())?.includes('11,950'))

    const resultFilter = window.locator('.filter-bar select').nth(0)
    const characterFilter = window.locator('.filter-bar select').nth(1)
    await resultFilter.selectOption('win')
    await characterFilter.selectOption('Ryu')
    await window.waitForFunction(
      () => document.querySelectorAll('.match-table-row').length === 1
    )

    await window.locator('.account-select select').selectOption(bulkId)
    await window.waitForFunction(
      () => document.querySelector('.filter-bar .pill.active')?.textContent === 'MR'
    )
    await window.waitForFunction(() => {
      const selects = document.querySelectorAll('.filter-bar select')
      return (
        (selects[0] as HTMLSelectElement | undefined)?.value === 'all' &&
        (selects[1] as HTMLSelectElement | undefined)?.value === 'all'
      )
    })
    await window.waitForFunction(
      () => document.querySelectorAll('.match-table-row').length === 20
    )

    await window.locator('.account-select select').selectOption(shortId)
    await window.waitForFunction(
      () => document.querySelectorAll('.match-table-row').length === 5
    )
    assert.equal(
      await window.locator('.filter-bar .pill.active').textContent(),
      'MR'
    )

    await window.locator('.match-table-row').first().click({ button: 'right' })
    await window.waitForSelector('.context-menu', { timeout: 5_000 })
    await window.locator('.context-menu .tag-chip', { hasText: '乱按' }).click()
    await window.waitForFunction(
      () =>
        document.querySelector('.context-menu .tag-chip.selected')?.textContent?.includes('乱按') ===
        true,
      undefined,
      { timeout: 5_000 }
    )
    await window.locator('.context-menu-item', { hasText: '收藏对局' }).click()
    await window.waitForFunction(
      () => document.querySelector('.match-table-row .favorite-star') !== null,
      undefined,
      { timeout: 5_000 }
    )
    await window.waitForFunction(
      () => document.querySelectorAll('.match-table-row').length === 5,
      undefined,
      { timeout: 5_000 }
    )
    await window.locator('.filter-bar select').nth(3).selectOption('乱按')
    await window.waitForFunction(
      () => document.querySelectorAll('.match-table-row').length === 1,
      undefined,
      { timeout: 5_000 }
    )
    await window.click('.filter-bar button:has-text("清除筛选")')
    await window.waitForFunction(
      () => document.querySelectorAll('.match-table-row').length === 5,
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(
      await window.locator('.match-table-row .favorite-star').count(),
      1
    )

    await window.locator('.match-table-row').first().click()
    await window.waitForSelector('.detail-grid', { timeout: 5_000 })
    assert.equal(await window.textContent('.result-large'), '胜利')
    assert.equal(await window.textContent('.page-title'), '对战详情')
    assert.equal(
      await window.textContent('[data-round-results]'),
      '胜 · 负（对手 Super Art） · 胜'
    )
    assert.equal(
      await window.locator('[data-round-results]').getAttribute('title'),
      '原始代码：我方 [1, 0, 1] / 对手 [0, 6, 0]'
    )
    assert.ok((await window.textContent('.detail-kpis'))?.includes('赛前 MR'))

    // Phase 3 S2: Share match image
    await window.click('.page-header button:has-text("分享图片")')
    await window.waitForSelector('.share-modal .share-card-preview', { timeout: 8_000 })
    await window.click('.share-modal button:has-text("复制到剪贴板")')
    await window.waitForFunction(
      () => document.querySelector('.share-modal-status')?.textContent === '已复制到剪贴板',
      undefined,
      { timeout: 5_000 }
    )
    const copiedShare = await app.evaluate(async ({ clipboard }) => {
      const items = await clipboard.read()
      if (items.length === 0) return null
      const blob = await items[0]?.getType('image/png')
      if (!blob) return null
      const bytes = new Uint8Array(await blob.arrayBuffer())
      const view = new DataView(bytes.buffer)
      return {
        png: bytes[0] === 0x89 && bytes[1] === 0x50,
        byteLength: bytes.length,
        width: view.getUint32(16),
        height: view.getUint32(20)
      }
    })
    assert.ok(copiedShare, 'clipboard should contain PNG image')
    assert.equal(copiedShare.png, true)
    assert.ok(copiedShare.byteLength > 1000)
    assert.equal(copiedShare.width, 1200)
    assert.equal(copiedShare.height, 675)
    await window.click('.share-modal-header button:has-text("关闭")')
    await window.waitForSelector('.share-modal', { state: 'detached', timeout: 5_000 })

    await window.click('.nav-item:has-text("角色统计")')
    await window.waitForSelector('.stats-table-row', { timeout: 5_000 })
    assert.equal(await window.locator('.stats-table-row').count(), 3)

    await window.click('.nav-item:has-text("赛季报告")')
    await window.waitForSelector('.season-card', { timeout: 5_000 })
    assert.equal(await window.locator('.season-card').count(), 3)
    const cammySeason = window.locator('.season-card', { hasText: 'Cammy' })
    assert.equal(await cammySeason.locator('h2').textContent(), 'Cammy')
    assert.ok((await cammySeason.textContent())?.includes('100%'))
    assert.ok((await cammySeason.textContent())?.includes('2W 0L'))
    assert.ok((await cammySeason.textContent())?.includes('1,815 → 1,830'))
    assert.ok((await cammySeason.textContent())?.includes('12,075 → 12,125'))
    const ryuSeason = window.locator('.season-card', { hasText: 'Ryu' })
    assert.ok((await ryuSeason.textContent())?.includes('50%'))
    assert.ok((await ryuSeason.textContent())?.includes('1W 1L'))
    assert.ok((await ryuSeason.textContent())?.includes('1,800 → 1,810'))
    assert.ok((await ryuSeason.textContent())?.includes('12,000 → 12,025'))

    await window.click('.nav-item:text-is("报告")')
    await window.waitForSelector('.report-page', { timeout: 5_000 })
    assert.equal(await window.textContent('.page-title'), '报告')
    assert.equal(
      await window.textContent('.report-preset-pills .pill.active'),
      '最近 7 天'
    )
    const reportSelects = window.locator('.report-filter-bar select')
    assert.equal(await reportSelects.nth(0).inputValue(), 'rank')
    assert.equal(await reportSelects.nth(1).inputValue(), 'all')
    await window.waitForSelector('.period-report', { timeout: 5_000 })
    assert.equal(
      await window.locator('.period-report').getAttribute('data-matches'),
      '5'
    )
    assert.equal(
      await window.locator('.period-report').getAttribute('data-prev-matches'),
      '0'
    )
    const periodText = (await window.textContent('.period-report')) ?? ''
    assert.ok(periodText.includes('60%'))
    assert.equal(await window.locator('.report-character-card').count(), 3)
    const ryuPeriod = (await window
      .locator('.report-character-card[data-character="Ryu"]')
      .textContent()) ?? ''
    assert.ok(ryuPeriod.includes('+10'))
    assert.ok(ryuPeriod.includes('1,800 → 1,810'))
    assert.ok(ryuPeriod.includes('+25'))
    const cammyPeriod = (await window
      .locator('.report-character-card[data-character="Cammy"]')
      .textContent()) ?? ''
    assert.ok(cammyPeriod.includes('+15'))
    assert.ok(cammyPeriod.includes('+50'))

    await window.click('.report-tabs button:has-text("胜率报告")')
    await window.waitForSelector('.winrate-report', { timeout: 5_000 })
    assert.equal(
      await window.locator('.winrate-report').getAttribute('data-matches'),
      '5'
    )
    assert.equal(await window.locator('.winrate-report').getAttribute('data-wins'), '3')
    assert.equal(await window.locator('.winrate-report').getAttribute('data-losses'), '2')
    const winRateText = (await window.textContent('.winrate-report')) ?? ''
    assert.ok(winRateText.includes('60%'))
    assert.ok(winRateText.includes('连胜 1'))
    assert.ok(winRateText.includes('1,850'))
    assert.ok(winRateText.includes('12,175'))

    await window.waitForSelector('.report-summary-card', { timeout: 5_000 })
    assert.equal(
      await window.locator('.report-summary-card').getAttribute('data-summary-lines'),
      '4'
    )
    const summaryText = (await window.textContent('.report-summary-list')) ?? ''
    assert.ok(summaryText.includes('共 5 场对局：3 胜 2 负，胜率 60%。'))
    assert.ok(summaryText.includes('当前 1 连胜。'))
    assert.ok(summaryText.includes('最长连胜 1 场，最长连败 1 场。'))
    assert.ok(
      summaryText.includes('最新分数：MR 1,850（Cammy） / LP 12,175（Cammy）。'),
      summaryText
    )

    await window.waitForSelector(
      '.bucket-stats[data-dimension="mrDiff"] .bucket-row[data-bucket="mr:0-50"]',
      { timeout: 5_000 }
    )
    assert.equal(
      await window
        .locator('.bucket-row[data-bucket="mr:0-50"]')
        .getAttribute('data-matches'),
      '4'
    )
    assert.equal(await window.locator('.bucket-row[data-bucket="mr:0-50"]').getAttribute('data-wins'), '3')
    const mrBucketText = (await window.textContent('.bucket-row[data-bucket="mr:0-50"]')) ?? ''
    assert.ok(mrBucketText.includes('0 ~ 50'))
    assert.ok(mrBucketText.includes('75%'))
    assert.equal(await window.locator('.bucket-row').count(), 2)

    await window.click('.bucket-dimension-pills button:has-text("LP 分差")')
    await window.waitForSelector(
      '.bucket-stats[data-dimension="lpDiff"] .bucket-row[data-bucket="lp:0-200"][data-matches="5"]',
      { timeout: 5_000 }
    )
    await window.click('.bucket-dimension-pills button:has-text("我方段位")')
    await window.waitForSelector(
      '.bucket-stats[data-dimension="myRank"] .bucket-row[data-bucket="rank:36:ultimate-master"][data-matches="4"]',
      { timeout: 5_000 }
    )
    assert.equal(
      await window
        .locator('.bucket-row[data-bucket="rank:36:grand-master"]')
        .getAttribute('data-matches'),
      '1'
    )
    assert.ok(
      ((await window.textContent('.bucket-row[data-bucket="rank:36:ultimate-master"]')) ?? '').includes(
        'Ultimate Master'
      )
    )
    assert.ok(
      ((await window.textContent('.bucket-row[data-bucket="rank:36:grand-master"]')) ?? '').includes(
        'Grand Master'
      )
    )
    assert.equal(await window.locator('.bucket-row[data-bucket="unknown"]').count(), 0)

    await window.waitForSelector(
      '.report-matrix-table td[data-my-character="Ryu"][data-opp-character="Ken"][data-matches="1"]',
      { timeout: 5_000 }
    )
    assert.equal(
      await window
        .locator('.report-matrix-table td[data-my-character="Ryu"][data-opp-character="Ken"]')
        .getAttribute('data-win-rate'),
      '1.0000'
    )
    assert.equal(
      await window
        .locator(
          '.report-matrix-table td[data-my-character="Ken"][data-opp-character="Edmond Honda"]'
        )
        .getAttribute('data-win-rate'),
      '0.0000'
    )
    assert.equal(await window.locator('.report-matrix-card').getAttribute('data-my-count'), '3')
    assert.equal(await window.locator('.report-matrix-card').getAttribute('data-opp-count'), '5')

    await window.click('.report-tabs button:has-text("K 线图")')
    await window.waitForSelector(
      '.report-kline-card[data-kline-character="Cammy"][data-kline-auto="true"]',
      { timeout: 5_000 }
    )
    assert.ok(
      ((await window.textContent('.report-kline-hint')) ?? '').includes(
        '已自动使用最近使用的角色「Cammy」'
      )
    )
    await window.waitForSelector('.report-kline-card .chart-wrap[data-chart-mode="kline"]', {
      timeout: 8_000
    })
    const klineWrap = window.locator('.report-kline-card .chart-wrap')
    assert.equal(await klineWrap.getAttribute('data-kline-kind'), 'MR')
    assert.equal(await klineWrap.getAttribute('data-kline-bucket'), 'day')
    assert.ok(Number(await klineWrap.getAttribute('data-point-count')) >= 1)
    assert.ok((await window.locator('.report-kline-card canvas').count()) > 0)
    await window.click('.report-kline-controls button:has-text("LP")')
    await window.waitForFunction(
      () => document.querySelector('.report-kline-card .chart-wrap')?.getAttribute('data-kline-kind') === 'LP',
      undefined,
      { timeout: 5_000 }
    )
    await window.click('.report-kline-controls button:has-text("按场次")')
    await window.waitForFunction(
      () => document.querySelector('.report-kline-card .chart-wrap')?.getAttribute('data-kline-bucket') === 'match',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(await klineWrap.getAttribute('data-point-count'), '3')
    assert.equal(await klineWrap.getAttribute('data-kline-volume'), '3')
    await window.click('.report-tabs button:has-text("胜率报告")')
    await window.waitForSelector('.winrate-report', { timeout: 5_000 })

    await window.click('.report-preset-pills button:has-text("自定义")')
    await window.waitForSelector('input[aria-label="开始日期"]', { timeout: 5_000 })
    assert.ok(
      ((await window.textContent('.report-error')) ?? '').includes('请选择开始和结束日期')
    )
    await window.locator('input[aria-label="开始日期"]').fill('2026-01-10')
    await window.locator('input[aria-label="结束日期"]').fill('2026-01-01')
    await window.waitForFunction(
      () => document.querySelector('.report-error')?.textContent?.includes('结束日期不能早于开始日期'),
      undefined,
      { timeout: 5_000 }
    )
    await window.locator('input[aria-label="开始日期"]').fill('2025-12-01')
    await window.locator('input[aria-label="结束日期"]').fill('2026-01-15')
    await window.waitForFunction(
      () => document.querySelector('.report-error')?.textContent?.includes('不能超过 30 天'),
      undefined,
      { timeout: 5_000 }
    )
    await window.click('.report-preset-pills button:has-text("最近 7 天")')
    await window.waitForSelector('.winrate-report', { timeout: 5_000 })
    await reportSelects.nth(1).selectOption('Ryu')
    await window.waitForFunction(
      () => document.querySelector('.winrate-report')?.getAttribute('data-matches') === '2',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(await window.locator('.winrate-report').getAttribute('data-wins'), '1')
    assert.equal(await window.locator('.winrate-report').getAttribute('data-losses'), '1')
    const ryuSummaryText = (await window.textContent('.report-summary-list')) ?? ''
    assert.ok(ryuSummaryText.includes('共 2 场对局：1 胜 1 负，胜率 50%。'))
    assert.ok(ryuSummaryText.includes('最新分数：MR 1,785（Ryu） / LP 11,985（Ryu）。'))

    await window.click('.report-tabs button:has-text("K 线图")')
    await window.waitForSelector(
      '.report-kline-card[data-kline-character="Ryu"][data-kline-auto="false"]',
      { timeout: 5_000 }
    )
    await window.waitForSelector('.report-kline-card .chart-wrap[data-chart-mode="kline"]', {
      timeout: 8_000
    })
    const ryuKlineWrap = window.locator('.report-kline-card .chart-wrap')
    assert.equal(await ryuKlineWrap.getAttribute('data-kline-kind'), 'MR')
    assert.equal(await ryuKlineWrap.getAttribute('data-kline-bucket'), 'day')
    await window.click('.report-kline-controls button:has-text("按场次")')
    await window.waitForFunction(
      () => document.querySelector('.report-kline-card .chart-wrap')?.getAttribute('data-kline-bucket') === 'match',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(await ryuKlineWrap.getAttribute('data-point-count'), '3')

    await app.evaluate(({ ipcMain }) => {
      const store = globalThis as unknown as { __playDataCalls?: number }
      store.__playDataCalls = 0
      ipcMain.removeHandler('playdata:get')
      ipcMain.handle('playdata:get', async (_event, shortId: string, force = false) => {
        store.__playDataCalls = (store.__playDataCalls ?? 0) + 1
        return {
          shortId,
          fetchedAt: 1798817928000,
          cached: !force && (store.__playDataCalls ?? 0) > 1,
          data: {
            currentSeasonId: 14,
            seasonIds: [14, 13, 0],
            playTimes: [
              { contentType: 2, name: 'Ranked Matches', seconds: 995350 },
              { contentType: 8, name: 'Practice', seconds: 594061 }
            ],
            achievements: null,
            leagueCharacters: [
              {
                character: 'Cammy',
                isPlayed: true,
                mr: 1208,
                lp: 43870,
                leagueRank: 36,
                masterLeague: 36,
                masterRatingRanking: 708636
              },
              {
                character: 'Ken',
                isPlayed: false,
                mr: null,
                lp: null,
                leagueRank: 39,
                masterLeague: null,
                masterRatingRanking: null
              }
            ],
            playPoints: [
              { character: 'Cammy', battleHub: 1, fightingGround: 82, worldTour: 180 }
            ],
            winRates: [
              { character: 'Cammy', battles: 1732, wins: 692, winRate: 692 / 1732 },
              { character: 'Lily', battles: 0, wins: 0, winRate: 0 }
            ],
            matchups: [
              {
                myCharacter: 'Cammy',
                rivalCharacter: 'Ryu',
                battles: 161,
                wins: 64,
                winRate: 64 / 161
              }
            ]
          }
        }
      })
    })

    await window.click('.nav-item:has-text("Play Data")')
    await window.waitForSelector('.play-data-page', { timeout: 5_000 })
    assert.equal(await window.textContent('.page-title'), 'Play Data')
    assert.equal(
      await window.locator('.play-data-card').getAttribute('data-playdata-state'),
      'idle'
    )
    assert.equal(await window.locator('.play-data-content').count(), 0)
    assert.equal(
      await app.evaluate(
        () => (globalThis as unknown as { __playDataCalls?: number }).__playDataCalls ?? -1
      ),
      0
    )
    await window.click('.play-data-card .playdata-query')
    await window.waitForSelector('.play-data-content[data-cached="false"]', { timeout: 5_000 })
    assert.equal(
      await window.locator('.play-data-card').getAttribute('data-playdata-state'),
      'loaded'
    )
    const playMeta = (await window.textContent('.play-data-meta')) ?? ''
    assert.ok(playMeta.includes('实时获取'))
    assert.ok(playMeta.includes('当前赛季 S14'))
    assert.equal(await window.locator('.play-data-content').getAttribute('data-playtime-count'), '2')
    assert.equal(await window.locator('.play-data-content').getAttribute('data-league-count'), '1')
    assert.equal(await window.locator('.play-data-content').getAttribute('data-winrate-count'), '2')
    assert.equal(await window.locator('.play-data-content').getAttribute('data-matchup-count'), '1')
    const timeText = (await window.textContent('.play-data-time-grid')) ?? ''
    assert.ok(timeText.includes('Ranked Matches'))
    assert.ok(timeText.includes('11 天 12 小时 29 分'))
    const leagueRow = window.locator('.play-data-table.league-table tr[data-character="Cammy"]')
    const leagueText = (await leagueRow.textContent()) ?? ''
    assert.ok(leagueText.includes('Master'))
    assert.ok(!leagueText.includes('段位 #'))
    assert.ok(leagueText.includes('1,208'))
    assert.ok(leagueText.includes('43,870'))
    assert.ok(leagueText.includes('708,636'))
    assert.equal(await window.locator('.play-data-table.league-table tbody tr').count(), 1)
    assert.equal(
      await window.locator('.play-data-table.league-table tr[data-character="Ken"]').count(),
      0
    )
    assert.ok(!((await window.textContent('.play-data-content')) ?? '').includes('未定级'))
    const winrateText =
      (await window.locator('.play-data-table.winrate-table tr[data-character="Cammy"]').textContent()) ??
      ''
    assert.ok(winrateText.includes('1,732'))
    assert.ok(winrateText.includes('692'))
    assert.ok(winrateText.includes('40%'))
    const lilyText =
      (await window.locator('.play-data-table.winrate-table tr[data-character="Lily"]').textContent()) ??
      ''
    assert.ok(lilyText.includes('—'))
    const matchupText =
      (await window
        .locator(
          '.play-data-table.matchup-table tr[data-my-character="Cammy"][data-rival-character="Ryu"]'
        )
        .textContent()) ?? ''
    assert.ok(matchupText.includes('161'))
    assert.ok(matchupText.includes('64'))
    assert.ok(matchupText.includes('39.8%'))

    await window.click('.play-data-random-card .playdata-random')
    await window.waitForFunction(
      () => Boolean(document.querySelector('.play-data-random-card')?.getAttribute('data-random-character')),
      undefined,
      { timeout: 5_000 }
    )
    const randomPick = await window
      .locator('.play-data-random-card')
      .getAttribute('data-random-character')
    assert.equal(await window.textContent('.play-data-random-result strong'), randomPick)

    await window.click('.nav-item:has-text("概览")')
    await window.waitForSelector('.overview-chart-panel .chart-wrap', { timeout: 8_000 })
    await window.click('.nav-item:has-text("Play Data")')
    await window.waitForSelector('.play-data-card[data-playdata-state="idle"]', { timeout: 5_000 })
    await window.click('.play-data-card .playdata-query')
    await window.waitForSelector('.play-data-content[data-cached="true"]', { timeout: 5_000 })
    assert.ok(((await window.textContent('.play-data-meta')) ?? '').includes('命中 10 分钟缓存'))

    await window.click('.play-data-card .playdata-refresh')
    await window.waitForSelector('.play-data-content[data-cached="false"]', { timeout: 5_000 })
    assert.equal(
      await app.evaluate(
        () => (globalThis as unknown as { __playDataCalls?: number }).__playDataCalls ?? -1
      ),
      3
    )

    await window.click('.nav-item:has-text("数据导出 / 备份")')
    await window.waitForSelector('.export-card', { timeout: 5_000 })
    assert.equal(await window.locator('.export-card').count(), 4)

    await window.click('.nav-item:has-text("数据同步")')
    await window.waitForSelector('.stat-card', { timeout: 5_000 })
    assert.equal(await window.textContent('.page-title'), '数据同步')

    await window.click('.nav-item:has-text("设置")')
    await window.waitForSelector('.settings-grid', { timeout: 5_000 })
    assert.equal(await window.locator('.player-tag').count(), 2)
    await window.waitForSelector('.card:has-text("自动备份")', { timeout: 5_000 })
    assert.equal(await window.textContent('.card:has-text("自动备份") .badge'), '已启用')

    // Phase 3 S3: tray / auto-launch settings
    await window.waitForSelector('.system-card', { timeout: 5_000 })
    assert.equal(await window.textContent('.system-card .badge'), '关闭即退出')
    await window.click('.system-card input[type="checkbox"] >> nth=0')
    await window.waitForFunction(
      () => document.querySelector('.system-card .badge')?.textContent === '后台运行',
      undefined,
      { timeout: 5_000 }
    )
    await window.click('.system-card input[type="checkbox"] >> nth=1')
    const savedSystemSettings = await window.evaluate(() => {
      const api = (
        window as unknown as {
          api: { getSetting: (key: string) => Promise<string | null> }
        }
      ).api
      return Promise.all([api.getSetting('closeToTray'), api.getSetting('autoLaunch')])
    })
    assert.deepEqual(savedSystemSettings, ['1', '1'])
    await window.click('.system-card input[type="checkbox"] >> nth=0')
    await window.click('.system-card input[type="checkbox"] >> nth=1')
    await window.waitForFunction(
      () => document.querySelector('.system-card .badge')?.textContent === '关闭即退出',
      undefined,
      { timeout: 5_000 }
    )
    const resetSystemSettings = await window.evaluate(() => {
      const api = (
        window as unknown as {
          api: { getSetting: (key: string) => Promise<string | null> }
        }
      ).api
      return Promise.all([api.getSetting('closeToTray'), api.getSetting('autoLaunch')])
    })
    assert.deepEqual(resetSystemSettings, ['0', '0'])

    // Phase 3 S4: game process automation settings
    await window.waitForSelector('.game-automation-card', { timeout: 5_000 })
    assert.equal(await window.textContent('.game-automation-card .badge'), '已关闭')
    await window.click('.game-automation-card input[type="checkbox"] >> nth=0')
    await window.waitForFunction(
      () => document.querySelector('.game-automation-card .badge')?.textContent === '检测中',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(
      await window.locator('.game-automation-card input[type="checkbox"]').nth(1).isChecked(),
      true
    )
    assert.equal(
      await window.locator('.game-automation-card input[type="checkbox"]').nth(2).isChecked(),
      true
    )
    await window.click('.game-automation-card input[type="checkbox"] >> nth=3')
    const savedGameSettings = await window.evaluate(() => {
      const api = (
        window as unknown as {
          api: { getSetting: (key: string) => Promise<string | null> }
        }
      ).api
      return Promise.all([
        api.getSetting('gameDetectEnabled'),
        api.getSetting('gameKeepOverlay')
      ])
    })
    assert.deepEqual(savedGameSettings, ['1', '1'])
    await window.click('.game-automation-card input[type="checkbox"] >> nth=3')
    await window.click('.game-automation-card input[type="checkbox"] >> nth=0')
    await window.waitForFunction(
      () => document.querySelector('.game-automation-card .badge')?.textContent === '已关闭',
      undefined,
      { timeout: 5_000 }
    )
    const resetGameSettings = await window.evaluate(() => {
      const api = (
        window as unknown as {
          api: { getSetting: (key: string) => Promise<string | null> }
        }
      ).api
      return Promise.all([
        api.getSetting('gameDetectEnabled'),
        api.getSetting('gameKeepOverlay')
      ])
    })
    assert.deepEqual(resetGameSettings, ['0', '0'])

    // Phase 3 S5: app proxy and network test
    await window.waitForSelector('.network-proxy-card', { timeout: 5_000 })
    assert.equal(await window.locator('.proxy-mode-select').inputValue(), 'system')
    await window.locator('.proxy-mode-select').selectOption('custom')
    await window.locator('.proxy-url-input').fill('127.0.0.1:7890')
    await window.click('.proxy-save-btn')
    await window.waitForSelector('.proxy-restart-prompt', { timeout: 5_000 })
    assert.equal(await window.locator('.proxy-url-input').inputValue(), 'http://127.0.0.1:7890')
    const savedProxy = await window.evaluate(() => {
      const api = (
        window as unknown as {
          api: {
            getSetting: (key: string) => Promise<string | null>
            networkStatus: () => Promise<{
              applied: { mode: string; proxyUrl: string }
              saved: { mode: string; proxyUrl: string }
              restartRequired: boolean
            }>
          }
        }
      ).api
      return Promise.all([
        api.getSetting('proxyMode'),
        api.getSetting('proxyUrl'),
        api.networkStatus()
      ])
    })
    assert.equal(savedProxy[0], 'custom')
    assert.equal(savedProxy[1], 'http://127.0.0.1:7890')
    assert.equal(savedProxy[2].saved.mode, 'custom')
    assert.equal(savedProxy[2].saved.proxyUrl, 'http://127.0.0.1:7890')
    assert.equal(savedProxy[2].applied.mode, 'system')
    assert.equal(savedProxy[2].restartRequired, true)
    await window.click('.network-test-btn')
    await window.waitForSelector('.network-test-result[data-network-ok="true"]', {
      timeout: 5_000
    })
    assert.ok(((await window.textContent('.network-test-result')) ?? '').includes('42 ms'))
    await window.click('.proxy-restart-later')
    await window.waitForSelector('.proxy-restart-prompt', { state: 'detached', timeout: 5_000 })
    await window.locator('.proxy-mode-select').selectOption('system')
    await window.click('.proxy-save-btn')
    const resetProxy = await window.evaluate(() => {
      const api = (
        window as unknown as {
          api: {
            getSetting: (key: string) => Promise<string | null>
            networkStatus: () => Promise<{
              applied: { mode: string; proxyUrl: string }
              saved: { mode: string; proxyUrl: string }
              restartRequired: boolean
            }>
          }
        }
      ).api
      return Promise.all([api.getSetting('proxyMode'), api.networkStatus()])
    })
    assert.equal(resetProxy[0], 'system')
    assert.equal(resetProxy[1].restartRequired, false)
    assert.equal(await window.locator('.proxy-restart-prompt').count(), 0)

    // Phase 3 S6: display settings, separate settings window and idle memory
    await window.waitForSelector('.display-settings-card', { timeout: 5_000 })
    assert.equal(await window.textContent('.display-settings-card .badge'), '嵌入主窗口')
    assert.ok(((await window.textContent('.display-info')) ?? '').includes('系统 DPI 缩放：'))
    assert.ok(((await window.textContent('.display-info')) ?? '').includes('工作区'))
    assert.equal(await window.textContent('.zoom-value'), '100%')

    const wheelPrevented = await window.evaluate(() => {
      const event = new WheelEvent('wheel', {
        deltaY: -120,
        ctrlKey: true,
        bubbles: true,
        cancelable: true
      })
      document.defaultView!.dispatchEvent(event)
      return event.defaultPrevented
    })
    assert.equal(wheelPrevented, true)
    await window.waitForFunction(
      () => document.querySelector('.zoom-value')?.textContent === '110%',
      undefined,
      { timeout: 5_000 }
    )
    const zoomAfterWheel = await window.evaluate(() =>
      (window as unknown as { api: { getUiZoom: () => Promise<number> } }).api.getUiZoom()
    )
    assert.equal(zoomAfterWheel, 1.1)
    const wheelZoomFactors = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((target) => target.webContents.getZoomFactor())
    )
    assert.ok(wheelZoomFactors.every((factor) => Math.abs(factor - 1.1) < 0.01))
    await window.click('.zoom-reset-btn')
    await window.waitForFunction(
      () => document.querySelector('.zoom-value')?.textContent === '100%',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(
      await window.evaluate(() =>
        (window as unknown as { api: { getUiZoom: () => Promise<number> } }).api.getUiZoom()
      ),
      1
    )

    await window.waitForSelector('.performance-card', { timeout: 5_000 })
    assert.equal(await window.textContent('.performance-card .badge'), '已启用')
    await window.click('.performance-card input[type="checkbox"]')
    await window.waitForFunction(
      () => document.querySelector('.performance-card .badge')?.textContent === '已关闭',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(
      await window.evaluate(() =>
        (window as unknown as {
          api: { getSetting: (key: string) => Promise<string | null> }
        }).api.getSetting('idleMemoryOptimize')
      ),
      '0'
    )
    await window.click('.performance-card input[type="checkbox"]')
    await window.waitForFunction(
      () => document.querySelector('.performance-card .badge')?.textContent === '已启用',
      undefined,
      { timeout: 5_000 }
    )
    await window.click('.optimize-memory-btn')
    await window.waitForFunction(
      () => document.querySelector('.toast')?.textContent?.startsWith('内存优化完成'),
      undefined,
      { timeout: 5_000 }
    )
    const memoryState = await window.evaluate(async () => {
      const api = (
        window as unknown as {
          api: {
            memoryStatus: () => Promise<{ enabled: boolean; lastOptimizedAt: number | null }>
            getSetting: (key: string) => Promise<string | null>
          }
        }
      ).api
      return {
        status: await api.memoryStatus(),
        setting: await api.getSetting('lastMemoryOptimizeAt')
      }
    })
    assert.equal(memoryState.status.enabled, true)
    assert.ok((memoryState.status.lastOptimizedAt ?? 0) > 0)
    assert.ok(Number(memoryState.setting) > 0)

    await window.click('.display-settings-card input[type="checkbox"]')
    await window.waitForFunction(
      () => document.querySelector('.display-settings-card .badge')?.textContent === '独立窗口',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(
      await window.evaluate(() =>
        (window as unknown as {
          api: { getSetting: (key: string) => Promise<string | null> }
        }).api.getSetting('settingsWindowMode')
      ),
      'separate'
    )

    const settingsPromise = app.waitForEvent('window')
    await window.click('.nav-item:has-text("设置")')
    const settings = await settingsPromise
    await settings.waitForSelector('.settings-window-shell', { timeout: 10_000 })
    assert.equal(await settings.textContent('.settings-window-header .muted'), '设置（独立窗口）')
    assert.equal(await settings.textContent('.page-title'), '设置')
    await settings.waitForFunction(
      () => document.querySelectorAll('.player-tag').length === 2,
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(await settings.textContent('.zoom-value'), '100%')
    assert.equal(await settings.textContent('.display-settings-card .badge'), '独立窗口')

    const fittedWindows = await app.evaluate(({ BrowserWindow, screen }) =>
      BrowserWindow.getAllWindows().map((target) => {
        const bounds = target.getBounds()
        const area = screen.getDisplayMatching(bounds).workArea
        return (
          bounds.x >= area.x &&
          bounds.y >= area.y &&
          bounds.x + bounds.width <= area.x + area.width &&
          bounds.y + bounds.height <= area.y + area.height
        )
      })
    )
    assert.ok(fittedWindows.length >= 2)
    assert.ok(fittedWindows.every(Boolean))

    await settings.click('.zoom-in-btn')
    await settings.waitForFunction(
      () => document.querySelector('.zoom-value')?.textContent === '110%',
      undefined,
      { timeout: 5_000 }
    )
    await window.waitForFunction(
      () => document.querySelector('.zoom-value')?.textContent === '110%',
      undefined,
      { timeout: 5_000 }
    )
    const settingsZoomFactors = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((target) => target.webContents.getZoomFactor())
    )
    assert.ok(settingsZoomFactors.every((factor) => Math.abs(factor - 1.1) < 0.01))
    await settings.click('.zoom-reset-btn')
    await settings.waitForFunction(
      () => document.querySelector('.zoom-value')?.textContent === '100%',
      undefined,
      { timeout: 5_000 }
    )
    await window.waitForFunction(
      () => document.querySelector('.zoom-value')?.textContent === '100%',
      undefined,
      { timeout: 5_000 }
    )

    const settingsClosed = settings.waitForEvent('close')
    await settings.click('.settings-window-close-btn')
    await settingsClosed
    assert.equal(app.windows().length, 1)

    const reopenedPromise = app.waitForEvent('window')
    await window.click('.settings-window-open')
    const reopenedSettings = await reopenedPromise
    await reopenedSettings.waitForSelector('.settings-window-shell', { timeout: 10_000 })
    assert.equal(await reopenedSettings.textContent('.page-title'), '设置')
    const reopenedClosed = reopenedSettings.waitForEvent('close')
    await reopenedSettings.click('.settings-window-close-btn')
    await reopenedClosed
    assert.equal(app.windows().length, 1)

    await window.click('.display-settings-card input[type="checkbox"]')
    await window.waitForFunction(
      () => document.querySelector('.display-settings-card .badge')?.textContent === '嵌入主窗口',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(
      await window.evaluate(() =>
        (window as unknown as {
          api: { getSetting: (key: string) => Promise<string | null> }
        }).api.getSetting('settingsWindowMode')
      ),
      'embedded'
    )

    await window.click('.card:has-text("自动备份") button:has-text("立即备份")')
    await window.waitForFunction(
      () => document.querySelector('.toast')?.textContent?.startsWith('已备份到'),
      undefined,
      { timeout: 5_000 }
    )

    const inputs = window.locator('.add-player input')
    await inputs.nth(0).fill('999999999')
    await inputs.nth(1).fill('临时昵称')
    await window.click('.add-player button:has-text("添加")')
    const tag = window.locator('.player-tag[title="999999999"]')
    await tag.waitFor({ timeout: 5_000 })
    assert.equal(await tag.locator('.tag-name').textContent(), '临时昵称')
    assert.equal(await tag.locator('.tag-id').textContent(), '999999999')
    await tag.locator('.tag-remove').click()
    await tag.waitFor({ state: 'detached', timeout: 5_000 })
    assert.equal(await window.locator('.player-tag').count(), 2)

    const recentChip = window.locator('.recent-targets .tag-chip', { hasText: '999999999' })
    await recentChip.waitFor({ timeout: 5_000 })
    await recentChip.click()
    assert.equal(await inputs.nth(0).inputValue(), '999999999')

    await window.waitForSelector('.review-tags-card', { timeout: 5_000 })
    const reviewInput = window.locator('.review-tags-card input[placeholder="自定义标签"]')
    await reviewInput.fill('测试标签')
    await window.click('.review-tags-card button:has-text("添加标签")')
    await window.waitForSelector('.review-tag-option:has-text("测试标签")', { timeout: 5_000 })
    await window.click('.review-tag-option:has-text("测试标签") button')
    await window.waitForFunction(
      () =>
        !Array.from(document.querySelectorAll('.review-tag-option')).some((entry) =>
          entry.textContent?.includes('测试标签')
        ),
      undefined,
      { timeout: 5_000 }
    )

    await window.waitForSelector('.anti-tilt-card', { timeout: 5_000 })
    const alertPromise = app.waitForEvent('window')
    await window.click('.anti-tilt-card button:has-text("测试提醒")')
    const alert = await alertPromise
    await alert.waitForSelector('h1', { state: 'attached', timeout: 5_000 })
    assert.equal(await alert.textContent('h1'), '防连败提醒（测试）')
    await alert.close()

    const chartPromise = app.waitForEvent('window')
    await window.click('.main-header-actions button:has-text("打开图表")')
    const chart = await chartPromise
    await chart.waitForSelector('.app', { timeout: 10_000 })
    assert.equal(await chart.textContent('.brand'), 'SF6 RankTrail')
    assert.equal(await chart.isVisible('.mini'), true)
    await chart.waitForFunction(
      () => document.querySelector('.rating-value')?.textContent === '1,850',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(await chart.textContent('.delta'), '本会话 +20 MR')

    const chartWheelPrevented = await chart.evaluate(() => {
      const event = new WheelEvent('wheel', {
        deltaY: -120,
        ctrlKey: true,
        bubbles: true,
        cancelable: true
      })
      document.defaultView!.dispatchEvent(event)
      return event.defaultPrevented
    })
    assert.equal(chartWheelPrevented, true)
    await window.waitForFunction(
      () => document.querySelector('.zoom-value')?.textContent === '110%',
      undefined,
      { timeout: 5_000 }
    )
    const chartZoomFactors = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((target) => target.webContents.getZoomFactor())
    )
    assert.ok(chartZoomFactors.every((factor) => Math.abs(factor - 1.1) < 0.01))
    await window.click('.zoom-reset-btn')
    await window.waitForFunction(
      () => document.querySelector('.zoom-value')?.textContent === '100%',
      undefined,
      { timeout: 5_000 }
    )

    await chart.click('.rating-tabs button:has-text("LP")')
    await chart.waitForFunction(
      () => document.querySelector('.rating-value')?.textContent === '12,175',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(await chart.textContent('.delta'), '本会话 +50 LP')

    await chart.click('button:has-text("Pro")')
    await chart.waitForSelector('.pro', { timeout: 5_000 })
    assert.equal(await chart.isVisible('.mini'), false)
    await chart.waitForTimeout(300)
    const proSizes = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((target) => target.getSize())
    )
    assert.equal(
      proSizes.some(([width, height]) => width === 960 && height === 660),
      true
    )

    assert.equal(await chart.textContent('.session-gain'), '+20')
    assert.equal(await chart.textContent('.session-kind'), 'MR')
    assert.equal(await chart.textContent('.session-label'), '本次会话净上分')
    await chart.waitForFunction(
      () => (document.querySelector('.toolbar select') as HTMLSelectElement)?.value === 'Cammy',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(await chart.locator('.chart-wrap').getAttribute('data-series-count'), '1')
    assert.equal(await chart.locator('.chart-wrap').getAttribute('data-point-count'), '2')

    await chart.selectOption('.toolbar select', 'all')
    await chart.waitForFunction(
      () => document.querySelector('.chart-wrap')?.getAttribute('data-series-count') === '3',
      undefined,
      { timeout: 5_000 }
    )
    await chart.waitForFunction(
      () => document.querySelector('.chart-wrap')?.getAttribute('data-point-count') === '5',
      undefined,
      { timeout: 5_000 }
    )
    await chart.waitForFunction(
      () => document.querySelector('.chart-wrap')?.getAttribute('data-icon-count') === '5',
      undefined,
      { timeout: 5_000 }
    )
    await chart.waitForFunction(
      () => document.querySelector('.chart-wrap')?.getAttribute('data-delta-count') === '5',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(
      await chart
        .locator('.chart-delta')
        .allTextContents()
        .then((items) => items.join(',')),
      '+10,-20,+15,-25,+20'
    )
    assert.equal(await chart.locator('.chart-hint').count(), 0)
    const firstIconSrc = await chart.locator('.chart-icon img').first().getAttribute('src')
    const lastIconSrc = await chart.locator('.chart-icon img').last().getAttribute('src')
    assert.equal(Boolean(firstIconSrc?.includes('characters/ken.png')), true)
    assert.equal(Boolean(lastIconSrc?.includes('characters/m-bison.png')), true)

    await chart.locator('.chart-icon').first().click()
    await window.waitForSelector('.detail-grid', { timeout: 5_000 })
    assert.equal(await window.textContent('.page-title'), '对战详情')
    await window.waitForSelector('.opponent-card', { timeout: 5_000 })
    await window.waitForSelector('.opponent-table .stats-table-row', { timeout: 5_000 })

    const winBorder = await chart
      .locator('.chart-icon.win')
      .first()
      .evaluate((el) => getComputedStyle(el).borderColor)
    const lossBorder = await chart
      .locator('.chart-icon.loss')
      .first()
      .evaluate((el) => getComputedStyle(el).borderColor)
    const winDelta = await chart
      .locator('.chart-delta.win')
      .first()
      .evaluate((el) => getComputedStyle(el).color)
    const lossDelta = await chart
      .locator('.chart-delta.loss')
      .first()
      .evaluate((el) => getComputedStyle(el).color)
    assert.equal(winBorder, 'rgb(34, 197, 94)')
    assert.equal(lossBorder, 'rgb(239, 68, 68)')
    assert.equal(winDelta, 'rgb(34, 197, 94)')
    assert.equal(lossDelta, 'rgb(239, 68, 68)')

    await chart.click('.toolbar .pills button:has-text("LP")')
    await chart.waitForFunction(
      () => document.querySelector('.session-gain')?.textContent === '+50',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(await chart.textContent('.session-kind'), 'LP')
    await chart.click('.toolbar .pills button:has-text("MR")')
    await chart.waitForFunction(
      () => document.querySelector('.session-gain')?.textContent === '+20',
      undefined,
      { timeout: 5_000 }
    )

    const chartBox = await chart.locator('.chart').boundingBox()
    if (!chartBox) throw new Error('chart box missing')
    await chart.mouse.move(chartBox.x + chartBox.width * 0.55, chartBox.y + chartBox.height * 0.45)
    await chart.mouse.wheel(0, -600)
    await chart.waitForFunction(
      () => Number(document.querySelector('.chart-wrap')?.getAttribute('data-icon-count')) < 5,
      undefined,
      { timeout: 5_000 }
    )
    const zoomedIconCount = Number(
      await chart.locator('.chart-wrap').getAttribute('data-icon-count')
    )

    await chart.click('.session-hero button:has-text("刷新")')
    await chart.waitForFunction(
      () => document.querySelector('.session-gain')?.textContent?.startsWith('0'),
      undefined,
      { timeout: 5_000 }
    )
    await chart.waitForTimeout(800)
    assert.equal(
      Number(await chart.locator('.chart-wrap').getAttribute('data-icon-count')),
      zoomedIconCount,
      'chart zoom should survive data refresh'
    )
    assert.equal(await chart.locator('.session-kind').textContent(), 'MR')

    await chart.click('button:has-text("Mini")')
    await chart.waitForSelector('.mini', { timeout: 5_000 })
    assert.equal(await chart.isVisible('.pro'), false)

    await window.click('.nav-item:has-text("概览")')
    await window.waitForFunction(
      () =>
        document
          .querySelector('.overview-chart-panel .chart-wrap')
          ?.getAttribute('data-point-count') === '5',
      undefined,
      { timeout: 8_000 }
    )
    const overviewChart = window.locator('.overview-chart-panel .chart')
    await overviewChart.scrollIntoViewIfNeeded()
    const overviewChartBox = await overviewChart.boundingBox()
    if (!overviewChartBox) throw new Error('overview chart box missing')
    await window.mouse.move(
      overviewChartBox.x + overviewChartBox.width * 0.55,
      overviewChartBox.y + overviewChartBox.height * 0.45
    )
    await window.mouse.wheel(0, -600)
    await window.mouse.wheel(0, -600)
    await window.waitForFunction(
      () =>
        Number(
          document
            .querySelector('.overview-chart-panel .chart-wrap')
            ?.getAttribute('data-icon-count')
        ) < 5,
      undefined,
      { timeout: 5_000 }
    )
    const overviewZoomedIconCount = Number(
      await window.locator('.overview-chart-panel .chart-wrap').getAttribute('data-icon-count')
    )

    await window.click('.page-actions button:has-text("刷新本次会话")')
    await window.waitForFunction(
      () =>
        Array.from(document.querySelectorAll('.kv-list strong')).some(
          (node) => node.textContent === '已开始新的本次会话'
        ),
      undefined,
      { timeout: 5_000 }
    )
    await window.waitForTimeout(800)
    assert.equal(
      Number(
        await window.locator('.overview-chart-panel .chart-wrap').getAttribute('data-icon-count')
      ),
      overviewZoomedIconCount,
      'overview chart zoom should survive refresh'
    )

    await window.selectOption('.account-select select', bulkId)
    await chart.click('button:has-text("Pro")')
    await chart.waitForSelector('.pro', { timeout: 5_000 })
    await chart.waitForFunction(
      () => document.querySelector('.chart-wrap')?.getAttribute('data-icon-count') === '20',
      undefined,
      { timeout: 8_000 }
    )
    assert.equal(await chart.locator('.chart-wrap').getAttribute('data-delta-count'), '20')
    assert.equal(await chart.locator('.chart-wrap').getAttribute('data-point-count'), '20')
    const statsText = (await chart.textContent('.stats-inline')) ?? ''
    assert.equal(statsText.includes('最近场次'), true)
    assert.equal(statsText.includes('20 场'), true)
    assert.equal(await chart.locator('.chart-wrap').getAttribute('data-series-count'), '1')
    assert.equal(await chart.locator('.chart-wrap').getAttribute('data-zoom-slider'), 'false')
    assert.equal(await chart.locator('.pro-chart').getAttribute('data-pro-view'), 'trend')
    assert.equal(await chart.locator('.pro-chart').getAttribute('data-pro-theme'), 'amber')

    await chart.click('.pro-view-pills button:has-text("胜率")')
    await chart.waitForSelector('.pro-winrate-view .chart-wrap[data-pro-view="winrate"]', {
      timeout: 5_000
    })
    await chart.waitForFunction(
      () => document.querySelector('.pro-winrate-view .chart-wrap')?.getAttribute('data-point-count') === '20',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(
      await chart.locator('.pro-winrate-view .chart-wrap').getAttribute('data-final-win-rate'),
      '65.0'
    )
    assert.ok((await chart.locator('.pro-winrate-view canvas').count()) > 0)
    const winrateStats = (await chart.textContent('.stats-inline')) ?? ''
    assert.equal(winrateStats.includes('胜率'), true)
    assert.equal(winrateStats.includes('65%'), true)

    await chart.click('.pro-view-pills button:has-text("连胜连败")')
    await chart.waitForSelector('.pro-streak-view', { timeout: 5_000 })
    assert.equal(await chart.locator('.pro-streak-view').getAttribute('data-match-count'), '20')
    assert.equal(await chart.locator('.pro-streak-view').getAttribute('data-current-kind'), 'win')
    assert.equal(await chart.locator('.pro-streak-view').getAttribute('data-current-length'), '1')
    assert.equal(await chart.locator('.pro-streak-view').getAttribute('data-longest-win'), '2')
    assert.equal(await chart.locator('.pro-streak-view').getAttribute('data-longest-loss'), '1')
    assert.equal(await chart.locator('.pro-streak-block').count(), 20)
    assert.ok(((await chart.textContent('.stats-inline')) ?? '').includes('1 连胜'))

    await chart.click('.pro-theme-pills button:has-text("海洋")')
    await chart.waitForFunction(
      () => document.querySelector('.pro-chart')?.getAttribute('data-pro-theme') === 'ocean',
      undefined,
      { timeout: 5_000 }
    )
    await chart.click('.pro-view-pills button:has-text("分数趋势")')
    await chart.waitForFunction(
      () =>
        document.querySelector('.chart-wrap')?.getAttribute('data-pro-theme') === 'ocean' &&
        document.querySelector('.chart-wrap')?.getAttribute('data-icon-count') === '20',
      undefined,
      { timeout: 8_000 }
    )
    const savedProSettings = await chart.evaluate(() => {
      const api = (
        window as unknown as {
          api: { getSetting: (key: string) => Promise<string | null> }
        }
      ).api
      return Promise.all([api.getSetting('proTheme'), api.getSetting('proViewMode')])
    })
    assert.deepEqual(savedProSettings, ['ocean', 'trend'])
    await chart.click('.pro-theme-pills button:has-text("琥珀")')
    await chart.waitForFunction(
      () => document.querySelector('.pro-chart')?.getAttribute('data-pro-theme') === 'amber',
      undefined,
      { timeout: 5_000 }
    )

    // Phase 3 S1: Pro layout customization
    assert.equal(await chart.locator('.pro-chart').getAttribute('data-pro-layout-size'), 'medium')
    assert.equal(await chart.locator('[data-pro-module="rank"]').count(), 0)
    assert.equal(await chart.locator('[data-pro-module="opponent"]').count(), 0)
    await chart.click('.pro-layout-toggle')
    await chart.waitForSelector('.pro-layout-panel', { timeout: 5_000 })
    await chart.click('[data-layout-module="rank"] input[type="checkbox"]')
    await chart.waitForSelector('.pro-rank-module[data-pro-module="rank"]', { timeout: 5_000 })
    assert.ok(
      ((await chart.textContent('.pro-rank-module')) ?? '').includes('段位/排名'),
      'rank module should render title'
    )
    await chart.click('.pro-layout-toggle')
    await chart.waitForSelector('.pro-layout-panel', { state: 'detached', timeout: 5_000 })
    await chart.click('.pro-layout-toggle')
    await chart.waitForSelector('.pro-layout-panel', { timeout: 5_000 })
    await chart.click('[data-layout-module="opponent"] input[type="checkbox"]')
    await chart.waitForSelector('.pro-opponent-module[data-pro-module="opponent"]', {
      timeout: 5_000
    })
    assert.ok(
      ((await chart.textContent('.pro-opponent-module')) ?? '').includes('最近对手'),
      'opponent module should render title'
    )
    await chart.click('[data-size-preset="small"]')
    await chart.waitForFunction(
      () => document.querySelector('.pro-chart')?.getAttribute('data-pro-layout-size') === 'small',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(
      await chart.locator('.pro-chart').getAttribute('data-pro-layout-density'),
      'compact'
    )

    await app.evaluate(({ BrowserWindow }) => {
      const chartWindow = BrowserWindow.getAllWindows().find((target) =>
        target.webContents.getURL().includes('chart.html')
      )
      chartWindow?.setSize(820, 360)
    })
    await chart.waitForFunction(
      () => {
        const sidebar = document.querySelector('.chart-sidebar')
        return (
          sidebar instanceof HTMLElement && sidebar.scrollHeight > sidebar.clientHeight
        )
      },
      undefined,
      { timeout: 5_000 }
    )
    await chart.locator('.chart-sidebar').hover()
    await chart.mouse.wheel(0, 600)
    await chart.waitForFunction(
      () => {
        const sidebar = document.querySelector('.chart-sidebar')
        return sidebar instanceof HTMLElement && sidebar.scrollTop > 0
      },
      undefined,
      { timeout: 5_000 }
    )
    const sidebarScroll = await chart.evaluate(() => {
      const sidebar = document.querySelector('.chart-sidebar') as HTMLElement
      const footer = document.querySelector('.pro-sidebar-footer') as HTMLElement
      const overflowY = getComputedStyle(sidebar).overflowY
      sidebar.scrollTop = sidebar.scrollHeight
      const sidebarRect = sidebar.getBoundingClientRect()
      const footerRect = footer.getBoundingClientRect()
      return {
        overflowY,
        scrollTop: sidebar.scrollTop,
        scrollHeight: sidebar.scrollHeight,
        clientHeight: sidebar.clientHeight,
        footerVisible:
          footerRect.top >= sidebarRect.top - 1 && footerRect.bottom <= sidebarRect.bottom + 1
      }
    })
    assert.equal(sidebarScroll.overflowY, 'auto')
    assert.ok(sidebarScroll.scrollHeight > sidebarScroll.clientHeight)
    assert.ok(sidebarScroll.scrollTop > 0)
    assert.equal(sidebarScroll.footerVisible, true)

    const savedProLayout = await chart.evaluate(() =>
      (
        window as unknown as {
          api: { getSetting: (key: string) => Promise<string | null> }
        }
      ).api.getSetting('proLayout')
    )
    assert.ok(savedProLayout?.includes('"id":"opponent","visible":true'), 'layout should persist')
    await chart.click('.pro-layout-reset')
    await chart.waitForFunction(
      () => document.querySelector('.pro-chart')?.getAttribute('data-pro-layout-size') === 'medium',
      undefined,
      { timeout: 5_000 }
    )
    assert.equal(await chart.locator('[data-pro-module="rank"]').count(), 0)
    assert.equal(await chart.locator('[data-pro-module="opponent"]').count(), 0)
    await chart.click('.pro-layout-toggle')
    await chart.waitForSelector('.pro-layout-panel', { state: 'detached', timeout: 5_000 })

    const overlay = await window.evaluate(async () => {
      const response = await fetch('http://127.0.0.1:8765/overlay')
      const html = await response.text()
      return { status: response.status, hasCard: html.includes('class="card"') }
    })
    assert.equal(overlay.status, 200)
    assert.equal(overlay.hasCard, true)

    const chartClosed = chart.waitForEvent('close')
    await chart.click('button:has-text("关闭")')
    await chartClosed
    assert.equal(app.windows().length, 1)

    console.log('[ui-selftest] OK', { proSizes })
  } finally {
    await Promise.race([
      app.close().catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 5_000))
    ])
    const child = (() => {
      try {
        return app.process()
      } catch {
        return null
      }
    })()
    if (child && !child.killed) child.kill()
    await new Promise((resolve) => setTimeout(resolve, 500))
    try {
      rmSync(userData, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
    } catch (error) {
      console.warn('[ui-selftest] cleanup skipped:', error)
    }
  }
}

main().catch((error) => {
  console.error('[ui-selftest] FAILED:', error)
  process.exitCode = 1
})
