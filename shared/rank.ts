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

const LP_TIERS: ReadonlyArray<{ name: string; min: number; step: number }> = [
  { name: 'Diamond', min: 19000, step: 1200 },
  { name: 'Platinum', min: 13000, step: 1200 },
  { name: 'Gold', min: 9000, step: 800 },
  { name: 'Silver', min: 5000, step: 800 },
  { name: 'Bronze', min: 3000, step: 400 },
  { name: 'Iron', min: 1000, step: 400 },
  { name: 'Rookie', min: 0, step: 200 }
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

export function rankNameFromLp(
  lp: number | null | undefined,
  mr?: number | null
): string | null {
  if (lp === null || lp === undefined || !Number.isFinite(lp) || lp < 0) return null
  if (lp >= 25000) return masterTier(mr).name
  for (const tier of LP_TIERS) {
    if (lp >= tier.min) {
      const division = Math.min(5, Math.floor((lp - tier.min) / tier.step) + 1)
      return `${tier.name} ${division}`
    }
  }
  return null
}

export function resolveRankName(input: RankNameInput): string | null {
  const fromRank = rankNameFromLeagueRank(input.leagueRank ?? null, input.mr ?? null)
  if (fromRank) return fromRank
  return rankNameFromLp(input.lp ?? null, input.mr ?? null)
}

export function rankBucketKey(rank: number | null, mr?: number | null): string {
  if (rank === null) return 'unknown'
  if (rank >= 1 && rank <= 35) return `rank:${rank}`
  if (rank === 36) return `rank:36:${masterTier(mr).slug}`
  if (rank === UNRANKED_LEAGUE_RANK) return 'unranked'
  return `rank:${rank}`
}

export function rankSortOrder(rank: number | null, mr?: number | null): number {
  if (rank === null) return 999
  if (rank >= 1 && rank <= 35) return rank
  if (rank === 36) return 36 + masterTier(mr).order / 10
  if (rank === UNRANKED_LEAGUE_RANK) return 998
  return 997
}
