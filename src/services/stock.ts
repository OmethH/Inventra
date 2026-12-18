import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { db } from '@/firebase'
import { updated } from '@/lib/audit'
import {
  SCRAP_ID,
  type Actor,
  type Category,
  type ItemType,
  type Purchase,
  type Stock,
} from '@/shared/types'

export const stockId = (locationId: string, categoryId: string) => `${locationId}_${categoryId}`

/** Whole units only, at least 1. */
export const isValidQuantity = (n: unknown) => Number.isInteger(n) && (n as number) > 0

/**
 * Adds quantity of one category at one location, in one transaction: the stock doc (created if new),
 * a history entry on the category, and the type's inUse flag (locks its tracking mode).
 */
export async function addStock(
  input: {
    location: { id: string; name: string }
    categoryId: string
    quantity: number
    purchase: Purchase | null
    note: string
  },
  by: Actor,
) {
  const { location, categoryId, quantity } = input
  if (!isValidQuantity(quantity)) throw new Error('Quantity must be a whole number of at least 1.')
  if (location.id === SCRAP_ID) throw new Error('Stock cannot be added directly to Scrap.')
  const catRef = doc(db, 'categories', categoryId)
  const stockRef = doc(db, 'stock', stockId(location.id, categoryId))

  await runTransaction(db, async (tx) => {
    const cat = (await tx.get(catRef)).data() as Category | undefined
    if (!cat) throw new Error('Category not found.')
    const typeRef = doc(db, 'itemTypes', cat.itemTypeId)
    const type = (await tx.get(typeRef)).data() as ItemType | undefined
    if (type?.trackingMode !== 'quantity') throw new Error('This type is not tracked by quantity.')
    const current = (await tx.get(stockRef)).data() as Stock | undefined

    tx.set(
      stockRef,
      {
        locationId: location.id,
        locationName: location.name,
        itemTypeId: cat.itemTypeId,
        itemTypeName: type.name,
        categoryId,
        categoryName: cat.name,
        quantity: (current?.quantity ?? 0) + quantity,
        updatedBy: by,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ) // keep lastTransferId/lastCheckId: the rules refuse dropping them
    const p = input.purchase
    const hasPurchase = !!(p && (p.date || p.cost != null || p.supplier))
    tx.set(doc(collection(catRef, 'history')), {
      type: 'added',
      at: serverTimestamp(),
      by,
      locationName: location.name,
      locationIds: [location.id],
      quantity,
      ...(input.note.trim() ? { note: input.note.trim() } : {}),
      ...(hasPurchase ? { purchase: p } : {}),
    })
    if (!type.inUse) tx.update(typeRef, { inUse: true, ...updated(by) })
  })
}

export interface MatrixRow {
  categoryId: string
  typeName: string
  categoryName: string
  qty: Record<string, number> // by locationId
  total: number
}

/**
 * Categories down, locations across. Works for any quantity type an admin creates (no per-type code).
 * Inactive categories appear only while they still hold stock.
 */
export function buildMatrix(
  types: { id: string; name: string; trackingMode: string }[],
  categories: {
    id: string
    itemTypeId: string
    name: string
    sortOrder: number
    active: boolean
  }[],
  stock: { categoryId: string; locationId: string; quantity: number }[],
): MatrixRow[] {
  const qty: Record<string, Record<string, number>> = {}
  for (const s of stock) (qty[s.categoryId] ??= {})[s.locationId] = s.quantity
  const typeName = Object.fromEntries(
    types.filter((t) => t.trackingMode === 'quantity').map((t) => [t.id, t.name]),
  )
  return categories
    .filter((c) => c.itemTypeId in typeName)
    .map((c) => {
      const byLoc = qty[c.id] ?? {}
      return {
        categoryId: c.id,
        typeName: typeName[c.itemTypeId],
        categoryName: c.name,
        qty: byLoc,
        total: Object.values(byLoc).reduce((a, b) => a + b, 0),
        sortOrder: c.sortOrder,
        active: c.active,
      }
    })
    .filter((r) => r.active || r.total > 0)
    .sort((a, b) => a.typeName.localeCompare(b.typeName) || a.sortOrder - b.sortOrder)
    .map(({ sortOrder: _s, active: _a, ...r }) => r)
}
