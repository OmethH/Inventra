import { addDoc, collection, deleteDoc, doc, serverTimestamp } from 'firebase/firestore'
import { db } from '@/firebase'
import { compressImage } from '@/lib/image'
import type { Actor } from '@/shared/types'

export const MAX_PHOTOS = 5

export interface Photo {
  data: string // JPEG data URL, <= 150 KB
  width: number
  height: number
  by: Actor
  at: { toDate(): Date }
}

/** Photos live in assets/{id}/photos or jobs/{id}/photos. */
export async function addPhoto(parent: 'assets' | 'jobs', id: string, file: File, by: Actor) {
  const { dataUrl, width, height } = await compressImage(file)
  await addDoc(collection(db, parent, id, 'photos'), {
    data: dataUrl,
    width,
    height,
    by,
    at: serverTimestamp(),
  })
}

export const addAssetPhoto = (assetId: string, file: File, by: Actor) =>
  addPhoto('assets', assetId, file, by)

export const deleteAssetPhoto = (assetId: string, photoId: string) =>
  deleteDoc(doc(db, 'assets', assetId, 'photos', photoId))
