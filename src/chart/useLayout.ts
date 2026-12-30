import ELK from 'elkjs/lib/elk-api'
import workerUrl from 'elkjs/lib/elk-worker.min.js?url'
import { useEffect, useState } from 'react'
import type { Family } from '../domain/types'
import { layoutFamily, type ChartLayout } from './layout'

// Berjalan di Web Worker agar halaman tetap responsif saat pohon besar ditata.
const elk = new ELK({ workerUrl })

export interface LayoutState {
  family: Family
  layout: ChartLayout
  ms: number
}

export function useLayout(family: Family, hidden: ReadonlySet<string>) {
  const [state, setState] = useState<LayoutState | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let current = true
    const start = performance.now()
    layoutFamily(elk, family, hidden).then(
      (layout) => {
        if (!current) return
        setError(false)
        setState({ family, layout, ms: Math.round(performance.now() - start) })
      },
      (reason: unknown) => {
        console.error(reason)
        if (current) setError(true)
      },
    )
    return () => {
      current = false
    }
  }, [family, hidden])

  return { state, error }
}
