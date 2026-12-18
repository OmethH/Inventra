import { addDoc, collection, doc, updateDoc } from 'firebase/firestore'
import { db } from '@/firebase'
import { created, updated } from '@/lib/audit'
import type { Actor, Supplier, SupplyKind } from '@/shared/types'

export interface SupplierForm {
  name: string
  contactPerson: string
  phone: string
  email: string
  address: string
  supplies: SupplyKind[]
  notes: string
  active: boolean
}

export const emptySupplier = (): SupplierForm => ({
  name: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
  supplies: [],
  notes: '',
  active: true,
})

const clean = (f: SupplierForm): SupplierForm => ({
  name: f.name.trim().replace(/\s+/g, ' '),
  contactPerson: f.contactPerson.trim(),
  phone: f.phone.trim(),
  email: f.email.trim(),
  address: f.address.trim(),
  supplies: [...new Set(f.supplies)],
  notes: f.notes.trim(),
  active: f.active,
})

/** Same name ignoring case and spacing. */
export const sameName = (a: string, b: string) =>
  a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()

export function validateSupplier(f: SupplierForm, others: Pick<Supplier, 'name'>[]): string | null {
  if (!f.name.trim()) return 'Enter the supplier name.'
  if (others.some((o) => sameName(o.name, f.name)))
    return 'A supplier with this name already exists.'
  if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()))
    return 'That email address does not look right.'
  return null
}

export async function createSupplier(f: SupplierForm, by: Actor) {
  const ref = await addDoc(collection(db, 'suppliers'), { ...clean(f), ...created(by) })
  return ref.id
}

export const updateSupplier = (id: string, f: SupplierForm, by: Actor) =>
  updateDoc(doc(db, 'suppliers', id), { ...clean(f), ...updated(by) })
