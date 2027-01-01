import assert from 'node:assert'
import {
  battleModeFromType,
  parseBattleLog,
  parseBattleLogModeEntries,
  parsePlayData
} from '../electron/collector/parser'

// Sanitized Stage 0 discovery fixtures (field names/shapes only; no real player data)
const battleLogFixture = {
  props: {
    pageProps: {
      replay_list: [
        {
          replay_id: 'RANK-1',
          replay_battle_type: 1,
          replay_battle_type_name: 'Ranked Match',
          replay_battle_sub_type: 1,
          replay_battle_sub_type_name: 'none',
          uploaded_at: 1798817928,
          player1_info: {
            player: { short_id: 'SELF', fighter_id: 'Me' },
            playing_character_name: 'Terry',
            character_name: 'Terry',
            battle_input_type: 0,
            battle_input_type_name: 'Classic',
            league_point: 22510,
            league_rank: 33,
            master_rating: 0,
            round_results: [1, 0, 7]
          },
          player2_info: {
            player: { short_id: 'OTHER', fighter_id: 'Opp' },
            playing_character_name: 'Ken',
            character_name: 'Ken',
            battle_input_type: 1,
            battle_input_type_name: 'Modern',
            league_point: 22393,
            league_rank: 33,
            master_rating: 0,
            round_results: [0, 1, 0]
          }
        },
        {
          replay_id: 'CASUAL-1',
          replay_battle_type: 2,
          replay_battle_type_name: 'Casual Match',
          replay_battle_sub_type: 1,
          replay_battle_sub_type_name: 'none',
          uploaded_at: 1797843942,
          player1_info: {
            player: { short_id: 'OTHER' },
            playing_character_name: 'Cammy',
            battle_input_type: 1,
            battle_input_type_name: 'Modern',
            round_results: [1, 6]
          },
          player2_info: {
            player: { short_id: 'SELF' },
            playing_character_name: 'Ryu',
            battle_input_type: 0,
            battle_input_type_name: 'Classic',
            round_results: [0, 0]
          }
        },
        {
          replay_id: 'CUSTOM-1',
          replay_battle_type: 4,
          replay_battle_type_name: 'Custom Room',
          replay_battle_sub_type: 1,
          uploaded_at: 1797627772,
          player1_info: {
            player: { short_id: 'SELF' },
            playing_character_name: 'Cammy',
            round_results: [0, 0]
          },
          player2_info: {
            player: { short_id: 'OTHER' },
            playing_character_name: 'Sagat',
            round_results: [6, 1]
          }
        }
      ]
    }
  }
}

const playFixture = {
  props: {
    pageProps: {
      play: {
        base_info: {
          content_play_time_list: [
            { content_type: 2, play_time: 995350, content_type_name: 'Ranked Matches' },
            { content_type: 8, play_time: 594061, content_type_name: 'Practice' }
          ]
        },
        battle_stats: {
          rank_match_play_count: 7149,
          casual_match_play_count: 131,
          custom_room_match_play_count: 487,
          battle_hub_match_play_count: 18,
          drive_impact: 12.5,
          rival_ai_highest_league_rank_txt: 'Diamond'
        },
        character_league_infos: [
          {
            character_name: 'Cammy',
            is_played: true,
            league_info: {
              league_point: 43870,
              league_rank: 36,
              master_league: 36,
              master_rating: 1208,
              master_rating_ranking: 708636
            }
          },
          {
            character_name: 'Ken',
            is_played: false,
            league_info: {
              league_point: -1,
              league_rank: 39,
              master_league: 0,
              master_rating: 0,
              master_rating_ranking: 0
            }
          }
        ],
        character_play_point_infos: [
          {
            character_name: 'Cammy',
            play_point: { battle_hub: 1, fighting_ground: 82, world_tour: 180 }
          }
        ],
        character_win_rates: [
          { character_name: 'Cammy', battle_count: 1732, win_count: 692 },
          { character_name: 'Any', battle_count: 2960, win_count: 1213 },
          { character_name: 'Lily', battle_count: 0, win_count: 0 }
        ],
        character_win_rates_by_rival_character: [
          {
            character_name: 'Cammy',
            rival_character_win_rates: [
              { rival_character_name: 'Ryu', battle_count: 161, win_count: 64 },
              { rival_character_name: 'Luke', battle_count: 0, win_count: 0 }
            ]
          }
        ],
        current_season_id: 14,
        season_ids: [14, 13, 0]
      }
    }
  }
}

