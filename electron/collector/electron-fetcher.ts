import { session, type Session } from 'electron'
import { readFile } from 'node:fs/promises'
import { BUCKLER_SESSION_PARTITION } from '../../shared/proxySettings'
import type {
  BattleMode,
  CurrentRating,
  Match,
  OpponentLeagueCharacter,
  PlayerPlayData
} from '../../shared/types'
import {
  battleLogUrl,
  cookieUrl,
  extractNextData,
  playDataUrl,
  profileUrl,
  type SavedCookie,
  type SavedSessionState
} from './auth'
import type { MatchFetchResult, MatchSource } from './fetcher'
import {
  mergeHistoricalLeagueCharacters,
  parseBattleLogPage,
  parseCurrentRatings,
  parseOpponentLeagueInfo,
  parsePlayData,
  parsePlayerSeasonInfo,
  readBattleLogPageInfo,
  readPlayerName,
  type PlayerSeasonInfo
} from './parser'
import { isRetryableStatus, parseRetryAfter, retryDelayMs } from './retry'

const PARTITION = BUCKLER_SESSION_PARTITION
const MAX_BACKFILL_PAGES = 200
const PAGE_DELAY_MS = 600
const MAX_ATTEMPTS = 3
const LEAGUE_INFO_URL =
  'https://www.streetfighter.com/6/buckler/api/profile/play/act/leagueinfo'
const HIGHEST_MR_URL =
  'https://www.streetfighter.com/6/buckler/api/profile/play/act/highest/master_rating_info'
const HISTORICAL_SEASON_CONCURRENCY = 2
const HISTORICAL_SEASON_DELAY_MS = 250

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const SAME_SITE: Record<SavedCookie['sameSite'], 'strict' | 'lax' | 'no_restriction'> = {
  Strict: 'strict',
  Lax: 'lax',
  None: 'no_restriction'
}

const BUCKLER_LOCALES = new Set([
  'ja-jp',
  'en',
  'fr',
  'it',
  'de',
  'es-es',
  'es-us',
  'ru',
  'pl',
  'pt-br',
  'zh-hant',
  'zh-hans',
  'ko-kr',
  'ar'
])

const resolveBucklerLocale = (language: string): string => {
  const normalized = (language.split(',')[0] ?? '').trim().toLowerCase()
  if (BUCKLER_LOCALES.has(normalized)) return normalized
  if (/^zh-(tw|hk|mo)/.test(normalized) || normalized.startsWith('zh-hant')) {
    return 'zh-hant'
  }
  if (normalized.startsWith('zh')) return 'zh-hans'
  if (normalized.startsWith('ja')) return 'ja-jp'
  if (normalized.startsWith('ko')) return 'ko-kr'
  if (normalized.startsWith('pt')) return 'pt-br'
  if (normalized.startsWith('es')) {
    return normalized.includes('419') || normalized.endsWith('-us') ? 'es-us' : 'es-es'
  }
  const base = normalized.split('-')[0] ?? ''
  return BUCKLER_LOCALES.has(base) ? base : 'en'
}

const isFatalBucklerError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error)
  return /重新登录|登录已过期|登录态/.test(message)
}

const buildHeaders = (state: SavedSessionState): Record<string, string> => {
  const headers: Record<string, string> = {
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'accept-language': state.language || 'zh-CN,zh;q=0.9,en;q=0.8',
    'cache-control': 'no-cache',
    pragma: 'no-cache',
    referer: 'https://www.streetfighter.com/6/buckler/',
    'sec-fetch-dest': 'document',
    'sec-fetch-mode': 'navigate',
    'sec-fetch-site': 'none',
    'sec-fetch-user': '?1',
    'upgrade-insecure-requests': '1'
  }

  const uaData = state.uaData
  if (uaData?.brands?.length) {
    const full = uaData.fullVersionList?.length ? uaData.fullVersionList : uaData.brands
    headers['sec-ch-ua'] = full.map((entry) => `"${entry.brand}";v="${entry.version}"`).join(', ')
    headers['sec-ch-ua-mobile'] = uaData.mobile ? '?1' : '?0'
    headers['sec-ch-ua-platform'] = `"${uaData.platform}"`
    if (uaData.fullVersionList?.length) {
      headers['sec-ch-ua-full-version-list'] = uaData.fullVersionList
        .map((entry) => `"${entry.brand}";v="${entry.version}"`)
        .join(', ')
    }
  }

  return headers
}

