import { useEffect, useMemo, useState } from 'react'
import {
  mergeTagOptions,
  parseReviewTagOptions,
  REVIEW_TAG_OPTIONS_KEY,
  serializeReviewTagOptions
} from '../lib/reviewTags'

interface Props {
  shortId: string
  replayId: string
  onChanged?: () => void
}

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export function ReviewTagMenu({ shortId, replayId, onChanged }: Props) {
  const [tags, setTags] = useState<string[]>([])
  const [options, setOptions] = useState<string[]>([])
  const [customTag, setCustomTag] = useState('')
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setError(null)
    void Promise.all([
      window.api.matchTags(shortId, replayId),
      window.api.getSetting(REVIEW_TAG_OPTIONS_KEY)
    ]).then(([currentTags, rawOptions]) => {
      if (cancelled) return
      setTags(currentTags)
      setOptions(mergeTagOptions(parseReviewTagOptions(rawOptions), currentTags))
    })
    return () => {
      cancelled = true
    }
  }, [shortId, replayId])

  const availableTags = useMemo(
    () => options.filter((tag) => !tags.includes(tag)),
    [options, tags]
  )

  const addTag = async (tag: string): Promise<void> => {
    if (pending !== null) return
    setPending(tag)
    setError(null)
    try {
      await window.api.addMatchTag(shortId, replayId, tag)
      setTags((current) => (current.includes(tag) ? current : [...current, tag]))
      onChanged?.()
    } catch (err) {
      setError(message(err))
    } finally {
      setPending(null)
    }
  }

  const removeTag = async (tag: string): Promise<void> => {
    if (pending !== null) return
    setPending(tag)
    setError(null)
    try {
      await window.api.removeMatchTag(shortId, replayId, tag)
      setTags((current) => current.filter((entry) => entry !== tag))
      onChanged?.()
    } catch (err) {
      setError(message(err))
    } finally {
      setPending(null)
    }
  }

  const addCustomTag = async (): Promise<void> => {
    const tag = customTag.trim()
    if (!tag || pending !== null) return
    setPending(tag)
    setError(null)
    try {
      await window.api.addMatchTag(shortId, replayId, tag)
      const nextOptions = mergeTagOptions(options, [tag])
      setOptions(nextOptions)
      setTags((current) => (current.includes(tag) ? current : [...current, tag]))
      setCustomTag('')
      await window.api.setSetting(REVIEW_TAG_OPTIONS_KEY, serializeReviewTagOptions(nextOptions))
      onChanged?.()
    } catch (err) {
      setError(message(err))
    } finally {
      setPending(null)
    }
  }

  return (
    <div className="review-tag-menu">
      {error && <p className="review-tag-error">{error}</p>}
      {tags.length > 0 && (
        <div className="review-tag-group">
          <span className="review-tag-label">已选标签（点击 × 删除）</span>
          <div className="review-tag-list">
            {tags.map((tag) => (
              <span key={tag} className="tag-chip selected">
                <span>{tag}</span>
                <button
                  type="button"
                  className="tag-chip-remove"
                  title={`删除标签 ${tag}`}
                  aria-label={`删除标签 ${tag}`}
                  disabled={pending !== null}
                  onClick={() => void removeTag(tag)}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
      {availableTags.length > 0 && (
        <div className="review-tag-group">
          <span className="review-tag-label">可选标签（点击添加）</span>
          <div className="review-tag-list">
            {availableTags.map((tag) => (
              <button
                key={tag}
                type="button"
                className="tag-chip"
                disabled={pending !== null}
                onClick={() => void addTag(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="review-tag-add">
        <input
          className="input compact"
          placeholder="自定义标签"
          value={customTag}
          onChange={(event) => setCustomTag(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void addCustomTag()
          }}
        />
        <button
          type="button"
          className="btn small"
          disabled={pending !== null}
          onClick={() => void addCustomTag()}
        >
          添加
        </button>
      </div>
    </div>
  )
}
