import { supabase } from '../auth/supabase'
import type { Family, ParentType, Person, UnionStatus } from '../domain/types'

export type Role = 'owner' | 'editor' | 'viewer'
export type Relation = 'orang-tua' | 'pasangan' | 'anak' | 'saudara'

/** Data pribadi satu orang, tersamar atau utuh. */
export type Sensitive = Record<'birthDate' | 'phone' | 'email' | 'address' | 'city' | 'notes', string | null>

/** Isian yang tidak disertakan tidak berubah; `null` mengosongkan. */
export type PersonInput = Pick<Person, 'fullName' | 'gender' | 'lifeStatus'> & Partial<Sensitive> &
  Partial<Record<'nickname' | 'birthPlace' | 'deathDate' | 'deathPlace' | 'burialPlace' | 'occupation', string | null>> &
  Partial<Record<'birthApprox' | 'deathApprox' | 'neverMarried', boolean>>

export interface TrashItem {
  id: string
  label: string
  isPerson: boolean
  deletedAt: string
}

export interface Restored {
  personId: string | null
  /** Hubungan yang tidak dapat dikembalikan. */
  skipped: number
}

export interface TreeSummary {
  id: string
  name: string
  role: Role
  personCount: number
}

export interface Tree extends Family {
  id: string
  name: string
  role: Role
  persons: (Person & { version: number })[]
}

export interface NewPerson {
  person?: PersonInput
  existingId?: string
  anchorId?: string
  relation?: Relation
  otherParentId?: string
  parentType?: ParentType
  unionStatus?: UnionStatus
}

/** Galat yang pesannya aman dan berguna bagi pengguna. */
export class UserError extends Error {}

export async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new UserError('Koneksi ke server belum diatur.')
  const { data, error } = await supabase.rpc(name, args)
  if (!error) return data as T
  if (error.code === 'PC001') throw new UserError(error.message)
  console.error(error)
  throw new UserError('Server tidak dapat dihubungi. Periksa koneksi Anda, lalu coba lagi.')
}

export const listTrees = () => call<TreeSummary[]>('list_trees')
export const createTree = (name: string) => call<string>('create_tree', { p_name: name })
/** `null` bila pohon tidak ada atau pengguna tidak punya akses. */
export const getTree = (id: string) => call<Tree | null>('get_tree', { p_tree_id: id })

export const addPerson = (treeId: string, input: NewPerson) =>
  call<string>('add_person', {
    p_tree_id: treeId,
    p_person: input.person ?? null,
    p_existing_id: input.existingId ?? null,
    p_anchor_id: input.anchorId ?? null,
    p_relation: input.relation ?? null,
    p_other_parent_id: input.otherParentId ?? null,
    p_parent_type: input.parentType ?? 'kandung',
    p_union_status: input.unionStatus ?? 'menikah',
  })

export const updatePerson = (id: string, version: number, person: PersonInput) =>
  call<null>('update_person', { p_person_id: id, p_version: version, p_person: person })

export const getSensitive = (personId: string, reveal: boolean) => call<Sensitive>('get_sensitive', { p_person_id: personId, p_reveal: reveal })
export const updateLink = (id: string, value: string) => call<null>('update_link', { p_link_id: id, p_value: value })
/** Keduanya menghasilkan id untuk `restoreTrash`. */
export const deletePerson = (id: string) => call<string>('delete_person', { p_person_id: id })
export const deleteLink = (id: string) => call<string>('delete_link', { p_link_id: id })
export const listTrash = (treeId: string) => call<TrashItem[]>('list_trash', { p_tree_id: treeId })
export const restoreTrash = (id: string) => call<Restored>('restore_trash', { p_trash_id: id })
export const exportTree = (treeId: string) => call<object>('export_tree', { p_tree_id: treeId })
