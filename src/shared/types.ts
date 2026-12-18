// Data model shared by the app and the seed script.
// Timestamps are typed loosely so the same types work with client and admin SDKs.
export type Ts = { toDate(): Date }

export const ROLES = ['super_admin', 'admin', 'approver', 'location_manager', 'technician'] as const
export type Role = (typeof ROLES)[number]

export interface Actor {
  id: string
  name: string
  role: Role
}

export interface Audit {
  createdBy: Actor
  createdAt: Ts
  updatedBy: Actor
  updatedAt: Ts
}

export interface UserProfile extends Audit {
  name: string
  email: string
  designation: string
  phone: string
  roles: Role[]
  locationIds: string[]
  active: boolean
}

export const SCRAP_ID = 'scrap'
export type LocationType = 'branch' | 'head_office' | 'warehouse' | 'scrap'
export interface Location extends Audit {
  name: string
  code: string
  type: LocationType
  address: string
  managerIds: string[]
  active: boolean
  system?: boolean
}

export type TrackingMode = 'quantity' | 'individual'
export interface ItemType extends Audit {
  name: string
  code: string
  trackingMode: TrackingMode
  description: string
  active: boolean
  /** Set (in the same transaction) when the first stock/asset of this type is created. Locks trackingMode. Rules forbid clearing it. */
  inUse: boolean
}

export interface Category extends Audit {
  itemTypeId: string
  name: string
  sortOrder: number
  active: boolean
}

export type AssetStatus =
  | 'in_use'
  | 'under_repair'
  | 'in_storage'
  | 'missing' // Phase 4: not found in a stock check or not received from a transfer
  | 'scrapped'
  | 'sold'
export interface Disposal {
  outcome: 'scrapped' | 'sold'
  buyer?: string
  amount?: number
}
export interface Asset extends Audit {
  assetTag: string
  itemTypeId: string
  itemTypeName: string
  name: string
  brand: string
  model: string
  serialNo: string
  locationId: string
  locationName: string
  status: AssetStatus
  condition: string
  purchaseDate: string | null // YYYY-MM-DD
  purchaseCost: number | null // LKR
  warrantyEndDate: string | null
  supplierId: string | null // suppliers/{id}
  supplierName?: string | null
  photos: string[]
  notes: string
  disposal?: Disposal
  /** Set by the transfer that last moved it; rules use it to check the move. */
  lastTransferId?: string
  /** Set by the stock check that last changed it (Phase 4 A). */
  lastCheckId?: string
  /** Phase 4 C: on its way here in a two-step transfer; not yet received. */
  transit?: { transferId: string; transferNo: string; fromLocationName: string } | null
}

export interface Stock {
  locationId: string
  locationName: string
  itemTypeId: string
  itemTypeName: string
  categoryId: string
  categoryName: string
  quantity: number
  lastTransferId?: string
  lastCheckId?: string
  updatedBy?: Actor // absent only on seeded opening stock
  updatedAt: Ts
}

export type TransferLine =
  | {
      kind: 'asset'
      assetId: string
      assetTag: string
      name: string
      itemTypeId: string
      itemTypeName: string
    }
  | {
      kind: 'stock'
      categoryId: string
      categoryName: string
      itemTypeId: string
      itemTypeName: string
      quantity: number
    }

export interface Transfer {
  transferNo: string
  date: Ts
  fromLocationId: string
  fromLocationName: string
  toLocationId: string
  toLocationName: string
  locationIds: string[] // [from, to] for array-contains queries
  itemTypeIds: string[]
  /** What moves, in a shape the security rules can check: asset ids, and qty per category. */
  assetIds: string[]
  stockQty: Record<string, number>
  lines: TransferLine[]
  totalQty: number
  reason: string
  createdBy: Actor
  createdAt: Ts
  /** in_transit (Phase 4 C, two-step): sent, waiting for the destination to confirm receipt. */
  status: 'completed' | 'in_transit'
  /** Set on receipt of a two-step transfer: what actually arrived. */
  received?: {
    by: Actor
    at: Ts
    note: string
    stockQty: Record<string, number>
    assetIds: string[]
  } | null
  reversalOf?: { id: string; transferNo: string }
  reversedBy?: { id: string; transferNo: string }
  disposal?: Disposal
}

// History lives in assets/{id}/history and categories/{id}/history. Append-only.
export interface Purchase {
  date: string | null // YYYY-MM-DD
  cost: number | null // LKR, total for the quantity
  supplier: string | null // supplier name (free text before Phase 3)
  supplierId?: string | null
}

