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

export function ReviewTagMenu({ shortId, replayId, onChanged }: Props) {
  const [tags, setTags] = useState<string[]>([])
  const [options, setOptions] = useState<string[]>([])
  const [customTag, setCustomTag] = useState('')

  useEffect(() => {
    let cancelled = false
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

  const allOptions = useMemo(() => mergeTagOptions(options, tags), [options, tags])

  const toggleTag = async (tag: string): Promise<void> => {
    if (tags.includes(tag)) {
      await window.api.removeMatchTag(shortId, replayId, tag)
      setTags((current) => current.filter((entry) => entry !== tag))
    } else {
      await window.api.addMatchTag(shortId, replayId, tag)
      setTags((current) => [...current, tag])
    }
    onChanged?.()
  }

  const addCustomTag = async (): Promise<void> => {
    const tag = customTag.trim()
    if (!tag) return
    await window.api.addMatchTag(shortId, replayId, tag)
    const nextOptions = mergeTagOptions(options, [tag])
    setOptions(nextOptions)
    setTags((current) => (current.includes(tag) ? current : [...current, tag]))
    setCustomTag('')
    await window.api.setSetting(REVIEW_TAG_OPTIONS_KEY, serializeReviewTagOptions(nextOptions))
    onChanged?.()
  }

  return (
    <div className="review-tag-menu">
      <div className="review-tag-list">
        {allOptions.map((tag) => (
          <button
            key={tag}
            type="button"
            className={tags.includes(tag) ? 'tag-chip active' : 'tag-chip'}
            onClick={() => void toggleTag(tag)}
          >
            {tag}
          </button>
        ))}
      </div>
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
        <button type="button" className="btn small" onClick={() => void addCustomTag()}>
          添加
        </button>
      </div>
    </div>
  )
}
