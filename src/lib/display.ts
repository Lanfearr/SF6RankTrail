import { useEffect } from 'react'
import { UI_ZOOM_STEP } from '@shared/displaySettings'

export function useCtrlWheelZoom(): void {
  useEffect(() => {
    const handleWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey) return
      event.preventDefault()
      event.stopPropagation()
      if (event.deltaY === 0) return
      const delta = event.deltaY < 0 ? UI_ZOOM_STEP : -UI_ZOOM_STEP
      void window.api.adjustUiZoom(delta)
    }
    window.addEventListener('wheel', handleWheel, { passive: false, capture: true })
    return () => window.removeEventListener('wheel', handleWheel, true)
  }, [])
}

export function useMemoryOptimizationEvents(): void {
  useEffect(
    () =>
      window.api.onMemoryOptimized((result) => {
        window.dispatchEvent(new CustomEvent('sf6:memory-optimized', { detail: result }))
      }),
    []
  )
}

export function useDisplayExperience(): void {
  useCtrlWheelZoom()
  useMemoryOptimizationEvents()
}
