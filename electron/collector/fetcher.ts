import type { BattleMode, CurrentRating, Match } from '../../shared/types'

export interface MatchFetchResult {
  matches: Match[]
  /** 页面结构合法且明确没有对局（如 replay_list 为空数组），不属于数据源异常 */
  legitimateEmpty: boolean
}

export type MatchFetchResponse = Match[] | MatchFetchResult

export interface MatchSource {
  fetchMatches(shortId: string, page?: number, mode?: BattleMode): Promise<MatchFetchResponse>
  fetchAllMatches?(shortId: string, mode?: BattleMode): Promise<MatchFetchResponse>
  fetchCurrentRatings?(shortId: string): Promise<CurrentRating[]>
  getPlayerName?(shortId: string): string | null
}
