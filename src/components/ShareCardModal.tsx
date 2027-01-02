import { useEffect, useState } from 'react'
import { normalizeShareFilename } from '../../shared/shareImage'
import { renderShareCardPng } from '../lib/shareCardCanvas'
import type { ProTheme } from '../lib/proView'
import type { ShareCardModel } from '../lib/shareCard'

interface Props {
  model: ShareCardModel
  theme?: ProTheme
  onClose: () => void
}

export function ShareCardModal({ model, theme = 'amber', onClose }: Props) {
  const [png, setPng] = useState<Uint8Array | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    setPng(null)
    setPreviewUrl(null)
    setError('')
    setStatus('')
    void renderShareCardPng(model, theme)
      .then((bytes) => {
        if (cancelled) return
        setPng(bytes)
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/png' }))
        setPreviewUrl(url)
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason))
      })
    return () => {
      cancelled = true
    }
  }, [model, theme])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const copyImage = async (): Promise<void> => {
    if (!png) return
    setBusy(true)
    setStatus('')
    try {
      const result = await window.api.copyImageToClipboard(png)
      setStatus(result.ok ? '已复制到剪贴板' : result.message ?? '复制失败')
    } catch (reason) {
      setStatus(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  const saveImage = async (): Promise<void> => {
    if (!png) return
    setBusy(true)
    setStatus('')
    try {
      const defaultName = normalizeShareFilename(
        model.replayId ? `sf6-match-${model.replayId}.png` : 'sf6-session.png'
      )
      const result = await window.api.saveShareImage(png, defaultName)
      if (result.ok) setStatus(result.path ? `已保存：${result.path}` : '已保存')
      else if (result.message !== '已取消') setStatus(result.message ?? '保存失败')
    } catch (reason) {
      setStatus(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="share-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="share-modal" role="dialog" aria-label="分享战绩图片">
        <div className="share-modal-header">
          <strong>分享战绩图片</strong>
          <button type="button" className="chip" onClick={onClose}>
            关闭
          </button>
        </div>
        <div className="share-modal-preview">
          {error ? (
            <p className="share-modal-error">生成失败：{error}</p>
          ) : previewUrl ? (
            <img className="share-card-preview" src={previewUrl} alt="战绩分享预览" />
          ) : (
            <p className="muted">正在生成图片…</p>
          )}
        </div>
        <div className="share-modal-actions">
          <span className="share-modal-status">{status}</span>
          <div className="button-row">
            <button
              type="button"
              className="btn primary"
              disabled={!png || busy}
              onClick={() => void copyImage()}
            >
              复制到剪贴板
            </button>
            <button
              type="button"
              className="btn"
              disabled={!png || busy}
              onClick={() => void saveImage()}
            >
              保存为 PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
