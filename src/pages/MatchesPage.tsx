import { useEffect, useMemo, useState } from 'react'
import type {
  BattleMode,
  CharacterStat,
  Match,
  MatchResult,
  RatingKind,
  RatingPoint,
  TagStat
} from '@shared/types'
import { CharacterIcon } from '../components/CharacterIcon'
import { MatchContextMenu } from '../components/MatchContextMenu'
import { EmptyState, LoadingBlock, PageHeader } from '../components/Page'
import { ShareCardModal } from '../components/ShareCardModal'
import { formatDelta } from '../lib/format'
import { MODE_OPTIONS, modeShortLabel } from '../lib/modes'
import { buildRatingDeltas } from '../lib/ratings'
import { buildMatchShareCard, type ShareCardModel } from '../lib/shareCard'
import { useAppStore } from '../store/useAppStore'

const PAGE_SIZE = 20

interface Props {
  shortId: string | null
  onSelectMatch: (match: Match) => void
  onOpenOpponent?: (opponentId: string, opponentName: string | null) => void
  initialTag?: string | null
  onTagConsumed?: () => void
}

export function MatchesPage({ shortId, onSelectMatch, onOpenOpponent, initialTag, onTagConsumed }: Props) {
  const lastEvent = useAppStore((state) => state.lastEvent)
  const players = useAppStore((state) => state.players)
  const [kind, setKind] = useState<RatingKind>('MR')
  const [result, setResult] = useState<MatchResult | 'all'>('all')
  const [character, setCharacter] = useState('all')
  const [mode, setMode] = useState<BattleMode | 'all'>('all')
  const [favoriteOnly, setFavoriteOnly] = useState(false)
  const [tag, setTag] = useState('all')
  const [opponent, setOpponent] = useState('')
  const [ratingMin, setRatingMin] = useState('')
  const [ratingMax, setRatingMax] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<Match[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [characters, setCharacters] = useState<CharacterStat[]>([])
  const [series, setSeries] = useState<RatingPoint[]>([])
  const [tagStats, setTagStats] = useState<TagStat[]>([])
  const [refreshTick, setRefreshTick] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const [syncMessage, setSyncMessage] = useState('')
  const [contextMenu, setContextMenu] = useState<{ match: Match; x: number; y: number } | null>(
    null
  )
  const [shareModel, setShareModel] = useState<ShareCardModel | null>(null)

  useEffect(() => {
    if (initialTag) {
      setTag(initialTag)
      onTagConsumed?.()
    }
  }, [initialTag, onTagConsumed])

  const selfName = useMemo(() => {
    const player = players.find((entry) => entry.shortId === shortId)
    return player?.displayName ?? player?.cfn ?? shortId ?? ''
  }, [players, shortId])

  useEffect(() => {
    if (!shortId) {
      setCharacters([])
      return
    }
    void window.api.characterStats(shortId).then(setCharacters)
  }, [shortId, lastEvent])

  useEffect(() => {
    if (!shortId) {
      setTagStats([])
      return
    }
    void window.api.tagStats(shortId).then(setTagStats)
  }, [shortId, lastEvent, refreshTick])

  useEffect(() => {
    if (!shortId) {
      setSeries([])
      return
    }
    void window.api.ratingSeries({ shortId, kind }).then(setSeries)
  }, [shortId, kind, lastEvent])

  useEffect(() => {
    setKind('MR')
    setResult('all')
    setCharacter('all')
    setMode('all')
    setFavoriteOnly(false)
    setTag('all')
    setOpponent('')
    setRatingMin('')
    setRatingMax('')
    setFromDate('')
    setToDate('')
    setSyncMessage('')
    setPage(0)
  }, [shortId])

  useEffect(() => {
    if (initialTag) {
      setTag(initialTag)
      onTagConsumed?.()
    }
  }, [initialTag, onTagConsumed])

  useEffect(() => {
    setPage(0)
  }, [
    shortId,
    kind,
    result,
    character,
    mode,
    favoriteOnly,
    tag,
    opponent,
    ratingMin,
    ratingMax,
    fromDate,
    toDate
  ])

  useEffect(() => {
    if (!shortId) {
      setRows([])
      setTotal(0)
      return
    }
    let cancelled = false
    setLoading(true)
    const from = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : undefined
    const to = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : undefined
    const parsedMin = ratingMin.trim() === '' ? null : Number(ratingMin)
    const parsedMax = ratingMax.trim() === '' ? null : Number(ratingMax)
    void window.api
      .listMatchPage({
        shortId,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
        kind,
        result: result === 'all' ? null : result,
        character: character === 'all' ? null : character,
        mode: mode === 'all' ? null : mode,
        favorite: favoriteOnly ? true : null,
        tag: tag === 'all' ? null : tag,
        opponent: opponent.trim() || null,
        ratingMin: parsedMin !== null && Number.isFinite(parsedMin) ? parsedMin : null,
        ratingMax: parsedMax !== null && Number.isFinite(parsedMax) ? parsedMax : null,
        from,
        to
      })
      .then((response) => {
        if (cancelled) return
        setRows(response.matches)
        setTotal(response.total)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [
    shortId,
    kind,
    result,
    character,
    mode,
    favoriteOnly,
    tag,
    opponent,
    ratingMin,
    ratingMax,
    fromDate,
    toDate,
    page,
    lastEvent,
    refreshTick
  ])

  const deltas = useMemo(() => buildRatingDeltas(series), [series])
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const clearFilters = (): void => {
    setResult('all')
    setCharacter('all')
    setMode('all')
    setFavoriteOnly(false)
    setTag('all')
    setOpponent('')
    setRatingMin('')
    setRatingMax('')
    setFromDate('')
    setToDate('')
  }

  const runManualSync = async (): Promise<void> => {
    if (!shortId || syncing) return
    setSyncing(true)
    setSyncMessage('正在同步…')
    try {
      const result = await window.api.rescanHistory(shortId)
      setSyncMessage(
        result.fullScanError
          ? `同步完成（部分失败：${result.fullScanError}），新增 ${result.inserted} 场`
          : `同步完成：抓取 ${result.fetched} 场，新增 ${result.inserted} 场`
      )
      setRefreshTick((value) => value + 1)
    } catch (error) {
      setSyncMessage(`同步失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="page">
      <PageHeader
        title="对战记录"
        subtitle={
          syncMessage
            ? `${total} 场符合当前筛选 · 第 ${page + 1} / ${totalPages} 页 · ${syncMessage}`
            : `${total} 场符合当前筛选 · 第 ${page + 1} / ${totalPages} 页`
        }
        actions={
          <button
            className="btn primary"
            disabled={!shortId || syncing}
            onClick={() => void runManualSync()}
          >
            {syncing ? '同步中…' : '手动同步'}
          </button>
        }
      />

      <div className="filter-bar">
        <div className="pills">
          {(['MR', 'LP'] as const).map((value) => (
            <button
              key={value}
              className={kind === value ? 'pill active' : 'pill'}
              onClick={() => setKind(value)}
            >
              {value}
            </button>
          ))}
        </div>
        <select
          className="select"
          value={result}
          onChange={(event) => setResult(event.target.value as MatchResult | 'all')}
        >
          <option value="all">全部结果</option>
          <option value="win">胜利</option>
          <option value="loss">失败</option>
          <option value="draw">平局</option>
        </select>
        <select
          className="select"
          value={character}
          onChange={(event) => setCharacter(event.target.value)}
        >
          <option value="all">全部角色</option>
          {characters.map((entry) => (
            <option key={entry.character} value={entry.character}>
              {entry.character}
            </option>
          ))}
        </select>
        <select
          className="select"
          value={mode}
          onChange={(event) => setMode(event.target.value as BattleMode | 'all')}
        >
          <option value="all">全部模式</option>
          {MODE_OPTIONS.map((entry) => (
            <option key={entry.value} value={entry.value}>
              {entry.label}
            </option>
          ))}
        </select>
        <select className="select" value={tag} onChange={(event) => setTag(event.target.value)}>
          <option value="all">全部标签</option>
          {tagStats.map((entry) => (
            <option key={entry.tag} value={entry.tag}>
              {entry.tag} ({entry.count})
            </option>
          ))}
        </select>
        <input
          className="input compact"
          placeholder="对手 CFN / 名称"
          value={opponent}
          onChange={(event) => setOpponent(event.target.value)}
        />
        <input
          className="input compact"
          style={{ width: 92 }}
          placeholder="最低分"
          value={ratingMin}
          onChange={(event) => setRatingMin(event.target.value.replace(/[^\d-]/g, ''))}
        />
        <input
          className="input compact"
          style={{ width: 92 }}
          placeholder="最高分"
          value={ratingMax}
          onChange={(event) => setRatingMax(event.target.value.replace(/[^\d-]/g, ''))}
        />
        <label className="date-field">
          <span>从</span>
          <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
        </label>
        <label className="date-field">
          <span>到</span>
          <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
        </label>
        <button
          className={favoriteOnly ? 'pill active' : 'pill'}
          onClick={() => setFavoriteOnly((value) => !value)}
        >
          ★ 只看收藏
        </button>
        <button className="btn" onClick={clearFilters}>
          清除筛选
        </button>
      </div>

      {!shortId ? (
        <EmptyState title="尚未选择账号" detail="请先登录或在设置中添加账号。" />
      ) : loading ? (
        <LoadingBlock />
      ) : rows.length === 0 ? (
        <EmptyState title="没有符合条件的对局" detail="调整筛选条件后再试。" />
      ) : (
        <>
          <div className="match-table">
            <div className="match-table-head">
              <span>时间</span>
              <span>结果</span>
              <span>对局 / 模式</span>
              <span>赛前 {kind}</span>
              <span>变化</span>
              <span>对手 {kind}</span>
            </div>
            {rows.map((match) => {
              const rating = kind === 'MR' ? match.myMr : match.myLp
              const delta = deltas.get(match.playedAt) ?? null
              const mode = match.mode ?? 'rank'
              return (
                <button
                  type="button"
                  className="match-table-row"
                  key={match.replayId}
                  onClick={() => onSelectMatch(match)}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    const x = Math.min(event.clientX, window.innerWidth - 280)
                    const y = Math.min(event.clientY, window.innerHeight - 320)
                    setContextMenu({ match, x, y })
                  }}
                >
                  <span className="muted">
                    {new Date(match.playedAt).toLocaleString()}
                    {match.favorite && <span className="favorite-star"> ★</span>}
                  </span>
                  <span className={`result ${match.result}`}>
                    {match.result === 'win' ? '胜' : match.result === 'loss' ? '负' : '平'}
                  </span>
                  <span className="match-pair">
                    <CharacterIcon name={match.oppChar} result={match.result} />
                    <span className="match-pair-lines">
                      <span>
                        {match.myChar ?? '?'}
                        {selfName ? ` · ${selfName}` : ''}
                      </span>
                      <span className="muted">
                        vs {match.oppChar ?? '?'}
                        {match.opponentName ? ` · ${match.opponentName}` : ''}
                      </span>
                    </span>
                    <span className="mode-badge">{modeShortLabel(mode)}</span>
                  </span>
                  <strong>{rating?.toLocaleString() ?? '—'}</strong>
                  <span
                    className={
                      delta === null
                        ? 'muted'
                        : delta > 0
                          ? 'delta up'
                          : delta < 0
                            ? 'delta down'
                            : 'delta'
                    }
                  >
                    {delta === null ? '—' : formatDelta(delta)}
                  </span>
                  <span>
                    {(kind === 'MR' ? match.oppMr : match.oppLp)?.toLocaleString() ?? '—'}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="pagination">
            <button className="btn" disabled={page <= 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>
              上一页
            </button>
            <span className="muted">
              {page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} / {total}
            </span>
            <button
              className="btn"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((value) => value + 1)}
            >
              下一页
            </button>
          </div>
        </>
      )}

      {contextMenu && shortId && (
        <MatchContextMenu
          shortId={shortId}
          match={contextMenu.match}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onToggleFavorite={(match, favorite) => {
            void window.api
              .setFavorite(match.shortId, match.replayId, favorite)
              .then(() => setRefreshTick((value) => value + 1))
          }}
          onShare={(match) =>
            setShareModel(
              buildMatchShareCard(match, {
                myPlayer: selfName,
                kind,
                delta: deltas.get(match.playedAt) ?? null
              })
            )
          }
          onOpenOpponent={onOpenOpponent}
          onTagChanged={() => setRefreshTick((value) => value + 1)}
        />
      )}

      {shareModel && <ShareCardModal model={shareModel} onClose={() => setShareModel(null)} />}
    </div>
  )
}
