import type { LifeStatus, ParentType, UnionStatus } from './types'

export const PARENT_TYPES: Record<ParentType, string> = { kandung: 'Kandung', angkat: 'Angkat', tiri: 'Tiri', 'tidak-diketahui': 'Belum pasti' }
export const UNION_STATUSES: Record<UnionStatus, string> = { menikah: 'Menikah', 'cerai-hidup': 'Cerai hidup', 'cerai-mati': 'Cerai mati', 'tidak-diketahui': 'Tidak diketahui' }
export const LIFE_STATUSES: Record<LifeStatus, string> = { hidup: 'Hidup', wafat: 'Wafat', 'tidak-diketahui': 'Tidak diketahui' }