export type HistoryEntry = {
  at: Ts
  by: Actor
  /** Category history only: locations the entry touches, so managers see entries for their branches. */
  locationIds?: string[]
} & (
  | { type: 'added'; locationName: string; quantity?: number; note?: string; purchase?: Purchase }
  | {
      type: 'transfer'
      transferId: string
      transferNo: string
      fromLocationName: string
      toLocationName: string
      quantity?: number // category history only
      categoryLabel?: string // e.g. "Dumbbell 10 kg"
      disposal?: Disposal
    }
  | {
      type: 'bill'
      billId: string
      billNo: string
      supplierName: string
      approvedBy: string
      approverDesignation: string
      quantity?: number // category history only
      categoryLabel?: string
      locationName?: string
    }
  | {
      /** Phase 4: a counted or received quantity differed, or a machine was missing/found/damaged. */
      type: 'adjustment'
      source: 'stock_check' | 'receipt'
      refId: string // stock check id or transfer id
      refNo: string // SC-2026-0004 or TRF-2026-0009
      locationName: string
      expected?: number // category history only
      counted?: number
      delta?: number
      categoryLabel?: string
      result?: 'missing' | 'found' | 'damaged' // asset history only
      reason: string
    }
  | {
      type: 'repair'
      jobId: string
      jobNo: string
      /** "Nimal (Fitness Tech Services)" */
      repairer: string
      workDone: string
      cost: number | null
      quantity?: number // category history only
      categoryLabel?: string
    }
)

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super admin',
  admin: 'Admin',
  approver: 'Approver',
  location_manager: 'Location manager',
  technician: 'Technician',
}

export const LOCATION_TYPE_LABELS: Record<LocationType, string> = {
  branch: 'Branch',
  head_office: 'Head office',
  warehouse: 'Warehouse',
  scrap: 'Scrap',
}

export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = {
  in_use: 'In use',
  under_repair: 'Under repair',
  in_storage: 'In storage',
  missing: 'Missing',
  scrapped: 'Scrapped',
  sold: 'Sold',
}
/** Statuses an admin may set by editing; the others come from repairs (Phase 2) and disposal transfers. */
export const EDITABLE_STATUSES: AssetStatus[] = ['in_use', 'in_storage']
export const CONDITIONS = ['New', 'Good', 'Fair', 'Poor'] as const

// ---- Phase 2: repair jobs
export type JobStatus =
  | 'reported'
  | 'assigned'
  | 'in_progress'
  | 'waiting_for_parts'
  | 'completed'
  | 'closed'
  | 'cancelled'
export type JobPriority = 'low' | 'normal' | 'urgent'
export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  reported: 'Reported',
  assigned: 'Assigned',
  in_progress: 'In progress',
  waiting_for_parts: 'Waiting for parts',
  completed: 'Completed',
  closed: 'Closed',
  cancelled: 'Cancelled',
}
export const OPEN_JOB_STATUSES: JobStatus[] = [
  'reported',
  'assigned',
  'in_progress',
  'waiting_for_parts',
  'completed',
]
/** A technician user (userId set) or an external service company (userId null). */
export interface Assignee {
  userId: string | null
  name: string
  company: string | null
}
export interface Job {
  jobNo: string
  kind: 'asset' | 'stock'
  assetId: string | null
  categoryId: string | null
  quantity: number | null // stock jobs: how many are affected
  itemTypeId: string
  /** "PW-TM-0001 Treadmill" or "Mirror 6x4 ft" */
  itemLabel: string
  locationId: string
  locationName: string
  problem: string
  priority: JobPriority
  outOfService: boolean
  status: JobStatus
  assignedTo: Assignee | null
  assigneeId: string | null // = assignedTo.userId, for queries and rules
  assignedAt: Ts | null
  workDone: string
  partsUsed: string
  cost: number | null // LKR
  completedAt: Ts | null
  closedBy: Actor | null
  closedAt: Ts | null // also set when cancelled: ends downtime
  cancelReason: string
  /** Number of status log entries in jobs/{id}/log, ids "1", "2", ... */
  logCount: number
  supplierId: string | null // Phase 3
  /** Phase 4 D: set on jobs created from a maintenance plan. */
  maintenance?: JobMaintenance | null
  createdBy: Actor // the reporter
  createdAt: Ts
  updatedBy: Actor
  updatedAt: Ts
}
export interface JobMaintenance {
  planId: string
  task: string
  checklist: string[]
  dueDate: string // YYYY-MM-DD
}
export interface JobLogEntry {
  status: JobStatus
  note: string
  by: Actor
  at: Ts
}

// ---- notifications (in-app; see DECISIONS)
export type NotifyEvent =
  | 'transfer_created'
  | 'job_reported'
  | 'job_assigned'
  | 'job_closed'
  | 'bill_uploaded'
  | 'bill_decided'
  | 'disposal_requested'
  | 'disposal_decided'
  | 'stock_check_submitted'
  | 'transfer_received'
export interface AppNotification {
  event: NotifyEvent
  title: string
  body: string
  link: string
  /** Who sees it: user ids, role names, and location ids (= that location's managers). */
  audience: string[]
  createdBy: Actor
  createdAt: Ts
}
export type NotifyRecipient = 'admin' | 'approver' | 'location_manager' | 'technician' | 'requester'
export interface NotificationSettings {
  events: Record<NotifyEvent, { recipients: NotifyRecipient[]; emails: string[] }>
}

