import type { Ref } from 'vue'
import { useScoped } from '@/composables/useScoped'
import type { Asset, Stock } from '@/shared/types'

export type AssetRow = Asset & { id: string }
export type StockRow = Stock & { id: string }

export const useAssets = (locationId: Ref<string | undefined>) =>
  useScoped<Asset>('assets', locationId)
export const useStock = (locationId: Ref<string | undefined>) =>
  useScoped<Stock>('stock', locationId)
