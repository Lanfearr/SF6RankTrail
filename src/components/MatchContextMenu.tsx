import type { Match } from '@shared/types'
import { ReviewTagMenu } from './ReviewTagMenu'

interface Props {
  shortId: string
  match: Match
  x: number
  y: number
  onClose: () => void
  onToggleFavorite: (match: Match, favorite: boolean) => void
  onShare?: (match: Match) => void
  onOpenOpponent?: (opponentId: string, opponentName: string | null) => void
  onTagChanged?: () => void
}

export function MatchContextMenu({
  shortId,
  match,
  x,
  y,
  onClose,
  onToggleFavorite,
  onShare,
  onOpenOpponent,
  onTagChanged
}: Props) {
  const favorite = match.favorite === true
  return (
    <div className="context-menu-overlay" onMouseDown={onClose} onContextMenu={(event) => event.preventDefault()}>
      <div
        className="context-menu"
        style={{ left: x, top: y }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="context-menu-item"
          onClick={() => {
            onToggleFavorite(match, !favorite)
            onClose()
          }}
        >
          {favorite ? '取消收藏' : '收藏对局'}
        </button>
        <div className="context-menu-section">
          <span className="context-menu-label">复盘标签</span>
          <ReviewTagMenu shortId={shortId} replayId={match.replayId} onChanged={onTagChanged} />
        </div>
        <button
          type="button"
          className="context-menu-item"
          disabled={!onShare}
          onClick={() => {
            if (!onShare) return
            onShare(match)
            onClose()
          }}
        >
          分享战绩图片
        </button>
        <button
          type="button"
          className="context-menu-item"
          disabled={!match.opponentId || !onOpenOpponent}
          onClick={() => {
            if (!match.opponentId || !onOpenOpponent) return
            onOpenOpponent(match.opponentId, match.opponentName)
            onClose()
          }}
        >
          查看对手信息
        </button>
        <button type="button" className="context-menu-item" disabled title="将在阶段 5 提供">
          Replay 分析（阶段 5 预留）
        </button>
      </div>
    </div>
  )
}
