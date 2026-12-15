import type { SystemMetadata } from '../constants/roles'
import type {
  ApiKeyRecord,
  Application,
  AuditEntry,
  CompatibilityRule,
  Release,
  SigningKeyMaterial,
} from '../types/models'

export interface VeriMintRepository {
  readonly mode: 'mongodb' | 'local'

  // System metadata (roles, permissions, scopes, enums)
  getSystemMetadata(): Promise<SystemMetadata | null>
  saveSystemMetadata(meta: SystemMetadata): Promise<void>

  // Signing keys
  getSigningKeys(): Promise<SigningKeyMaterial | null>
  saveSigningKeys(keys: SigningKeyMaterial): Promise<void>

  // Applications
  listApps(): Promise<Application[]>
  getAppById(id: string): Promise<Application | null>
  getAppBySlug(slug: string): Promise<Application | null>
  saveApp(app: Application): Promise<void>

  // Releases
  listReleases(appId?: string): Promise<Release[]>
  getReleaseById(id: string): Promise<Release | null>
  getReleaseByVersion(appId: string, version: string): Promise<Release | null>
  getReleaseByIdempotencyKey(appId: string, key: string): Promise<Release | null>
  saveRelease(release: Release): Promise<void>

  // Compatibility Rules
  listRules(): Promise<CompatibilityRule[]>
  saveRule(rule: CompatibilityRule): Promise<void>
  deleteRule(id: string): Promise<boolean>

  // Tamper-evident Audit Ledger
  listAuditLogs(): Promise<AuditEntry[]>
  getLatestAuditLog(): Promise<AuditEntry | null>
  appendAuditLog(entry: AuditEntry): Promise<void>

  // Scoped API Keys
  listApiKeys(): Promise<ApiKeyRecord[]>
  getApiKeyByHash(keyHash: string): Promise<ApiKeyRecord | null>
  saveApiKey(record: ApiKeyRecord): Promise<void>

  close(): Promise<void>
}
