export const UNRANKED_LEAGUE_RANK = 39

const LEAGUE_TIERS = [
  'Rookie',
  'Iron',
  'Bronze',
  'Silver',
  'Gold',
  'Platinum',
  'Diamond'
] as const

const LP_TIERS: ReadonlyArray<{ startRank: number; min: number; step: number }> = [
  { startRank: 31, min: 19000, step: 1200 },
  { startRank: 26, min: 13000, step: 1200 },
  { startRank: 21, min: 9000, step: 800 },
  { startRank: 16, min: 5000, step: 800 },
  { startRank: 11, min: 3000, step: 400 },
  { startRank: 6, min: 1000, step: 400 },
  { startRank: 1, min: 0, step: 200 }
]

export interface RankMasterTier {
  name: 'Master' | 'High Master' | 'Grand Master' | 'Ultimate Master'
  slug: 'master' | 'high-master' | 'grand-master' | 'ultimate-master'
  order: number
}

export interface RankNameInput {
  leagueRank?: number | null
  mr?: number | null
  lp?: number | null
}

export interface RankBucket {
  key: string
  label: string
  order: number
}

interface RankState {
  rank: number | null
  unranked: boolean
}

const masterTier = (mr: number | null | undefined): RankMasterTier => {
  if (mr !== null && mr !== undefined && Number.isFinite(mr)) {
    if (mr >= 1800) {
      return { name: 'Ultimate Master', slug: 'ultimate-master', order: 3 }
    }
    if (mr >= 1700) {
      return { name: 'Grand Master', slug: 'grand-master', order: 2 }
    }
    if (mr >= 1600) {
      return { name: 'High Master', slug: 'high-master', order: 1 }
    }
  }
  return { name: 'Master', slug: 'master', order: 0 }
}

export function masterTierInfo(mr: number | null | undefined): RankMasterTier {
  return masterTier(mr)
}

export function rankNameFromLeagueRank(
  rank: number | null | undefined,
  mr?: number | null
): string | null {
  if (rank === null || rank === undefined || !Number.isInteger(rank)) return null
  if (rank >= 1 && rank <= 35) {
    const tier = LEAGUE_TIERS[Math.floor((rank - 1) / 5)]
    const division = ((rank - 1) % 5) + 1
    return tier ? `${tier} ${division}` : null
  }
  if (rank === 36) return masterTier(mr).name
  return null
}

export function leagueRankFromLp(lp: number | null | undefined): number | null {
  if (lp === null || lp === undefined || !Number.isFinite(lp) || lp < 0) return null
  if (lp >= 25000) return 36
  for (const tier of LP_TIERS) {
    if (lp >= tier.min) {
      const division = Math.min(5, Math.floor((lp - tier.min) / tier.step) + 1)
      return tier.startRank + division - 1
    }
  }
  return null
}

export function rankNameFromLp(
  lp: number | null | undefined,
  mr?: number | null
): string | null {
  return rankNameFromLeagueRank(leagueRankFromLp(lp), mr)
}

function resolveRankState(input: RankNameInput): RankState {
  const rawRank = input.leagueRank ?? null
  if (rawRank !== null && Number.isInteger(rawRank) && rawRank >= 1 && rawRank <= 36) {
    return { rank: rawRank, unranked: false }
  }

  const mr = input.mr ?? null
  if (mr !== null && Number.isFinite(mr) && mr > 0) {
    return { rank: 36, unranked: false }
  }

  const lpRank = leagueRankFromLp(input.lp ?? null)
  if (lpRank !== null) return { rank: lpRank, unranked: false }

  if (rawRank === UNRANKED_LEAGUE_RANK || input.lp === -1) {
    return { rank: null, unranked: true }
  }
  return { rank: null, unranked: false }
}

export function resolveRankName(input: RankNameInput): string | null {
  const state = resolveRankState(input)
  if (state.rank === null) return null
  return rankNameFromLeagueRank(state.rank, input.mr ?? null)
}

export function rankBucket(input: RankNameInput): RankBucket {
  const state = resolveRankState(input)
  if (state.rank !== null) {
    const name =
      rankNameFromLeagueRank(state.rank, input.mr ?? null) ?? `未知段位 #${state.rank}`
    if (state.rank === 36) {
      const tier = masterTier(input.mr)
      return {
        key: `rank:36:${tier.slug}`,
        label: name,
        order: 36 + tier.order / 10
      }
    }
    return { key: `rank:${state.rank}`, label: name, order: state.rank }
  }
  if (state.unranked) return { key: 'unranked', label: '未定级', order: 998 }
  return { key: 'unknown', label: '未知段位', order: 999 }
}