const buildApiHeaders = (state: SavedSessionState, shortId: string): Record<string, string> => {
  const headers: Record<string, string> = {
    ...buildHeaders(state),
    accept: 'application/json, text/plain, */*',
    'content-type': 'application/json',
    origin: 'https://www.streetfighter.com',
    referer: profileUrl(shortId),
    'sec-fetch-dest': 'empty',
    'sec-fetch-mode': 'cors',
    'sec-fetch-site': 'same-origin'
  }

  delete headers['sec-fetch-user']
  delete headers['upgrade-insecure-requests']
  delete headers['cache-control']
  delete headers.pragma

  return headers
}

export class ElectronBucklerSource implements MatchSource {
  private readonly ses: Session
  private readonly playerNames = new Map<string, string>()
  private ready: Promise<SavedSessionState> | null = null

  constructor(private readonly sessionPath: string) {
    this.ses = session.fromPartition(PARTITION)
  }

  private ensureSession(): Promise<SavedSessionState> {
    if (!this.ready) {
      this.ready = this.loadSession().catch((error) => {
        this.ready = null
        throw error
      })
    }
    return this.ready
  }

  private async loadSession(): Promise<SavedSessionState> {
    const raw = await readFile(this.sessionPath, 'utf8')
    const state = JSON.parse(raw) as SavedSessionState
    if (!Array.isArray(state.cookies) || state.cookies.length === 0 || !state.userAgent) {
      throw new Error('登录态文件不完整，请重新登录')
    }

    await this.ses.clearStorageData({ storages: ['cookies'] })
    for (const cookie of state.cookies) {
      try {
        await this.ses.cookies.set({
          url: cookieUrl(cookie),
          name: cookie.name,
          value: cookie.value,
          domain: cookie.domain,
          path: cookie.path,
          secure: cookie.secure,
          httpOnly: cookie.httpOnly,
          expirationDate: cookie.expires > 0 ? cookie.expires : undefined,
          sameSite: SAME_SITE[cookie.sameSite] ?? 'lax'
        })
      } catch {
        // Some Cloudflare partitioned cookies cannot be restored; keep the rest.
      }
    }

    this.ses.setUserAgent(state.userAgent, state.language || 'zh-CN,zh;q=0.9')
    return state
  }

  private async fetchDocument(url: string): Promise<unknown> {
    const state = await this.ensureSession()

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      let response: Response
      try {
        response = await this.ses.fetch(url, {
          headers: buildHeaders(state),
          redirect: 'follow'
        })
      } catch (error) {
        if (attempt + 1 >= MAX_ATTEMPTS) throw error
        await sleep(retryDelayMs(attempt))
        continue
      }

      if (response.status === 403) {
        throw new Error('登录态无效或 Cloudflare 风控拦截，请重新登录')
      }
      if (response.status === 401) {
        throw new Error('登录已过期，请重新登录')
      }
      if (!response.ok) {
        if (isRetryableStatus(response.status) && attempt + 1 < MAX_ATTEMPTS) {
          await response.body?.cancel().catch(() => undefined)
          await sleep(
            retryDelayMs(attempt, parseRetryAfter(response.headers.get('retry-after')))
          )
          continue
        }
        const retried = attempt > 0 ? `（已重试 ${attempt} 次）` : ''
        throw new Error(`Buckler HTTP ${response.status}${retried}`)
      }
      if (/login|signin|sign-in/i.test(response.url)) {
        throw new Error('登录态失效，请重新登录')
      }

      const html = await response.text()
      if (
        /performing security verification|security service to protect|verif(y|ying) (that )?you are (a )?human/i.test(
          html
        )
      ) {
        throw new Error('Cloudflare 人机验证拦截，请重新登录')
      }
      if (/"page":"[^"]*(?:auth|login|signin)[^"]*"/i.test(html)) {
        throw new Error('登录态失效，请重新登录')
      }

      const data = extractNextData(html)
      if (!data) {
        throw new Error('页面结构变化：未找到 __NEXT_DATA__，请检查 Buckler 是否改版')
      }
      return data
    }

