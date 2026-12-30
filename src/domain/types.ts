export type LifeStatus = 'hidup' | 'wafat' | 'tidak-diketahui'
export type UnionStatus = 'menikah' | 'cerai-hidup' | 'cerai-mati' | 'tidak-diketahui'
export type ParentType = 'kandung' | 'angkat' | 'tiri' | 'tidak-diketahui'

export interface Person {
  id: string
  fullName: string
  gender: 'L' | 'P' | null
  lifeStatus: LifeStatus
  birthYear?: number
  deathYear?: number
  isPlaceholder?: boolean
}

export interface Union {
  id: string
  partnerIds: [string, string]
  status: UnionStatus
}

export interface ParentChild {
  id: string
  parentId: string
  childId: string
  type: ParentType
}

export interface Family {
  persons: Person[]
  unions: Union[]
  parentChild: ParentChild[]
}
