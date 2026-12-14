import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import { db } from '@/firebase'
import { created, updated } from '@/lib/audit'
import type { Actor, LocationType } from '@/shared/types'

export interface LocationForm {
  name: string
  code: string
  type: Exclude<LocationType, 'scrap'>
  address: string
  active: boolean
}

/** Codes are 1-10 uppercase letters/digits; the lowercased code is the document id, which keeps codes unique. */
export const normaliseCode = (code: string) => code.trim().toUpperCase()
export const isValidCode = (code: string) => /^[A-Z0-9]{1,10}$/.test(normaliseCode(code))
export const locationId = (code: string) => normaliseCode(code).toLowerCase()

export async function createLocation(form: LocationForm, by: Actor) {
  const code = normaliseCode(form.code)
  const ref = doc(db, 'locations', locationId(code))
  if ((await getDoc(ref)).exists()) throw new Error(`Location code ${code} is already used.`)
  await setDoc(ref, { ...form, code, name: form.name.trim(), managerIds: [], ...created(by) })
}

export async function updateLocation(id: string, form: Omit<LocationForm, 'code'>, by: Actor) {
  await updateDoc(doc(db, 'locations', id), { ...form, name: form.name.trim(), ...updated(by) })
}