    throw new Error('Buckler 请求失败')
  }

  private async fetchPage(
    shortId: string,
    page: number,
    mode: BattleMode = 'rank'
  ): Promise<{
    matches: Match[]
    legitimateEmpty: boolean
    totalPages: number | null
    playerName: string | null
  }> {
    const data = await this.fetchDocument(battleLogUrl(shortId, page, mode))
    const playerName = readPlayerName(data, shortId)
    if (playerName) this.playerNames.set(shortId, playerName)
    const parsed = parseBattleLogPage(data, shortId)
    return {
      matches: parsed.matches,
      legitimateEmpty: parsed.legitimateEmpty,
      totalPages: readBattleLogPageInfo(data).totalPages,
      playerName
    }
  }

  getPlayerName(shortId: string): string | null {
    return this.playerNames.get(shortId) ?? null
  }

  async fetchMatches(shortId: string, page = 1, mode: BattleMode = 'rank'): Promise<MatchFetchResult> {
    const { matches, legitimateEmpty } = await this.fetchPage(shortId, page, mode)
    return { matches, legitimateEmpty }
  }

  async fetchCurrentRatings(shortId: string): Promise<CurrentRating[]> {
    const data = await this.fetchDocument(profileUrl(shortId))
    const playerName = readPlayerName(data, shortId)
    if (playerName) this.playerNames.set(shortId, playerName)
    return parseCurrentRatings(data)
  }

  async fetchOpponentSeasons(shortId: string): Promise<PlayerSeasonInfo> {
    const data = await this.fetchDocument(profileUrl(shortId))
    const playerName = readPlayerName(data, shortId)
    if (playerName) this.playerNames.set(shortId, playerName)
    return parsePlayerSeasonInfo(data)
  }

  async fetchPlayData(shortId: string): Promise<PlayerPlayData> {
    const data = await this.fetchDocument(playDataUrl(shortId))
    return parsePlayData(data)
  }

  private async postBucklerJson(
    url: string,
    state: SavedSessionState,
    shortId: string,
    payload: Record<string, unknown>
  ): Promise<unknown> {
    const body = JSON.stringify(payload)

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      let response: Response
      try {
        response = await this.ses.fetch(url, {
          method: 'POST',
          headers: buildApiHeaders(state, shortId),
          body,
          redirect: 'follow'
        })
      } catch (error) {
        if (attempt + 1 >= MAX_ATTEMPTS) throw error
        await sleep(retryDelayMs(attempt))
        continue
      }

      if (response.status === 403) {
        throw new Error('登录态无效或 Cloudflare 风控拦截，请重新登录')
      }
      if (response.status === 401) {
        throw new Error('登录已过期，请重新登录')
      }
      if (!response.ok) {
        if (isRetryableStatus(response.status) && attempt + 1 < MAX_ATTEMPTS) {
          await response.body?.cancel().catch(() => undefined)
          await sleep(
            retryDelayMs(attempt, parseRetryAfter(response.headers.get('retry-after')))
          )
          continue
        }
        const retried = attempt > 0 ? `（已重试 ${attempt} 次）` : ''
        throw new Error(`Buckler HTTP ${response.status}${retried}`)
      }

      const text = await response.text()
      if (
        /performing security verification|security service to protect|verif(y|ying) (that )?you are (a )?human/i.test(
          text
        )
      ) {
        throw new Error('Cloudflare 人机验证拦截，请重新登录')
      }
      if (!text.trim()) return null
      try {
        return JSON.parse(text) as unknown
      } catch {
        throw new Error('Buckler 返回了非 JSON 数据，请重新登录或稍后重试')
      }
    }

    throw new Error('Buckler 请求失败')
  }

  private leaguePayload(
    shortId: string,
    state: SavedSessionState,
    seasonId: number,
    peak: boolean
  ): Record<string, unknown> {
    return {
      targetShortId: /^\d+$/.test(shortId) ? Number(shortId) : shortId,
      targetSeasonId: seasonId,
      locale: resolveBucklerLocale(state.language || 'en'),
      peak
    }
  }

  async fetchOpponentHistoricalLeagueInfo(shortId: string): Promise<{
    characters: OpponentLeagueCharacter[]
    failedSeasonIds: number[]
  }> {
    const state = await this.ensureSession()
    const [historicalLpRaw, seasonInfo] = await Promise.all([
      this.postBucklerJson(
        LEAGUE_INFO_URL,
        state,
        shortId,
        this.leaguePayload(shortId, state, -1, true)
      ),
      this.fetchOpponentSeasons(shortId)
    ])
    const historicalLp = parseOpponentLeagueInfo(historicalLpRaw)

    const seasonIdSet = new Set<number>(seasonInfo.seasonIds)
    if (seasonInfo.currentSeasonId !== null) seasonIdSet.add(seasonInfo.currentSeasonId)
    const seasonIds = [...seasonIdSet].sort((a, b) => b - a)

    const seasonPeaks: OpponentLeagueCharacter[][] = []
    const failedSeasonIds: number[] = []
    let firstError: unknown = null

    for (let index = 0; index < seasonIds.length; index += HISTORICAL_SEASON_CONCURRENCY) {
      const batch = seasonIds.slice(index, index + HISTORICAL_SEASON_CONCURRENCY)
      const settled = await Promise.allSettled(
        batch.map(async (seasonId) => {
          const data = await this.postBucklerJson(
            HIGHEST_MR_URL,
            state,
            shortId,
            this.leaguePayload(shortId, state, seasonId, false)
          )
          return parseOpponentLeagueInfo(data, { includeUnplayed: true })
        })
      )

      let fatalError: unknown = null
      settled.forEach((result, batchIndex) => {
        const seasonId = batch[batchIndex]
        if (result.status === 'fulfilled') {
          seasonPeaks.push(result.value)
          return
        }
        const reason = result.reason
        if (isFatalBucklerError(reason)) {
          fatalError ??= reason
          return
        }
        firstError ??= reason
        if (seasonId !== undefined) failedSeasonIds.push(seasonId)
      })
      if (fatalError) throw fatalError
      if (index + HISTORICAL_SEASON_CONCURRENCY < seasonIds.length) {
        await sleep(HISTORICAL_SEASON_DELAY_MS)
      }
    }

    if (seasonIds.length > 0 && failedSeasonIds.length === seasonIds.length) {
      const detail = firstError instanceof Error ? firstError.message : String(firstError)
      throw new Error(`历史最高 MR 查询失败：${detail}`)
    }

    return {
      characters: mergeHistoricalLeagueCharacters(historicalLp, seasonPeaks),
      failedSeasonIds
    }
  }

  async fetchOpponentLeagueInfo(
    shortId: string,
    seasonId: number
  ): Promise<OpponentLeagueCharacter[]> {
    if (seasonId === -1) {
      const result = await this.fetchOpponentHistoricalLeagueInfo(shortId)
      return result.characters
    }

    const state = await this.ensureSession()
    const data = await this.postBucklerJson(
      LEAGUE_INFO_URL,
      state,
      shortId,
      this.leaguePayload(shortId, state, seasonId, false)
    )
    return parseOpponentLeagueInfo(data)
  }

  async fetchAllMatches(shortId: string, mode: BattleMode = 'rank'): Promise<MatchFetchResult> {
    const all = new Map<string, Match>()
    const seen = new Set<string>()
    let totalPages: number | null = null
    let legitimateEmpty = false

    for (let page = 1; page <= MAX_BACKFILL_PAGES; page += 1) {
      const result = await this.fetchPage(shortId, page, mode)
      if (result.totalPages !== null && result.totalPages > 0) {
        totalPages = result.totalPages
      }
      if (result.matches.length === 0) {
        if (page === 1 && result.legitimateEmpty) legitimateEmpty = true
        break
      }

      const signature = result.matches
        .map((match) => match.replayId)
        .sort()
        .join('|')
      if (seen.has(signature)) break
      seen.add(signature)

      for (const match of result.matches) all.set(match.replayId, match)
      if (totalPages !== null && page >= totalPages) break
      await sleep(PAGE_DELAY_MS)
    }

    return { matches: [...all.values()], legitimateEmpty: all.size === 0 && legitimateEmpty }
  }

  async close(): Promise<void> {
    // Electron session is process-wide; nothing to release here.
  }
}
