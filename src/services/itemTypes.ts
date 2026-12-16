import { doc, getDoc, setDoc, updateDoc, writeBatch, collection } from 'firebase/firestore'
import { db } from '@/firebase'
import { created, updated } from '@/lib/audit'
import { codeToId, normaliseCode } from '@/lib/codes'
import type { Actor, Category, TrackingMode } from '@/shared/types'

export interface ItemTypeForm {
  name: string
  code: string
  trackingMode: TrackingMode
  description: string
  active: boolean
}

export async function createItemType(form: ItemTypeForm, by: Actor) {
  const code = normaliseCode(form.code)
  const ref = doc(db, 'itemTypes', codeToId(code))
  if ((await getDoc(ref)).exists()) throw new Error(`Item type code ${code} is already used.`)
  await setDoc(ref, { ...form, code, name: form.name.trim(), inUse: false, ...created(by) })
}

/** Code is fixed; trackingMode is rejected by the rules once the type is in use. */
export async function updateItemType(id: string, form: Omit<ItemTypeForm, 'code'>, by: Actor) {
  await updateDoc(doc(db, 'itemTypes', id), { ...form, name: form.name.trim(), ...updated(by) })
}

type Cat = Pick<Category, 'name' | 'sortOrder'> & { id: string }

/** Case/space-insensitive duplicate check among a type's categories. */
export const isDuplicateCategory = (cats: Cat[], name: string, exceptId?: string) => {
  const key = name.trim().replace(/\s+/g, ' ').toLowerCase()
  return cats.some(
    (c) => c.id !== exceptId && c.name.trim().replace(/\s+/g, ' ').toLowerCase() === key,
  )
}

export const nextSortOrder = (cats: Cat[]) => Math.max(-1, ...cats.map((c) => c.sortOrder)) + 1

export async function createCategory(
  itemTypeId: string,
  name: string,
  sortOrder: number,
  by: Actor,
) {
  await setDoc(doc(collection(db, 'categories')), {
    itemTypeId,
    name: name.trim(),
    sortOrder,
    active: true,
    ...created(by),
  })
}

export async function updateCategory(
  id: string,
  data: { name: string; active: boolean },
  by: Actor,
) {
  await updateDoc(doc(db, 'categories', id), { ...data, name: data.name.trim(), ...updated(by) })
}

/** Swap two categories' positions in one batch. */
export async function swapCategories(a: Cat, b: Cat, by: Actor) {
  const batch = writeBatch(db)
  batch.update(doc(db, 'categories', a.id), { sortOrder: b.sortOrder, ...updated(by) })
  batch.update(doc(db, 'categories', b.id), { sortOrder: a.sortOrder, ...updated(by) })
  await batch.commit()
}
