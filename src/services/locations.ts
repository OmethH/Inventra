import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import { db } from '@/firebase'
import { codeToId, normaliseCode } from '@/lib/codes'
import { created, updated } from '@/lib/audit'
import type { Actor, LocationType } from '@/shared/types'

export interface LocationForm {
  name: string
  code: string
  type: Exclude<LocationType, 'scrap'>
  address: string
  active: boolean
}


export async function createLocation(form: LocationForm, by: Actor) {
  const code = normaliseCode(form.code)
  const ref = doc(db, 'locations', codeToId(code))
  if ((await getDoc(ref)).exists()) throw new Error(`Location code ${code} is already used.`)
  await setDoc(ref, { ...form, code, name: form.name.trim(), managerIds: [], ...created(by) })
}

export async function updateLocation(id: string, form: Omit<LocationForm, 'code'>, by: Actor) {
  await updateDoc(doc(db, 'locations', id), { ...form, name: form.name.trim(), ...updated(by) })
}