// ---- Phase 3: suppliers, bills, disposals
export type SupplyKind = 'equipment' | 'parts' | 'servicing'
export const SUPPLY_LABELS: Record<SupplyKind, string> = {
  equipment: 'Equipment',
  parts: 'Parts',
  servicing: 'Servicing',
}
export interface Supplier extends Audit {
  name: string
  contactPerson: string
  phone: string
  email: string
  address: string
  supplies: SupplyKind[]
  notes: string
  active: boolean
}
/** An approval or rejection is stamped with the approver's own profile (CLAUDE.md rule 7). */
export interface ApproverStamp extends Actor {
  designation: string
}
export interface BillFile {
  name: string
  type: string
  size: number
  chunks: number
}
export interface BillStockLine {
  categoryId: string
  locationId: string
  quantity: number
  label: string // "Dumbbell 10 kg"
  locationName: string
}
export type BillStatus = 'pending_approval' | 'approved' | 'rejected' | 'withdrawn'
export const BILL_STATUS_LABELS: Record<BillStatus, string> = {
  pending_approval: 'Pending approval',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
}
export interface Bill extends Audit {
  billNo: string
  supplierId: string
  supplierName: string
  supplierBillNo: string
  billDate: string // YYYY-MM-DD
  amount: number // LKR
  narration: string
  file: BillFile | null
  linkedAssetIds: string[]
  linkedStockLines: BillStockLine[]
  /** categoryId_locationId → quantity, for the rules. */
  stockKeys: Record<string, number>
  status: BillStatus
  approval: { by: ApproverStamp; at: Ts; note: string } | null
  rejection: { by: ApproverStamp; at: Ts; reason: string } | null
  decisionCount: number
}
export interface BillDecision {
  status: 'approved' | 'rejected'
  by: ApproverStamp
  at: Ts
  note: string
}
export type DisposalStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn'
export const DISPOSAL_STATUS_LABELS: Record<DisposalStatus, string> = {
  pending: 'Pending approval',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
}
export interface DisposalRequest extends Audit {
  kind: 'asset' | 'stock'
  assetId: string | null
  categoryId: string | null
  quantity: number | null
  itemTypeId: string
  itemLabel: string
  fromLocationId: string
  fromLocationName: string
  outcome: 'scrapped' | 'sold'
  buyer: string | null
  amount: number | null
  reason: string
  status: DisposalStatus
  decision: { by: ApproverStamp; at: Ts; note: string } | null
  transferId: string | null
  transferNo: string | null
}

// ---- Phase 4: app-wide switches (settings/general, super_admin edits)
export interface GeneralSettings {
  /** Feature C: transfers wait in transit until the destination confirms receipt. */
  twoStepTransfers: boolean
  /** Feature A: approvers may also confirm stock-check differences (admins always can). */
  approversConfirmStockChecks: boolean
  /** Feature F: flag a machine once its repair costs pass this % of its purchase cost. */
  repairReplacePct: number
}

// ---- Phase 4 D: preventive maintenance
export interface MaintenancePlan extends Audit {
  task: string
  /** Applies to every machine of a type, or to one machine. Exactly one is set. */
  itemTypeId: string | null
  assetId: string | null
  /** Label for lists: the type name or "PW-TM-0001 Treadmill". */
  scopeLabel: string
  every: number
  unit: 'days' | 'months'
  checklist: string[]
  startDate: string // YYYY-MM-DD: first due date
  /** Who gets the job when it is created; null leaves it for an admin to assign. */
  assignee: Assignee | null
  supplierId: string | null
  active: boolean
}

// ---- Phase 4 A: stock checks (one location each)
export type StockCheckStatus = 'counting' | 'submitted' | 'confirmed' | 'cancelled'
export const STOCK_CHECK_STATUS_LABELS: Record<StockCheckStatus, string> = {
  counting: 'Counting',
  submitted: 'Waiting for review',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
}
export type AssetCheck = 'present' | 'missing' | 'damaged'
export interface StockCheck extends Audit {
  checkNo: string // SC-2026-0004
  locationId: string
  locationName: string
  status: StockCheckStatus
  /** Snapshot when started: quantity per category, and the machines that were there. */
  expected: Record<string, number>
  categories: Record<
    string,
    { label: string; itemTypeId: string; itemTypeName: string; categoryName: string }
  >
  assets: Record<string, { tag: string; name: string; status: AssetStatus }>
  /** Filled in by the counter. Categories found that were not expected are added with expected 0. */
  counted: Record<string, number>
  assetResults: Record<string, AssetCheck>
  notes: Record<string, string>
  submittedBy: Actor | null
  submittedAt: Ts | null
  reviewNote: string
  confirmedBy: Actor | null
  confirmedAt: Ts | null
}
