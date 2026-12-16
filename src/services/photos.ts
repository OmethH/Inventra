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

export async function addAssetPhoto(assetId: string, file: File, by: Actor) {
  const { dataUrl, width, height } = await compressImage(file)
  await addDoc(collection(db, 'assets', assetId, 'photos'), {
    data: dataUrl,
    width,
    height,
    by,
    at: serverTimestamp(),
  })
}

export const deleteAssetPhoto = (assetId: string, photoId: string) =>
  deleteDoc(doc(db, 'assets', assetId, 'photos', photoId))
