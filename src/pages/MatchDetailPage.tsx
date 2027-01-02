import { useEffect, useMemo, useState } from 'react'
import type { Match, RatingKind, RatingPoint, TagStat } from '@shared/types'
import { CharacterIcon } from '../components/CharacterIcon'
import { OpponentInfoCard } from '../components/OpponentInfoCard'
import { EmptyState, LoadingBlock, PageHeader } from '../components/Page'
import { ReviewTagMenu } from '../components/ReviewTagMenu'
import { ShareCardModal } from '../components/ShareCardModal'
import { formatDelta } from '../lib/format'
import { modeLabel } from '../lib/modes'
import { buildRatingDeltas, ratingKindForMatch } from '../lib/ratings'
import { formatRawRoundResults, formatRoundResults } from '../lib/roundResults'
import { buildMatchShareCard, type ShareCardModel } from '../lib/shareCard'
import { useAppStore } from '../store/useAppStore'

interface Props {
  shortId: string | null
  selectedMatch: Match | null
  onOpenTag?: (tag: string) => void
  onOpenOpponent?: (opponentId: string, opponentName: string | null) => void
}

export function MatchDetailPage({ shortId, selectedMatch, onOpenTag, onOpenOpponent }: Props) {
  const [matches, setMatches] = useState<Match[]>([])
  const [series, setSeries] = useState<Record<RatingKind, RatingPoint[]>>({ MR: [], LP: [] })
  const [replayId, setReplayId] = useState(selectedMatch?.replayId ?? '')
  const [loading, setLoading] = useState(false)
  const [favorite, setFavorite] = useState(false)
  const [tagStats, setTagStats] = useState<TagStat[]>([])
  const [annotationTick, setAnnotationTick] = useState(0)
  const [shareModel, setShareModel] = useState<ShareCardModel | null>(null)
  const players = useAppStore((state) => state.players)

  useEffect(() => {
    if (selectedMatch) setReplayId(selectedMatch.replayId)
  }, [selectedMatch])

  useEffect(() => {
    if (!shortId) {
      setMatches([])
      setSeries({ MR: [], LP: [] })
      return
    }
    let cancelled = false
    setLoading(true)
    void Promise.all([
      window.api.listMatches({ shortId, limit: 200 }),
      window.api.ratingSeries({ shortId, kind: 'MR' }),
      window.api.ratingSeries({ shortId, kind: 'LP' })
    ])
      .then(([recent, mr, lp]) => {
        if (cancelled) return
        setMatches(recent)
        setSeries({ MR: mr, LP: lp })
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [shortId])

  const options = useMemo(() => {
    if (!selectedMatch || matches.some((match) => match.replayId === selectedMatch.replayId)) {
      return matches
    }
    return [selectedMatch, ...matches]
  }, [matches, selectedMatch])

  const current =
    options.find((match) => match.replayId === replayId) ??
    selectedMatch ??
    options[0] ??
    null

  useEffect(() => {
    if (!shortId) {
      setTagStats([])
      return
    }
    let cancelled = false
    void window.api.tagStats(shortId).then((stats) => {
      if (!cancelled) setTagStats(stats)
    })
    return () => {
      cancelled = true
    }
  }, [shortId, annotationTick])

  useEffect(() => {
    setFavorite(current?.favorite === true)
  }, [current?.replayId, current?.favorite])

  const kind: RatingKind = ratingKindForMatch(current)
  const deltas = useMemo(() => buildRatingDeltas(series[kind]), [series, kind])
  const delta = current ? (deltas.get(current.playedAt) ?? null) : null
  const rating = current ? (kind === 'MR' ? current.myMr : current.myLp) : null
  const opponentRating = current
    ? kind === 'MR'
      ? current.oppMr
      : current.oppLp
    : null
  const rawRounds = current ? formatRawRoundResults(current.roundResults) : ''
  const topTags = tagStats.slice(0, 5)
  const myPlayerName = useMemo(() => {
    const player = players.find((entry) => entry.shortId === (current?.shortId ?? shortId))
    return player?.displayName ?? player?.cfn ?? current?.shortId ?? shortId ?? ''
  }, [current?.shortId, players, shortId])

  const toggleFavorite = async (): Promise<void> => {
    if (!current) return
    const next = await window.api.setFavorite(current.shortId, current.replayId, !favorite)
    setFavorite(next)
    setAnnotationTick((value) => value + 1)
  }

  return (
    <div className="page">
      <PageHeader
        title="对战详情"
        subtitle={current ? new Date(current.playedAt).toLocaleString() : '选择一场对局查看详情'}
        actions={
          <div className="button-row">
            {current && (
              <button className={favorite ? 'btn primary' : 'btn'} onClick={() => void toggleFavorite()}>
                {favorite ? '★ 已收藏' : '☆ 收藏'}
              </button>
            )}
            {current && (
              <button
                className="btn"
                type="button"
                onClick={() =>
                  setShareModel(
                    buildMatchShareCard(current, {
                      myPlayer: myPlayerName,
                      kind,
                      delta
                    })
                  )
                }
              >
                分享图片
              </button>
            )}
            <select
              className="select wide"
              value={current?.replayId ?? ''}
              onChange={(event) => setReplayId(event.target.value)}
              disabled={options.length === 0}
            >
              {options.length === 0 && <option value="">暂无对局</option>}
              {options.map((match) => (
                <option key={match.replayId} value={match.replayId}>
                  {new Date(match.playedAt).toLocaleString()} · {match.myChar ?? '?'} vs {match.oppChar ?? '?'}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {!shortId ? (
        <EmptyState title="尚未选择账号" detail="请先登录或在设置中添加账号。" />
      ) : loading ? (
        <LoadingBlock />
      ) : !current ? (
        <EmptyState title="暂无对局" detail="同步数据后，这里会显示对局详情。" />
      ) : (
        <div className="detail-grid">
          <section className="card detail-hero">
            <div className="vs-block">
              <div className="fighter">
                <CharacterIcon name={current.myChar} result={current.result} />
                <span>{current.myChar ?? '未知角色'}</span>
                <small>我方</small>
              </div>
              <span className={`result-large ${current.result}`}>
                {current.result === 'win' ? '胜利' : current.result === 'loss' ? '失败' : '平局'}
              </span>
              <div className="fighter">
                <CharacterIcon name={current.oppChar} result={current.result} />
                <span>{current.oppChar ?? '未知角色'}</span>
                <small>对手</small>
              </div>
            </div>
            <div className="detail-kpis">
              <div>
                <span>赛前 {kind}</span>
                <strong>{rating?.toLocaleString() ?? '—'}</strong>
              </div>
              <div>
                <span>赛后变化</span>
                <strong className={delta === null ? '' : delta > 0 ? 'up' : delta < 0 ? 'down' : ''}>
                  {delta === null ? '—' : formatDelta(delta)}
                </strong>
              </div>
              <div>
                <span>对手 {kind}</span>
                <strong>{opponentRating?.toLocaleString() ?? '—'}</strong>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2>基础信息</h2>
            </div>
            <div className="kv-list">
              <div>
                <span>对局时间</span>
                <strong>{new Date(current.playedAt).toLocaleString()}</strong>
              </div>
              <div>
                <span>赛季</span>
                <strong>{current.season ?? '—'}</strong>
              </div>
              <div>
                <span>模式</span>
                <strong>{modeLabel(current.mode)}</strong>
              </div>
              <div>
                <span>回合结果</span>
                <strong
                  data-round-results
                  title={rawRounds ? `原始代码：${rawRounds}` : undefined}
                >
                  {formatRoundResults(current.roundResults)}
                </strong>
              </div>
              <div>
                <span>Replay ID</span>
                <strong className="mono">{current.replayId}</strong>
              </div>
              <div>
                <span>账号</span>
                <strong>{current.shortId}</strong>
              </div>
            </div>
            <div className="button-row">
              <button
                className="btn"
                disabled={!current.opponentId || !onOpenOpponent}
                onClick={() => {
                  if (!current.opponentId || !onOpenOpponent) return
                  onOpenOpponent(current.opponentId, current.opponentName)
                }}
              >
                查看对手信息
              </button>
              <button className="btn" disabled title="将在阶段 5 提供">
                Replay 分析（阶段 5 预留）
              </button>
            </div>
          </section>

          <section className="card detail-tags-card">
            <div className="card-header">
              <h2>复盘标签</h2>
            </div>
            {topTags.length > 0 && (
              <div className="top-tags">
                <span className="muted small">常用标签（点击筛选）：</span>
                {topTags.map((entry) => (
                  <button
                    key={entry.tag}
                    className="tag-chip"
                    disabled={!onOpenTag}
                    onClick={() => onOpenTag?.(entry.tag)}
                  >
                    {entry.tag} ({entry.count})
                  </button>
                ))}
              </div>
            )}
            <ReviewTagMenu
              shortId={current.shortId}
              replayId={current.replayId}
              onChanged={() => setAnnotationTick((value) => value + 1)}
            />
          </section>

          <OpponentInfoCard
            shortId={shortId}
            opponentId={current.opponentId}
            opponentName={current.opponentName}
          />
        </div>
      )}

      {shareModel && <ShareCardModal model={shareModel} onClose={() => setShareModel(null)} />}
    </div>
  )
}
