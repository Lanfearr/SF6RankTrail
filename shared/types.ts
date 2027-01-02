import type { AppProxyConfig } from './proxySettings'

export type MatchResult = 'win' | 'loss' | 'draw'
export type BattleMode = 'rank' | 'casual' | 'custom' | 'hub' | 'tournament' | 'unknown'
export type RatingKind = 'LP' | 'MR'
export type RatingSource = 'battlelog' | 'snapshot' | 'manual'
export type SyncState = 'idle' | 'syncing' | 'error'
export type ChartMode = 'mini' | 'pro'

export interface Player {
  shortId: string
  cfn: string | null
  displayName: string | null
  isSelf: boolean
  lastSynced: number | null
  createdAt: number
}

export interface RoundResults {
  my: number[]
  opp: number[]
}

export interface Match {
  replayId: string
  shortId: string
  opponentId: string | null
  opponentName: string | null
  myChar: string | null
  oppChar: string | null
  result: MatchResult
  myMr: number | null
  oppMr: number | null
  myLp: number | null
  oppLp: number | null
  playedAt: number
  season: string | null
  createdAt: number
  mode?: BattleMode | null
  roundResults?: RoundResults | null
  myRank?: number | null
  oppRank?: number | null
  favorite?: boolean
}

export interface TagStat {
  tag: string
  count: number
}

export interface RatingPoint {
  id: number
  shortId: string
  character: string | null
  kind: RatingKind
  value: number
  source: RatingSource
  estimated: boolean
  observedAt: number
}

export interface SessionSummary {
  shortId: string
  startedAt: number
  endedAt: number | null
  character: string | null
  matches: number
  wins: number
  losses: number
  ratingDelta: number | null
  lpDelta: number | null
  startRating: number | null
  endRating: number | null
  startLp: number | null
  endLp: number | null
}

export type SessionHistoryEntry = SessionSummary

export interface MatchupStat {
  character: string
  matches: number
  wins: number
  losses: number
  winRate: number
  lastPlayedAt: number
}

export interface RivalStat {
  opponentId: string
  opponentName: string | null
  matches: number
  wins: number
  losses: number
  winRate: number
  lastPlayedAt: number
  lastResult: MatchResult
}

export interface CurrentRating {
  character: string | null
  mr: number | null
  lp: number | null
}

export interface RatingSnapshot {
  kind: RatingKind
  value: number
  character: string | null
  observedAt: number
}

export interface PlayerDashboard {
  player: Player
  latestMr: RatingSnapshot | null
  latestLp: RatingSnapshot | null
  session: SessionSummary | null
}

export interface SyncStatus {
  state: SyncState
  at: number
  message?: string
}

export interface AppSnapshot {
  players: Player[]
  dashboards: PlayerDashboard[]
  sync: SyncStatus
  at: number
}

export interface SyncWarning {
  shortId: string
  message: string
}

export type ServerEvent =
  | { type: 'match:new'; payload: Match }
  | { type: 'rating:update'; payload: RatingPoint }
  | { type: 'session:update'; payload: SessionSummary }
  | { type: 'sync:status'; payload: SyncStatus }
  | { type: 'sync:warning'; payload: SyncWarning }
  | { type: 'snapshot'; payload: AppSnapshot }

export interface LoginResult {
  ok: boolean
  shortId?: string
  message?: string
}

export interface SyncResult {
  shortId: string
  fetched: number
  inserted: number
  fullScan?: boolean
  fullScanError?: string
  oldestFetchedAt?: number
  newestFetchedAt?: number
}

export interface SyncStartResult {
  ok: boolean
  players: number
  message?: string
}

export interface PlayerInput {
  cfn?: string
  shortId?: string
  displayName?: string
}

export interface MatchQuery {
  shortId: string
  limit?: number
  offset?: number
  character?: string | null
  result?: MatchResult | null
  kind?: RatingKind | null
  from?: number
  to?: number
  mode?: BattleMode | null
  favorite?: boolean | null
  tag?: string | null
  opponent?: string | null
  ratingMin?: number | null
  ratingMax?: number | null
}

export interface MatchPage {
  matches: Match[]
  total: number
}

export interface OpponentSeasonCharacter {
  character: string
  matches: number
  wins: number
  losses: number
  mr: number | null
  lp: number | null
  lastPlayedAt: number
}

export interface OpponentSeason {
  key: string
  label: string
  season: string | null
  matches: number
  wins: number
  losses: number
  firstPlayedAt: number
  lastPlayedAt: number
  characters: OpponentSeasonCharacter[]
}

export interface OpponentHistory {
  opponentId: string
  matches: number
  wins: number
  losses: number
  firstPlayedAt: number
  lastPlayedAt: number
  seasons: OpponentSeason[]
}