const run = (): void => {
  // Battlelog mode mapping
  assert.equal(battleModeFromType(1, 'Ranked Match'), 'rank')
  assert.equal(battleModeFromType(2, 'Casual Match'), 'casual')
  assert.equal(battleModeFromType(4, 'Custom Room'), 'custom')
  assert.equal(battleModeFromType(99, 'Battle Hub'), 'hub')
  assert.equal(battleModeFromType(99, 'Tournament'), 'tournament')
  assert.equal(battleModeFromType(99, 'Unknown'), 'unknown')
  assert.equal(battleModeFromType(null, null), 'unknown')

  const entries = parseBattleLogModeEntries(battleLogFixture, 'SELF')
  assert.equal(entries.length, 3)
  assert.deepEqual(
    entries.map((entry) => entry.mode),
    ['rank', 'casual', 'custom']
  )
  assert.equal(entries[0]?.battleType, 1)
  assert.equal(entries[0]?.battleTypeName, 'Ranked Match')
  assert.equal(entries[0]?.inputTypeName, 'Classic')
  assert.deepEqual(entries[0]?.roundResults, { my: [1, 0, 7], opp: [0, 1, 0] })

  // Owner on player 2 side: my/opp round results must be swapped
  assert.deepEqual(entries[1]?.roundResults, { my: [0, 0], opp: [1, 6] })
  assert.equal(entries[1]?.inputType, 0)
  assert.equal(entries[2]?.battleSubTypeName, null)

  // Existing match outcome parsing still works with raw non-binary round codes
  const matches = parseBattleLog(battleLogFixture, 'SELF')
  assert.equal(matches.length, 3)
  const byId = new Map(matches.map((match) => [match.replayId, match]))
  assert.equal(byId.get('RANK-1')?.result, 'win')
  assert.equal(byId.get('CASUAL-1')?.result, 'loss')
  assert.equal(byId.get('CUSTOM-1')?.result, 'loss')
  assert.equal(byId.get('RANK-1')?.myMr, 0)
  assert.equal(byId.get('RANK-1')?.myLp, 22510)

  // Play Data parsing
  const playData = parsePlayData(playFixture)
  assert.equal(playData.currentSeasonId, 14)
  assert.deepEqual(playData.seasonIds, [14, 13, 0])
  assert.equal(playData.achievements?.totals.rankedMatches, 7149)
  assert.equal(playData.achievements?.totals.battleHubMatches, 18)
  assert.equal(playData.achievements?.trend.driveImpact.success, 12.5)
  assert.equal(playData.achievements?.rivalAi.highestRank, 'Diamond')
  assert.deepEqual(playData.playTimes, [
    { contentType: 2, name: 'Ranked Matches', seconds: 995350 },
    { contentType: 8, name: 'Practice', seconds: 594061 }
  ])
  assert.deepEqual(playData.leagueCharacters, [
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
  ])
  assert.deepEqual(playData.playPoints, [
    { character: 'Cammy', battleHub: 1, fightingGround: 82, worldTour: 180 }
  ])
  assert.equal(playData.winRates.length, 3)
  assert.equal(playData.winRates[0]?.character, 'Cammy')
  assert.equal(playData.winRates[0]?.battles, 1732)
  assert.equal(playData.winRates[0]?.wins, 692)
  assert.ok(Math.abs((playData.winRates[0]?.winRate ?? 0) - 692 / 1732) < 1e-9)
  assert.equal(playData.winRates[1]?.character, 'Any')
  assert.equal(playData.winRates[2]?.winRate, 0)
  assert.deepEqual(playData.matchups, [
    {
      myCharacter: 'Cammy',
      rivalCharacter: 'Ryu',
      battles: 161,
      wins: 64,
      winRate: 64 / 161
    }
  ])

  // Empty / malformed payloads are tolerated
  const empty = parsePlayData(null)
  assert.deepEqual(empty.playTimes, [])
  assert.deepEqual(empty.leagueCharacters, [])
  assert.deepEqual(empty.matchups, [])
  assert.deepEqual(parseBattleLogModeEntries({ props: { pageProps: {} } }, 'SELF'), [])

  console.log('[discovery-selftest] OK')
}

run()
