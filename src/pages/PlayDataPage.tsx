import { useState } from 'react'
import { PlayDataPanel } from '../components/PlayDataContent'
import { EmptyState, PageHeader } from '../components/Page'
import { characterIconSrc } from '../lib/characterIcons'
import { pickRandomCharacter } from '../lib/playData'

interface Props {
  shortId: string | null
}

export function PlayDataPage({ shortId }: Props) {
  const [randomPick, setRandomPick] = useState<string | null>(null)
  const [iconFailed, setIconFailed] = useState(false)

  const rollRandom = (): void => {
    setRandomPick(pickRandomCharacter())
    setIconFailed(false)
  }

  const iconSrc = randomPick ? characterIconSrc(randomPick) : null

  return (
    <div className="page play-data-page">
      <PageHeader
        title="Play Data"
        subtitle={shortId ? `当前账号：${shortId}` : '选择账号后查询 Buckler Play Data'}
      />
      {!shortId ? (
        <EmptyState title="尚未选择账号" detail="请先登录或在设置中添加账号。" />
      ) : (
        <>
          <PlayDataPanel shortId={shortId} />
          <section className="card play-data-random-card" data-random-character={randomPick ?? ''}>
            <div className="card-header">
              <div>
                <h2>随机角色推荐</h2>
                <p className="muted small">等概率从全部角色中随机推荐一名角色</p>
              </div>
              <button type="button" className="btn playdata-random" onClick={rollRandom}>
                {randomPick ? '再抽一次' : '随机角色'}
              </button>
            </div>
            {randomPick ? (
              <div className="play-data-random-result">
                {iconSrc && !iconFailed && (
                  <img
                    className="play-data-random-icon"
                    src={iconSrc}
                    alt={randomPick}
                    onError={() => setIconFailed(true)}
                  />
                )}
                <strong>{randomPick}</strong>
              </div>
            ) : (
              <p className="muted">点击“随机角色”抽取。</p>
            )}
          </section>
        </>
      )}
    </div>
  )
}
