import { collection, doc, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore'
import { db } from '@/firebase'
import { created, updated } from '@/lib/audit'
import { assetTag } from '@/lib/codes'
import { SCRAP_ID, type Actor, type AssetStatus, type ItemType } from '@/shared/types'

/** The fields an admin types in. Everything else (tag, location name, audit) is derived. */
export interface AssetForm {
  name: string
  brand: string
  model: string
  serialNo: string
  status: AssetStatus
  condition: string
  purchaseDate: string | null // YYYY-MM-DD
  purchaseCost: number | null // LKR
  warrantyEndDate: string | null
  supplierId: string | null // suppliers/{id}
  supplierName: string | null
  notes: string
}

/** Trim strings and turn empty optional fields into null, so stored data is uniform. */
export function cleanAssetForm(f: AssetForm): AssetForm {
  const opt = (v: string | null) => (v?.trim() ? v.trim() : null)
  const cost = f.purchaseCost as number | string | null
  return {
    ...f,
    name: f.name.trim(),
    brand: f.brand.trim(),
    model: f.model.trim(),
    serialNo: f.serialNo.trim(),
    notes: f.notes.trim(),
    purchaseDate: opt(f.purchaseDate),
    warrantyEndDate: opt(f.warrantyEndDate),
    supplierId: opt(f.supplierId),
    supplierName: opt(f.supplierId) ? opt(f.supplierName) : null,
    purchaseCost: cost === null || cost === '' ? null : Number(cost),
  }
}

/**
 * Adds one asset in a single transaction: next tag from counters/assetTag-<CODE>, the asset,
 * its "Added to system" history entry, and the type's inUse flag (locks its tracking mode).
 */
export async function createAsset(
  form: AssetForm,
  itemTypeId: string,
  location: { id: string; name: string },
  by: Actor,
): Promise<{ id: string; assetTag: string }> {
  if (location.id === SCRAP_ID) throw new Error('Equipment cannot be added directly to Scrap.')
  const typeRef = doc(db, 'itemTypes', itemTypeId)
  const assetRef = doc(collection(db, 'assets'))
  return runTransaction(db, async (tx) => {
    const typeSnap = await tx.get(typeRef)
    const type = typeSnap.data() as ItemType | undefined
    if (!type) throw new Error('Item type not found.')
    if (type.trackingMode !== 'individual')
      throw new Error(`${type.name} is tracked by quantity, not as equipment.`)
    const counterRef = doc(db, 'counters', `assetTag-${type.code}`)
    const n = ((await tx.get(counterRef)).data()?.value ?? 0) + 1
    const tag = assetTag(type.code, n)

    tx.set(counterRef, { value: n })
    tx.set(assetRef, {
      ...cleanAssetForm(form),
      assetTag: tag,
      itemTypeId,
      itemTypeName: type.name,
      locationId: location.id,
      locationName: location.name,
      photos: [],
      ...created(by),
    })
    tx.set(doc(collection(assetRef, 'history')), {
      type: 'added',
      at: serverTimestamp(),
      by,
      locationName: location.name,
    })
    if (!type.inUse) tx.update(typeRef, { inUse: true, ...updated(by) })
    return { id: assetRef.id, assetTag: tag }
  })
}

/** Edit descriptive fields. Location changes only by transfer (Step 7); rules reject it here. */
export async function updateAsset(id: string, form: AssetForm, by: Actor) {
  await updateDoc(doc(db, 'assets', id), { ...cleanAssetForm(form), ...updated(by) })
}
