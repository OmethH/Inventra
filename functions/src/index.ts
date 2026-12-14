import { setGlobalOptions } from 'firebase-functions/v2'

// Mumbai is the closest Firebase region to Sri Lanka.
setGlobalOptions({ region: 'asia-south1' })

// Callables are added per Phase 1 step (users, assets, stock, transfers, import).
export {}
