export type ReleaseType = 'GENERAL' | 'FIXPACK' | 'PATCH' | 'HOTFIX'

export type Stage = 'DEV' | 'TEST' | 'STAGING' | 'PROD'

export type ReleaseStatus =
  | 'DRAFT'
  | 'IN_REVIEW'
  | 'APPROVED'
  | 'PUBLISHED'
  | 'YANKED'

export type UserRole = 'VIEWER' | 'DEVELOPER' | 'QA' | 'RELEASE_MANAGER' | 'ADMIN'

export type ApiKeyScope =
  | 'release:mint'
  | 'build:push'
  | 'release:promote'
  | 'release:validate'
  | 'about:audit'
  | 'admin:*'

export interface ActorContext {
  actor: string
  role: UserRole
}

export interface FreezeWindow {
  id: string
  name: string
  /** 0 = Sunday .. 6 = Saturday */
  daysOfWeek: number[]
  /** 0..23 UTC hour */
  startHourUtc: number
  endHourUtc: number
  /** Release types blocked during this window (typically GENERAL & FIXPACK) */
  blockedTypes: ReleaseType[]
  allowEmergencyHotfix: boolean
  enabled: boolean
}

export interface Application {
  id: string // app_...
  slug: string
  name: string
  kind: 'API' | 'UI' | 'MOBILE' | 'WORKER' | 'LIBRARY'
  description: string
  aboutUrls: Partial<Record<Stage, string>>
  healthUrl?: string
  minSafeVersionCode: number
  minSafeVersion: string
  requiredApprovals: Record<ReleaseType, number>
  freezeWindows: FreezeWindow[]
  createdAt: string
  updatedAt: string
}

export interface ServiceHealthResult {
  slug: string
  name: string
  healthStatus: 'UP' | 'DEGRADED' | 'DOWN' | 'UNCONFIGURED'
  httpStatus: number | null
  latencyMs: number | null
  uptime: number | null
  checkedAt: string
}

export interface BuildSnapshot {
  id: string // bld_...
  buildNumber: number
  stage: Stage
  artifactSha256: string
  gitCommit?: string
  notes?: string
  createdBy: string
  createdAt: string
  promotedHistory: Array<{
    from: Stage
    to: Stage
    by: string
    at: string
  }>
  status: 'ACTIVE' | 'PROMOTED' | 'SUPERSEDED' | 'REJECTED'
}

export interface ApprovalRecord {
  actor: string
  role: UserRole
  at: string
  comment?: string
}

export interface ReleasePassport {
  issuerDid: string
  keyId: string
  releaseId: string
  appId: string
  appSlug: string
  version: string
  versionCode: number
  buildNumber: number
  releaseType: ReleaseType
  stage: Stage
  artifactSha256: string
  issuedAt: string
  signature: string // base64url Ed25519 signature over canonical payload
}

export interface Release {
  id: string // rel_...
  appId: string
  appSlug: string
  version: string // Pure numeric: RELEASE.FIXPACK.PATCH.HOTFIX
  versionCode: number // Packed deterministic integer
  segments: [number, number, number, number]
  releaseType: ReleaseType
  status: ReleaseStatus
  currentStage: Stage
  parentReleaseId: string | null
  parentVersion: string | null
  incidentId?: string
  isSecurityFloor: boolean
  changelog: string
  /** Hotfix release IDs that have been explicitly merged/carried into this release */
  mergedHotfixIds: string[]
  /** Hotfix release IDs missing from this release (computed/enforced by Hotfix Carry-Forward Guard) */
  missingHotfixIds: string[]
  approvals: ApprovalRecord[]
  builds: BuildSnapshot[]
  promotedBuildNumber: number | null
  passport: ReleasePassport | null
  yankReason?: string
  yankedReplacementVersion?: string
  idempotencyKey?: string
  createdBy: string
  createdAt: string
  publishedAt?: string
  updatedAt: string
}

export interface CompatibilityRule {
  id: string // rule_...
  sourceAppId: string
  sourceAppSlug: string
  sourceMinVersion: string
  sourceMinCode: number
  sourceMaxVersion: string
  sourceMaxCode: number
  targetAppId: string
  targetAppSlug: string
  targetMinVersion: string
  targetMinCode: number
  targetMaxVersion: string
  targetMaxCode: number
  description: string
  createdAt: string
}

export interface AuditEntry {
  id: string // aud_...
  sequence: number
  timestamp: string
  actor: string
  role: string
  action: string
  appId?: string
  releaseId?: string
  details: Record<string, unknown>
  prevHash: string
  hash: string
}

export interface ApiKeyRecord {
  id: string // key_...
  name: string
  appId: string | null // null = global
  prefix: string // visible first 14 chars
  keyHash: string // SHA-256 hex
  scopes: ApiKeyScope[]
  role: UserRole
  createdBy: string
  createdAt: string
  expiresAt?: string
  revoked: boolean
}

export interface SigningKeyMaterial {
  keyId: string
  issuerDid: string
  publicKeyPem: string
  privateKeyPem: string
  publicKeyMultibase: string
  createdAt: string
}

declare global {
  namespace Express {
    interface Request {
      actorContext?: ActorContext
      apiKeyScopes?: ApiKeyScope[]
    }
  }
}