export interface OpponentDriveGaugeRate {
  driveParry: number
  driveImpact: number
  driveArts: number
  driveRushFromParry: number
  driveRushFromCancel: number
  driveReversal: number
  other: number
}

export interface OpponentTrendStats {
  driveGaugeRate: OpponentDriveGaugeRate
  driveReversalCount: number
  driveParry: {
    success: number
    throwOpponent: number
    receivedThrow: number
    justParry: number
  }
  driveImpact: {
    success: number
    punishCounter: number
    clash: number
    received: number
    receivedPunishCounter: number
    receivedClash: number
  }
  superArtsRate: {
    lv1: number
    lv2: number
    lv3: number
    ca: number
  }
  stun: {
    dealt: number
    received: number
  }
  throw: {
    success: number
    received: number
    tech: number
  }
  corner: {
    opponentTime: number
    selfTime: number
  }
}

export interface OpponentFightTotals {
  rankedMatches: number
  casualMatches: number
  customRoomMatches: number
  battleHubMatches: number
  totalFightPoints: number
  challengeClearCount: number
}

export interface OpponentFightAchievements {
  trend: OpponentTrendStats
  totals: OpponentFightTotals
  rivalAi: {
    highestRank: string | null
    challengeCount: number
  }
}

export interface OpponentSeasonSummary {
  opponentId: string
  currentSeasonId: number | null
  seasonIds: number[]
  achievements: OpponentFightAchievements | null
}

export interface OpponentLeagueCharacter {
  character: string
  mr: number | null
  lp: number | null
}

export interface BattleLogModeEntry {
  replayId: string
  mode: BattleMode
  battleType: number | null
  battleTypeName: string | null
  battleSubType: number | null
  battleSubTypeName: string | null
  inputType: number | null
  inputTypeName: string | null
  roundResults: {
    my: number[]
    opp: number[]
  }
}

export interface PlayDataTimeEntry {
  contentType: number | null
  name: string
  seconds: number
}

export interface PlayDataLeagueCharacter {
  character: string
  isPlayed: boolean
  mr: number | null
  lp: number | null
  leagueRank: number | null
  masterLeague: number | null
  masterRatingRanking: number | null
}

export interface PlayDataPlayPoint {
  character: string
  battleHub: number
  fightingGround: number
  worldTour: number
}

export interface PlayDataWinRate {
  character: string
  battles: number
  wins: number
  winRate: number
}

export interface PlayDataMatchup {
  myCharacter: string
  rivalCharacter: string
  battles: number
  wins: number
  winRate: number
}

export interface PlayerPlayData {
  currentSeasonId: number | null
  seasonIds: number[]
  playTimes: PlayDataTimeEntry[]
  achievements: OpponentFightAchievements | null
  leagueCharacters: PlayDataLeagueCharacter[]
  playPoints: PlayDataPlayPoint[]
  winRates: PlayDataWinRate[]
  matchups: PlayDataMatchup[]
}

export interface OpponentLeagueInfo {
  opponentId: string
  seasonId: number
  characters: OpponentLeagueCharacter[]
  fetchedAt: number
  cached: boolean
  warning?: string | null
}

export interface PlayerPlayDataResult {
  shortId: string
  data: PlayerPlayData
  fetchedAt: number
  cached: boolean
}

export interface CharacterStat {
  character: string
  matches: number
  wins: number
  losses: number
  winRate: number
  currentMr: number | null
  currentLp: number | null
  lastPlayedAt: number | null
}

export interface SeasonStat {
  key: string
  periodKey: string
  label: string
  season: string | null
  character: string | null
  matches: number
  wins: number
  losses: number
  winRate: number
  firstPlayedAt: number
  lastPlayedAt: number
  startMr: number | null
  endMr: number | null
  startLp: number | null
  endLp: number | null
}

export interface ReportFilter {
  shortId: string
  from: number
  to: number
  mode?: BattleMode | null
  character?: string | null
}

export interface StreakSummary {
  kind: 'win' | 'loss' | 'none'
  length: number
}

export interface WinRateReport {
  filter: ReportFilter
  matches: number
  wins: number
  losses: number
  draws: number
  winRate: number
  currentStreak: StreakSummary
  longestWinStreak: number
  longestLossStreak: number
  latestMr: RatingSnapshot | null
  latestLp: RatingSnapshot | null
}

export interface PeriodCharacterDelta {
  character: string | null
  mrDelta: number | null
  lpDelta: number | null
  mrStart: number | null
  mrEnd: number | null
  lpStart: number | null
  lpEnd: number | null
}

