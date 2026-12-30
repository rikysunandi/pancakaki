import { getViewportForBounds, useReactFlow } from '@xyflow/react'
import { useCallback, type RefObject } from 'react'
import { CARD_HEIGHT, CARD_WIDTH, type ChartLayout } from './layout'

export const MIN_ZOOM = 0.01

/**
 * Memaskan seluruh pohon ke layar. `fitView` bawaan React Flow tidak dipakai karena
 * menunggu perubahan node berikutnya, sehingga tombolnya terasa mati.
 */
export function useFit(container: RefObject<HTMLElement | null>) {
  const flow = useReactFlow()
  return useCallback(
    (layout: ChartLayout, duration = 0): number => {
      const box = container.current
      const points = [...layout.persons.values()]
      if (!box || points.length === 0) return 1
      const xs = points.map((p) => p.x)
      const ys = points.map((p) => p.y)
      const x = Math.min(...xs)
      const y = Math.min(...ys)
      const bounds = { x, y, width: Math.max(...xs) + CARD_WIDTH - x, height: Math.max(...ys) + CARD_HEIGHT - y }
      const viewport = getViewportForBounds(bounds, box.clientWidth, box.clientHeight, MIN_ZOOM, 1, '6%')
      void flow.setViewport(viewport, { duration })
      return viewport.zoom
    },
    [flow, container],
  )
}
