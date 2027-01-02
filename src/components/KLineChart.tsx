import { useEffect, useRef } from 'react'
import * as echarts from 'echarts/core'
import { BarChart, CandlestickChart } from 'echarts/charts'
import {
  DataZoomComponent,
  GridComponent,
  TooltipComponent
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { KlineBucket, KlinePoint, RatingKind } from '@shared/types'
import { formatDelta } from '../lib/format'

echarts.use([
  CandlestickChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  CanvasRenderer
])

type ChartOption = Parameters<ReturnType<typeof echarts.init>['setOption']>[0]

interface Props {
  points: KlinePoint[]
  kind: RatingKind
  character: string
  bucket: KlineBucket
}

interface TooltipParam {
  dataIndex?: number
}

interface ZoomModel {
  getPercentRange?: () => number[]
}

const GRID_LEFT = 56
const GRID_RIGHT = 20
const UP_COLOR = '#22c55e'
const DOWN_COLOR = '#ef4444'

const readZoomRange = (chart: ReturnType<typeof echarts.init>): [number, number] | null => {
  const model = (
    chart as unknown as {
      getModel: () =>
        | { getComponent: (name: string) => ZoomModel | ZoomModel[] | undefined }
        | undefined
    }
  ).getModel()
  if (!model) return null
  const component = model.getComponent('dataZoom')
  const components = Array.isArray(component) ? component : component ? [component] : []

  for (const item of components) {
    const range = item.getPercentRange?.()
    if (!range || range.length < 2) continue
    const start = Math.max(0, Math.min(100, range[0] ?? 0))
    const end = Math.max(0, Math.min(100, range[1] ?? 100))
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) return [start, end]
  }
  return null
}

export function KLineChart({ points, kind, character, bucket }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<ReturnType<typeof echarts.init> | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const chart = echarts.init(container, 'dark', { renderer: 'canvas' })
    chartRef.current = chart

    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(container)

    return () => {
      observer.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return

    const labels = points.map((point) => point.label)
    const candles = points.map((point) => [point.open, point.close, point.low, point.high])
    const volumes = points.map((point) => ({
      value: point.volume,
      itemStyle: { color: point.close >= point.open ? UP_COLOR : DOWN_COLOR }
    }))
    const [zoomStart, zoomEnd] = readZoomRange(chart) ?? [0, 100]

    const option: ChartOption = {
      backgroundColor: 'transparent',
      grid: [
        { left: GRID_LEFT, right: GRID_RIGHT, top: 28, height: '54%' },
        { left: GRID_LEFT, right: GRID_RIGHT, top: '68%', height: '15%' }
      ],
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'cross' },
        formatter: (params: TooltipParam | TooltipParam[]) => {
          const list = Array.isArray(params) ? params : [params]
          const index = list[0]?.dataIndex
          const point = index === undefined ? undefined : points[index]
          if (!point) return ''
          const change = point.close - point.open
          return [
            point.label,
            `开 ${point.open.toLocaleString()} 收 ${point.close.toLocaleString()}`,
            `高 ${point.high.toLocaleString()} 低 ${point.low.toLocaleString()}`,
            `涨跌 ${formatDelta(change)}`,
            `成交量 ${point.volume}`
          ].join('<br/>')
        }
      },
      axisPointer: { link: [{ xAxisIndex: 'all' }] },
      xAxis: [
        {
          type: 'category',
          gridIndex: 0,
          data: labels,
          boundaryGap: true,
          axisLabel: { show: false },
          axisLine: { lineStyle: { color: '#555' } },
          axisTick: { show: false }
        },
        {
          type: 'category',
          gridIndex: 1,
          data: labels,
          boundaryGap: true,
          axisLabel: {
            interval: 'auto',
            fontSize: 10,
            color: '#9ca3af',
            hideOverlap: true
          },
          axisLine: { lineStyle: { color: '#555' } }
        }
      ],
      yAxis: [
        {
          gridIndex: 0,
          scale: true,
          name: kind,
          nameTextStyle: { color: '#9ca3af', fontSize: 11 },
          axisLabel: { fontSize: 10, color: '#9ca3af' },
          splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.06)' } },
          axisLine: { lineStyle: { color: '#555' } }
        },
        {
          gridIndex: 1,
          scale: false,
          min: 0,
          splitNumber: 2,
          axisLabel: { show: false },
          splitLine: { show: false },
          axisLine: { show: false },
          axisTick: { show: false }
        }
      ],
      dataZoom: [
        {
          type: 'inside',
          xAxisIndex: [0, 1],
          start: zoomStart,
          end: zoomEnd
        },
        {
          type: 'slider',
          xAxisIndex: [0, 1],
          start: zoomStart,
          end: zoomEnd,
          left: GRID_LEFT,
          right: GRID_RIGHT,
          bottom: 8,
          height: 16,
          showDetail: false,
          brushSelect: false,
          borderColor: 'transparent',
          backgroundColor: 'rgba(255, 255, 255, 0.04)',
          fillerColor: 'rgba(245, 158, 11, 0.16)',
          handleSize: 10,
          handleStyle: { color: '#f59e0b', borderColor: '#f59e0b' },
          dataBackground: {
            lineStyle: { color: '#52525b' },
            areaStyle: { color: 'rgba(82, 82, 91, 0.24)' }
          },
          selectedDataBackground: {
            lineStyle: { color: '#f59e0b' },
            areaStyle: { color: 'rgba(245, 158, 11, 0.14)' }
          }
        }
      ],
      series: [
        {
          name: `${character} ${kind}`,
          type: 'candlestick',
          xAxisIndex: 0,
          yAxisIndex: 0,
          data: candles,
          itemStyle: {
            color: UP_COLOR,
            color0: DOWN_COLOR,
            borderColor: UP_COLOR,
            borderColor0: DOWN_COLOR
          }
        },
        {
          name: '成交量',
          type: 'bar',
          xAxisIndex: 1,
          yAxisIndex: 1,
          data: volumes,
          barMaxWidth: 14
        }
      ]
    }

    chart.setOption(option, true)
  }, [points, kind, character, bucket])

  const volumeTotal = points.reduce((sum, point) => sum + point.volume, 0)

  return (
    <div
      className="chart-wrap"
      data-chart-mode="kline"
      data-point-count={points.length}
      data-kline-kind={kind}
      data-kline-bucket={bucket}
      data-kline-character={character}
      data-kline-volume={volumeTotal}
      data-zoom-slider="true"
    >
      <div className="chart" ref={containerRef} />
    </div>
  )
}