export interface PeriodMetrics {
  from: number
  to: number
  matches: number
  wins: number
  losses: number
  draws: number
  winRate: number
  characters: PeriodCharacterDelta[]
}

export interface PeriodReport {
  filter: ReportFilter
  current: PeriodMetrics
  previous: PeriodMetrics
  deltas: {
    matches: number
    winRate: number
  }
}

export type BucketDimension = 'myRank' | 'oppRank' | 'mrDiff' | 'lpDiff'

export interface BucketStat {
  bucket: string
  label: string
  matches: number
  wins: number
  losses: number
  draws: number
  winRate: number
}

export interface CharacterMatrixCell {
  myCharacter: string
  oppCharacter: string
  matches: number
  wins: number
  winRate: number
}

export interface CharacterMatrix {
  myCharacters: string[]
  oppCharacters: string[]
  cells: CharacterMatrixCell[]
}

export type KlineBucket = 'match' | 'day' | 'week'

export interface KlinePoint {
  bucketStart: number
  label: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface KlineSeries {
  filter: ReportFilter
  kind: RatingKind
  character: string
  bucket: KlineBucket
  points: KlinePoint[]
}

export interface Diagnostics {
  shortId: string
  loggedIn: boolean
  counts: {
    players: number
    matches: number
    ratingPoints: number
    sessions: number
  }
  lastSynced: number | null
  latestMatchAt: number | null
  sessionStartedAt: number | null
  recentStatuses: SyncStatus[]
}

export interface ShareImageResult {
  ok: boolean
  message?: string
}

export interface ExportResult {
  ok: boolean
  path?: string
  message?: string
}

export interface ImportSummary {
  matches: number
  ratings: number
  skippedMatches: number
  skippedRatings: number
  favorites?: number
  tags?: number
}

export interface ImportResult extends ExportResult {
  summary?: ImportSummary
}

export interface AutoBackupStatus {
  enabled: boolean
  directory: string
  files: number
  lastPath: string | null
  lastAt: number | null
}

export interface RatingQuery {
  shortId: string
  kind: RatingKind
  from?: number
  to?: number
}

export interface UpdateReleaseInfo {
  version: string
  tag: string
  name: string | null
  notes: string | null
  publishedAt: number | null
  assetName: string | null
  assetSize: number | null
  downloadUrl: string | null
  sha256: string | null
}

export interface UpdateCheckResult {
  currentVersion: string
  latestVersion: string | null
  available: boolean
  release: UpdateReleaseInfo | null
  checkedAt: number
  error: string | null
}

export type UpdatePhase =
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'installing'
  | 'error'

export interface UpdateProgress {
  phase: UpdatePhase
  percent: number
  receivedBytes: number
  totalBytes: number
  message: string
}

export interface UpdateInstallResult {
  ok: boolean
  message?: string
}

export interface ProxyStatus {
  applied: AppProxyConfig
  saved: AppProxyConfig
  restartRequired: boolean
}

export interface NetworkTestResult {
  ok: boolean
  status: number | null
  latencyMs: number | null
  message: string
  testedAt: number
  usedProxy: AppProxyConfig
}

export interface DisplayInfo {
  scaleFactor: number
  workArea: { x: number; y: number; width: number; height: number }
  zoomFactor: number
  zoomMin: number
  zoomMax: number
}

export type MemoryOptimizeReason = 'manual' | 'idle'

export interface MemoryOptimizeResult {
  ok: boolean
  at: number
  reason: MemoryOptimizeReason
  clearedLeagueEntries: number
  clearedPlayDataEntries: number
}

export interface MemoryStatus {
  enabled: boolean
  lastOptimizedAt: number | null
  idleThresholdSeconds: number
  cooldownMinutes: number
}

export interface IpcApi {
  authLogin: (input: PlayerInput) => Promise<LoginResult>
  authStatus: () => Promise<{ loggedIn: boolean; shortId?: string }>
  listPlayers: () => Promise<Player[]>
  addPlayer: (input: PlayerInput) => Promise<Player | null>
  removePlayer: (shortId: string) => Promise<boolean>
  listMatches: (query: MatchQuery) => Promise<Match[]>
  listMatchPage: (query: MatchQuery) => Promise<MatchPage>
  setFavorite: (shortId: string, replayId: string, favorite: boolean) => Promise<boolean>
  listFavoriteIds: (shortId: string) => Promise<string[]>
  matchTags: (shortId: string, replayId: string) => Promise<string[]>
  addMatchTag: (shortId: string, replayId: string, tag: string) => Promise<boolean>
  removeMatchTag: (shortId: string, replayId: string, tag: string) => Promise<boolean>
  tagStats: (shortId: string) => Promise<TagStat[]>
  ratingSeries: (query: RatingQuery) => Promise<RatingPoint[]>
  dashboardList: () => Promise<PlayerDashboard[]>
  characterStats: (shortId: string) => Promise<CharacterStat[]>
  seasonReport: (shortId: string) => Promise<SeasonStat[]>
  winRateReport: (filter: ReportFilter) => Promise<WinRateReport>
  periodReport: (filter: ReportFilter) => Promise<PeriodReport>
  bucketStats: (filter: ReportFilter, dimension: BucketDimension) => Promise<BucketStat[]>
  characterMatrix: (filter: ReportFilter) => Promise<CharacterMatrix>
  klineSeries: (
    filter: ReportFilter,
    kind: RatingKind,
    character: string,
    bucket: KlineBucket
  ) => Promise<KlineSeries>
  sessionHistory: (
    shortId: string,
    limit?: number,
    character?: string | null
  ) => Promise<SessionHistoryEntry[]>
  matchupStats: (shortId: string, mode?: BattleMode | null) => Promise<MatchupStat[]>
  rivalStats: (
    shortId: string,
    limit?: number,
    mode?: BattleMode | null
  ) => Promise<RivalStat[]>
  opponentHistory: (shortId: string, opponentId: string) => Promise<OpponentHistory>
  opponentSeasons: (opponentId: string) => Promise<OpponentSeasonSummary>
  opponentLeagueInfo: (
    opponentId: string,
    seasonId: number,
    force?: boolean
  ) => Promise<OpponentLeagueInfo>
  playData: (shortId: string, force?: boolean) => Promise<PlayerPlayDataResult>
  openBucklerProfile: (shortId: string) => Promise<void>
  diagnostics: (shortId: string) => Promise<Diagnostics>
  refreshSession: (shortId: string) => Promise<SessionSummary | null>
  rescanHistory: (shortId: string) => Promise<SyncResult>
  syncStart: () => Promise<SyncStartResult>
  syncStop: () => Promise<void>
  syncStatus: () => Promise<SyncStatus>
  getVersion: () => Promise<string>
  checkForUpdates: (force?: boolean) => Promise<UpdateCheckResult>
  getUpdateState: () => Promise<UpdateCheckResult | null>
  downloadAndInstallUpdate: () => Promise<UpdateInstallResult>
  onUpdateProgress: (listener: (progress: UpdateProgress) => void) => () => void
  onUpdateAvailable: (listener: (result: UpdateCheckResult) => void) => () => void
  getSetting: (key: string) => Promise<string | null>
  setSetting: (key: string, value: string) => Promise<void>
  previewAntiTilt: () => Promise<void>
  exportMatchesCsv: (shortId: string) => Promise<ExportResult>
  exportDataJson: (shortId: string) => Promise<ExportResult>
  importDataJson: () => Promise<ImportResult>
  backupDatabase: () => Promise<ExportResult>
  runAutoBackup: () => Promise<ExportResult>
  autoBackupStatus: () => Promise<AutoBackupStatus>
  openChart: () => void
  openMatchDetail: (match: Match) => void
  onMatchOpen: (listener: (match: Match) => void) => () => void
  closeChart: () => void
  chartSetMode: (mode: ChartMode) => void
  chartSetAlwaysOnTop: (value: boolean) => void
  chartSetOpacity: (value: number) => void
  chartApplySizePreset: (preset: string) => void
  copyImageToClipboard: (png: Uint8Array) => Promise<ShareImageResult>
  saveShareImage: (png: Uint8Array, defaultName?: string) => Promise<ExportResult>
  networkStatus: () => Promise<ProxyStatus>
  testNetwork: () => Promise<NetworkTestResult>
  relaunchApp: () => void
  openSettingsWindow: () => void
  closeSettingsWindow: () => void
  getUiZoom: () => Promise<number>
  adjustUiZoom: (delta: number) => Promise<number>
  setUiZoom: (factor: number) => Promise<number>
  getDisplayInfo: () => Promise<DisplayInfo>
  onUiZoomChanged: (listener: (factor: number) => void) => () => void
  optimizeMemory: () => Promise<MemoryOptimizeResult>
  memoryStatus: () => Promise<MemoryStatus>
  onMemoryOptimized: (listener: (result: MemoryOptimizeResult) => void) => () => void
  getActivePlayer: () => Promise<string | null>
  setActivePlayer: (shortId: string) => Promise<void>
  onActivePlayerChanged: (listener: (shortId: string | null) => void) => () => void
  onChartModeChanged: (listener: (mode: ChartMode) => void) => () => void
  onChartAlwaysOnTopChanged: (listener: (value: boolean) => void) => () => void
}
