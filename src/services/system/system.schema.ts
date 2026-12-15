import type { Permission, SystemMetadata } from '../../constants/roles'
import type { UserRole } from '../../types/models'

export interface IAuthMeResponse {
  actor: string
  role: UserRole
  canWrite: boolean
  permissions: Permission[]
}

export interface ISystemSummaryResponse {
  issuerDid: string
  counts: {
    apps: number
    releases: number
    publishedProd: number
    activeSnapshots: number
    compatibilityRules: number
    missingHotfixAlerts: number
    auditEntries: number
  }
  auditIntegrity: {
    valid: boolean
    checkedCount: number
    brokenAtSequence?: number
    reason?: string
  }
}

export type ISystemMetadataResponse = SystemMetadata
