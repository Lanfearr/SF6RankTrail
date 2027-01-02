import { useEffect, useMemo, useRef } from 'react'
import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { Match } from '@shared/types'
import { PRO_THEMES, buildProWinRateSeries, type ProTheme } from '../lib/proView'

echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer])

type ChartOption = Parameters<ReturnType<typeof echarts.init>['setOption']>[0]

interface Props {
  matches: Match[]
  character: string
  theme: ProTheme
}

interface TooltipParam {
  dataIndex?: number
}

const resultLabel = (result: Match['result']): string =>
  result === 'win' ? '胜' : result === 'loss' ? '负' : '平'

export function ProWinRateView({ matches, character, theme }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<ReturnType<typeof echarts.init> | null>(null)
  const palette = PRO_THEMES[theme]
  const points = useMemo(
    () => buildProWinRateSeries(matches, character),
    [matches, character]
  )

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
    if (points.length === 0) {
      chart.clear()
      return
    }

    const option: ChartOption = {
      backgroundColor: 'transparent',
      grid: { left: 48, right: 20, top: 28, bottom: 32 },
      tooltip: {
        trigger: 'axis',
        formatter: (params: TooltipParam | TooltipParam[]) => {
          const list = Array.isArray(params) ? params : [params]
          const index = list[0]?.dataIndex
          const point = index === undefined ? undefined : points[index]
          if (!point) return ''
          const drawPart = point.draws > 0 ? ` ${point.draws}D` : ''
          return [
            `第 ${point.index} 场 · ${point.character ?? '未知角色'} · ${resultLabel(point.result)}`,
            `累计 ${point.wins}W ${point.losses}L${drawPart}`,
            `胜率 ${(point.winRate * 100).toFixed(1)}%`,
            new Date(point.playedAt).toLocaleString()
          ].join('<br/>')
        }
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((point) => point.label),
        axisLabel: {
          interval: 'auto',
          fontSize: 10,
          color: '#9ca3af',
          hideOverlap: true
        },
        axisLine: { lineStyle: { color: '#555' } }
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: 100,
        name: '胜率 %',
        nameTextStyle: { color: '#9ca3af', fontSize: 11 },
        axisLabel: { fontSize: 10, color: '#9ca3af', formatter: '{value}%' },
        splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.06)' } }
      },
      series: [
        {
          type: 'line',
          smooth: true,
          showSymbol: points.length <= 12,
          symbolSize: 6,
          data: points.map((point) => Math.round(point.winRate * 1000) / 10),
          lineStyle: { width: 2, color: palette.accent },
          itemStyle: { color: palette.accent },
          areaStyle: { color: palette.area }
        }
      ]
    }

    chart.setOption(option, true)
  }, [points, palette])

  const last = points[points.length - 1]

  return (
    <div className="pro-mode-view pro-winrate-view">
      <div
        className="chart-wrap"
        data-pro-view="winrate"
        data-point-count={points.length}
        data-final-win-rate={last ? (last.winRate * 100).toFixed(1) : ''}
      >
        <div className="chart" ref={containerRef} />
        {points.length === 0 && <p className="pro-empty">最近场次中没有符合条件的对局。</p>}
      </div>
    </div>
  )
}
